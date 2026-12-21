import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { stringify } from "yaml";
import {
  CARGO_AUDIT_INSTALL_LINE,
  CARGO_AUDIT_RUN_LINE,
  G1_LINE,
  MR_SAME_IF,
  ROLLBACK_ID_CHECK_LINE,
  SAAS_TAG,
  WASM_BUILD_LINE,
  WEB_DEPS_LINE,
  WORKERS_REQUIRED_CHANGES,
  checkCiPolicy,
  parseCi,
} from "../check-ci-policy.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const REAL = readFileSync(join(ROOT, ".gitlab-ci.yml"), "utf8");

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

/** Real config, mutated, re-serialized (anchors resolved). */
function mutated(mutate: (c: Obj) => void): string {
  const config = structuredClone(parseCi(REAL)) as Obj;
  mutate(config);
  return stringify(config, { aliasDuplicateObjects: false, lineWidth: 0 });
}

const violations = (mutate: (c: Obj) => void) => checkCiPolicy(mutated(mutate));
const has = (list: string[], re: RegExp) =>
  assert.ok(
    list.some((x) => re.test(x)),
    `expected a violation matching ${re}, got:\n${list.join("\n")}`,
  );

test("the repository .gitlab-ci.yml passes the policy", () => {
  assert.deepEqual(checkCiPolicy(REAL), []);
});

test("re-serialized config still passes (test harness sanity)", () => {
  assert.deepEqual(
    violations(() => {}),
    [],
  );
});

test("invalid YAML fails", () => {
  has(checkCiPolicy("ts: [unclosed"), /^YAML:/);
});

test("a missing C-2 job fails", () => {
  has(
    violations((c) => delete c["secrets-scan"]),
    /secrets-scan: required job missing/,
  );
});

test("wrong stage/timeout/interruptible fails", () => {
  const v = violations((c) => {
    c.ts.stage = "test";
    c.rust.timeout = "60m";
    c["e2e:web"].interruptible = false;
  });
  has(v, /ts: stage must be check/);
  has(v, /rust: timeout must be 20m/);
  has(v, /e2e:web: interruptible must be true/);
});

test("an image pinned by tag only fails", () => {
  has(
    violations((c) => (c.ts.image = "node:22.23.5-bookworm-slim")),
    /ts: image not pinned by digest/,
  );
  has(
    violations((c) => (c["e2e:web"].image = { name: "node:22" })),
    /e2e:web: image not pinned/,
  );
});

test("deploy jobs: variable tag, interruptible, missing environment fail", () => {
  const v = violations((c) => {
    c["deploy:preview"].tags = ["$HEAVY_RUNNER_TAG"];
    c["verify:production"].interruptible = true;
    delete c["stop:preview"].environment;
  });
  has(v, /deploy:preview: deploy-family tags must be exactly/);
  has(v, /verify:production: deploy-family job must not be interruptible/);
  has(v, /stop:preview: deploy-family job needs an environment/);
});

test("production deploy must stay manual, allow_failure false, in resource_group production", () => {
  const v = violations((c) => {
    c["deploy:production:web"].rules[0].when = "on_success";
    delete c["deploy:production:web"].resource_group;
  });
  has(v, /deploy:production:web: rules\[0\] must be when: manual/);
  has(v, /deploy:production:web: resource_group must be production/);
});

test("production deploy needs must match C-7", () => {
  has(
    violations((c) => (c["deploy:production:web"].needs[8].optional = true)),
    /needs build:web:production must be optional=false, artifacts=true/,
  );
  has(
    violations((c) => c["deploy:production:web"].needs.pop()),
    /needs must match C-7 exactly/,
  );
});

test("RUNNER_TAG jobs: PC runner tag never on main rules", () => {
  has(
    violations((c) => (c.rust.rules[3].variables.RUNNER_TAG = "$HEAVY_RUNNER_TAG")),
    /rust: rules\[3\] must set RUNNER_TAG to the SaaS tag/,
  );
});

// --- REVIEW-HP-020 M1: the heavy (PC) runner tag is for same-project MRs only.

const HEAVY_JOBS = ["rust", "build:web:preview", "e2e:web"];

/**
 * Minimal GitLab `rules:if` evaluator for this file's conditions (`==`, `!=`, `&&`, quoted
 * literals, $VARS; unset variables are null). `changes` is treated as matched. Returns the
 * RUNNER_TAG of the first matching rule, or undefined when no rule matches (job not created).
 */
function runnerTagFor(job: Obj, vars: Record<string, string>): string | undefined {
  const operand = (t: string) =>
    t.startsWith("$") ? (vars[t.slice(1)] ?? null) : t.replace(/^"(.*)"$/, "$1");
  const matches = (expr: string) =>
    expr.split(" && ").every((term) => {
      const m = /^(\S+) (==|!=) (\S+)$/.exec(term.trim());
      if (!m) throw new Error(`evaluator cannot parse: ${term}`);
      const eq = operand(m[1]!) === operand(m[3]!);
      return m[2] === "==" ? eq : !eq;
    });
  for (const r of job.rules as Obj[]) {
    if (r.if === undefined || matches(String(r.if))) return r.variables?.RUNNER_TAG;
  }
  return undefined;
}

const MR_VARS = { CI_PIPELINE_SOURCE: "merge_request_event", CI_PROJECT_ID: "100" };

test("M1: fork MRs resolve to the SaaS tag, same-project MRs to $HEAVY_RUNNER_TAG", () => {
  const config = parseCi(REAL) as Obj;
  for (const name of HEAVY_JOBS) {
    const job = config[name] as Obj;
    const fork = { ...MR_VARS, CI_MERGE_REQUEST_SOURCE_PROJECT_ID: "200" };
    const same = { ...MR_VARS, CI_MERGE_REQUEST_SOURCE_PROJECT_ID: "100" };
    assert.equal(runnerTagFor(job, fork), SAAS_TAG, `${name}: fork MR`);
    assert.equal(runnerTagFor(job, MR_VARS), SAAS_TAG, `${name}: MR without source project id`);
    assert.equal(runnerTagFor(job, same), "$HEAVY_RUNNER_TAG", `${name}: same-project MR`);
    const main = {
      CI_PIPELINE_SOURCE: "push",
      CI_COMMIT_BRANCH: "main",
      CI_DEFAULT_BRANCH: "main",
      CI_COMMIT_REF_PROTECTED: "true",
    };
    assert.equal(runnerTagFor(job, main), SAAS_TAG, `${name}: main`);
    assert.equal(runnerTagFor(job, { CI_PIPELINE_SOURCE: "web" }), SAAS_TAG, `${name}: web`);
  }
});

test("M1: $HEAVY_RUNNER_TAG on the any-MR (fork) rule fails", () => {
  for (const name of HEAVY_JOBS)
    has(
      violations((c) => {
        const fork = (c[name].rules as Obj[]).find(
          (r) => r.if === '$CI_PIPELINE_SOURCE == "merge_request_event"',
        )!;
        fork.variables.RUNNER_TAG = "$HEAVY_RUNNER_TAG";
      }),
      new RegExp(`${name}: rules\\[\\d\\] must set RUNNER_TAG to the SaaS tag`),
    );
});

test("M1: a widened same-project condition fails", () => {
  const v = violations((c) => {
    const r = (c.rust.rules as Obj[]).find((x) => x.if === MR_SAME_IF)!;
    r.if = `${MR_SAME_IF} || $CI_PIPELINE_SOURCE == "merge_request_event"`;
  });
  has(v, /rust: rules\[\d\] must set RUNNER_TAG to the SaaS tag/);
  has(v, /rust: rules\[\d\] — \$HEAVY_RUNNER_TAG may only appear/);
});

test("M1: removing the fork MR rule fails", () => {
  has(
    violations((c) => {
      c["e2e:web"].rules = (c["e2e:web"].rules as Obj[]).filter(
        (r) => r.if !== '$CI_PIPELINE_SOURCE == "merge_request_event"',
      );
    }),
    /e2e:web: the same-project MR rule needs a later MR rule with the SaaS tag/,
  );
});

test("M1: $HEAVY_RUNNER_TAG outside a same-project MR rule fails", () => {
  has(
    violations((c) => (c["secrets-scan"].variables = { RUNNER: "$HEAVY_RUNNER_TAG" })),
    /secrets-scan: \$HEAVY_RUNNER_TAG may only appear/,
  );
  has(
    violations((c) => (c["audit:weekly:npm"].tags = ["$HEAVY_RUNNER_TAG"])),
    /audit:weekly:npm: \$HEAVY_RUNNER_TAG may only appear/,
  );
  has(
    violations((c) => {
      c["supply-chain:npm"].rules.unshift({
        if: MR_SAME_IF,
        variables: { RUNNER_TAG: "$HEAVY_RUNNER_TAG" },
      });
    }),
    /supply-chain:npm: rules\[0\] — \$HEAVY_RUNNER_TAG may only appear/,
  );
  has(
    violations((c) => (c.default = { tags: ["$HEAVY_RUNNER_TAG"] })),
    /default: \$HEAVY_RUNNER_TAG must not be used/,
  );
});

test("M1: the global HEAVY_RUNNER_TAG default must be the SaaS tag", () => {
  has(
    violations((c) => (c.variables.HEAVY_RUNNER_TAG = "dokyeong-pc")),
    /variables.HEAVY_RUNNER_TAG default must be saas-linux-small-amd64/,
  );
});

// --- REVIEW-HP-020 m2: ROLLBACK_VERSION_ID is validated before install and wrangler.

test("m2: rollback:production must validate ROLLBACK_VERSION_ID first", () => {
  const config = parseCi(REAL) as Obj;
  assert.equal((config["rollback:production"].script as string[])[0], ROLLBACK_ID_CHECK_LINE);
  has(
    violations((c) => {
      c["rollback:production"].script = (c["rollback:production"].script as unknown[])
        .flat(9)
        .filter((l) => l !== ROLLBACK_ID_CHECK_LINE);
    }),
    /rollback:production: first script line must be/,
  );
  has(
    violations((c) => {
      const s = (c["rollback:production"].script as unknown[]).flat(9);
      c["rollback:production"].script = [...s.slice(1), s[0]];
    }),
    /rollback:production: first script line must be/,
  );
});

test("rule 12: ts must run the ADR-0006 E2 web dependency gate", () => {
  const config = parseCi(REAL) as Obj;
  assert.ok((config.ts.script as unknown[]).flat(9).includes(WEB_DEPS_LINE));
  has(
    violations((c) => {
      c.ts.script = (c.ts.script as unknown[]).flat(9).filter((l) => l !== WEB_DEPS_LINE);
    }),
    /ts: must run `node scripts\/ci\/check-web-deps\.ts`/,
  );
});

test("rule 13: audit:weekly — cargo-deny gate + cargo-audit via pinned cargo install --locked", () => {
  const audit = (mutate: (job: Obj, lines: string[]) => void) =>
    violations((c) => {
      const job = c["audit:weekly"] as Obj;
      const lines = (job.script as unknown[]).flat(9) as string[];
      mutate(job, lines);
      job.script = lines;
    });
  const config = parseCi(REAL) as Obj;
  const lines = (config["audit:weekly"].script as unknown[]).flat(9) as string[];
  assert.ok(lines.includes(CARGO_AUDIT_INSTALL_LINE) && lines.includes(CARGO_AUDIT_RUN_LINE));
  assert.equal(config["audit:weekly"].variables.CARGO_AUDIT_VERSION, "0.23.0");
  assert.equal(config["audit:weekly"].variables.CARGO_AUDIT_SHA256, undefined);
  assert.match(config["audit:weekly"].variables.CARGO_DENY_VERSION, /^\d+\.\d+\.\d+$/);

  has(
    audit((_, l) =>
      l.splice(
        l.findIndex((x) => x.includes("check advisories")),
        1,
      ),
    ),
    /must run `cargo deny --locked check advisories`/,
  );
  has(
    audit((j) => (j.variables.CARGO_AUDIT_VERSION = "0.23")),
    /exact x\.y\.z/,
  );
  has(
    audit((_, l) => l.splice(l.indexOf(CARGO_AUDIT_INSTALL_LINE), 1)),
    /must be installed with `cargo install --locked/,
  );
  // Unlocked install, or a downloaded release binary, next to the pinned line.
  has(
    audit((_, l) => l.push("cargo install cargo-audit")),
    /only the pinned --locked cargo install/,
  );
  has(
    audit((_, l) =>
      l.push(
        "curl -sSfL -o /tmp/a.tgz https://x/cargo-audit-x86_64-unknown-linux-musl-v0.23.0.tgz",
      ),
    ),
    /only the pinned --locked cargo install/,
  );
  has(
    audit((_, l) => l.splice(l.indexOf(CARGO_AUDIT_RUN_LINE), 1)),
    /must run `bash scripts\/ci\/cargo-audit\.sh deny\.toml`/,
  );
  has(
    audit((_, l) => {
      const [run] = l.splice(l.indexOf(CARGO_AUDIT_RUN_LINE), 1);
      l.unshift(run!);
    }),
    /after installing cargo-audit/,
  );
});

test("remote, local and unpinned project includes fail", () => {
  const v = violations((c) => {
    c.include = [
      { remote: "https://example.com/ci.yml" },
      { local: "ci/x.yml" },
      { project: "a/b", ref: "main", file: "x.yml" },
    ];
  });
  has(v, /include: remote is forbidden/);
  has(v, /include: local is not used/);
  has(v, /include: project a\/b needs a 40-hex commit SHA ref/);
});

test("debug tracing and a CLOUDFLARE_API_TOKEN variable fail", () => {
  has(
    violations((c) => (c.variables.CI_DEBUG_TRACE = "true")),
    /CI_DEBUG_TRACE must not appear/,
  );
  has(
    violations((c) => (c["deploy:preview"].variables = { CLOUDFLARE_API_TOKEN: "$X" })),
    /deploy:preview.variables: CLOUDFLARE_API_TOKEN must not be defined/,
  );
});

test("tokens are scoped to their jobs and used only as a command prefix", () => {
  has(
    violations((c) => c["deploy:preview"].script.push('echo "$CF_API_TOKEN_PRODUCTION"')),
    /deploy:preview: CF_API_TOKEN_PRODUCTION is only allowed/,
  );
  has(
    violations((c) => c.ts.script.push('CLOUDFLARE_API_TOKEN="$CF_API_TOKEN_PREVIEW" true')),
    /ts: CF_API_TOKEN_PREVIEW is only allowed in deploy:preview/,
  );
  const v = violations((c) => {
    const s: string[] = c["rollback:production"].script;
    s.unshift('export CLOUDFLARE_API_TOKEN="$CF_API_TOKEN_PRODUCTION"', "set -x");
  });
  has(v, /rollback:production: forbidden environment dump \/ xtrace \/ export/);
  has(v, /rollback:production: a Cloudflare token may only be used as a one-command env prefix/);
});

test("preview build markers outside build:web:preview fail; the exact G1 line is allowed", () => {
  has(
    violations((c) =>
      c["deploy:production:web"].script.push("pnpm --filter @dokyeong/web build:preview"),
    ),
    /deploy:production:web: build:preview is only allowed/,
  );
  has(
    violations((c) => (c["e2e:web"].variables.DK_CONTENT_MODE = "preview")),
    /e2e:web: DK_CONTENT_MODE is only allowed/,
  );
  has(
    violations((c) => (c["build:web:production"].variables = { DK_CONTENT_MODE: "preview" })),
    /build:web:production: DK_CONTENT_MODE is only allowed/,
  );
  has(
    violations((c) => {
      c["build:web:production"].script = c["build:web:production"].script
        .flat(9)
        .filter((l: string) => l !== G1_LINE);
    }),
    /build:web:production: G1 check line missing/,
  );
});

test("GitHub Actions leftovers fail", () => {
  const v = violations((c) => {
    c.on = { pull_request: null };
    c.ts["runs-on"] = "ubuntu-latest";
  });
  has(v, /top-level `on`/);
  has(v, /pull_request/);
  has(v, /ts: runs-on/);
});

test("only the weekly audit may run in scheduled pipelines; every job needs rules", () => {
  has(
    violations((c) => c.ts.rules.push({ if: '$CI_PIPELINE_SOURCE == "schedule"' })),
    /ts: only audit:weekly jobs may run in scheduled pipelines/,
  );
  has(
    violations((c) => (c["audit:weekly"].rules = [{ if: '$CI_PIPELINE_SOURCE == "push"' }])),
    /audit:weekly: must run only in the weekly-audit schedule/,
  );
  has(
    violations((c) => delete c["sast:gate"].rules),
    /sast:gate: must declare rules/,
  );
});

test("workflow must end with when: never", () => {
  has(
    violations((c) => c.workflow.rules.pop()),
    /workflow.rules must end with/,
  );
});

// --- HP-033 ③: rust:pgdiff (AP-003 appendix A §6)

test("rust:pgdiff is required, on the SaaS runner, with a digest-pinned PG service", () => {
  has(
    violations((c) => delete c["rust:pgdiff"]),
    /rust:pgdiff: required job missing/,
  );
  has(
    violations((c) => (c["rust:pgdiff"].tags = ["$HEAVY_RUNNER_TAG"])),
    /rust:pgdiff: tags must be \["saas-linux-small-amd64"\]/,
  );
  has(
    violations((c) => (c["rust:pgdiff"].services = [{ name: "postgres:17", alias: "postgres" }])),
    /rust:pgdiff: service image not pinned by digest/,
  );
  const config = parseCi(REAL) as Obj;
  assert.match(String(config["rust:pgdiff"].services[0].name), /^postgres:17@sha256:[0-9a-f]{64}$/);
  assert.ok(
    (config.rust.script as string[]).includes(
      "cargo test --workspace --locked --exclude ontology-pgdiff",
    ),
  );
});

test("rule 14: wasm:ontology and workers share rules; workers needs the Wasm artifact", () => {
  const config = parseCi(REAL) as Obj;
  assert.deepEqual(config["wasm:ontology"].rules, config.workers.rules);
  assert.ok((config["wasm:ontology"].script as unknown[]).flat(9).includes(WASM_BUILD_LINE));
  for (const p of WORKERS_REQUIRED_CHANGES)
    assert.ok(config.workers.rules[1].changes.includes(p), p);

  has(
    violations((c) => {
      c.workers.rules = [c.workers.rules[0]];
    }),
    /identical rules/,
  );
  has(
    violations((c) => {
      for (const job of ["wasm:ontology", "workers"])
        c[job].rules = (c[job].rules as Obj[]).map((r) =>
          r.changes
            ? { ...r, changes: (r.changes as string[]).filter((x) => x !== "workers/**/*") }
            : r,
        );
    }),
    /must include workers\/\*\*\/\*/,
  );
  has(
    violations((c) => {
      c.workers.needs = [{ job: "wasm:ontology", artifacts: true, optional: true }];
    }),
    /not optional/,
  );
  has(
    violations((c) => {
      c.workers.needs = [];
    }),
    /must need wasm:ontology/,
  );
  has(
    violations((c) => {
      c["wasm:ontology"].script = (c["wasm:ontology"].script as unknown[])
        .flat(9)
        .filter((l) => l !== WASM_BUILD_LINE);
    }),
    /CLI version check \+ build/,
  );
  has(
    violations((c) => {
      c["wasm:ontology"].artifacts = { paths: [] };
    }),
    /artifacts\.paths/,
  );
  has(
    violations((c) => {
      delete c.workers;
    }),
    /workers/,
  );
});
