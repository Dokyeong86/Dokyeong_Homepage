import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { stringify } from "yaml";
import { G1_LINE, checkCiPolicy, parseCi } from "../check-ci-policy.ts";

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

test("RUNNER_TAG jobs: PC runner tag only on MR rules", () => {
  has(
    violations((c) => (c.rust.rules[2].variables.RUNNER_TAG = "$HEAVY_RUNNER_TAG")),
    /rust: rules\[2\] must set RUNNER_TAG/,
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
