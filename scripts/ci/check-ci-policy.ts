/**
 * `node scripts/ci/check-ci-policy.ts [repo-root]` — GitHub Actions policy check (HP-036 §10,
 * ADR-0014, BASELINE SEC-01·02·03·43). Parses `.github/workflows/*.yml` and the local composite
 * actions with `yaml` and fails on any violation (successor of the GitLab rules 1-13):
 *
 *  A1  required workflows and jobs exist; every job has `timeout-minutes` (fixed values for the
 *      gate/deploy jobs) and `runs-on: ubuntu-24.04`.
 *  A2  deploy/rollback/preview/PoC jobs declare an `environment`; production deploy and rollback
 *      are `workflow_dispatch` only, `concurrency.group: production`, `cancel-in-progress: false`.
 *  A3  every `uses:` is a local action or pinned by a 40-hex commit SHA; container/service images
 *      are pinned by `@sha256:`.
 *  A4  only allow-listed action owners; reusable workflows only from this repository.
 *  A5  no ACTIONS_STEP_DEBUG / ACTIONS_RUNNER_DEBUG; CLOUDFLARE_API_TOKEN only in step `env`.
 *  A6  each Cloudflare token secret only in its workflow/job; no other secrets.
 *  A7  `build:preview` / DK_CONTENT_MODE only in web-build-preview (+ the G1 line).
 *  A8  no GitLab CI left (`.gitlab-ci.yml`, `$CI_*`, GitLab keywords).
 *  A9  `schedule` only in weekly-audit.yml.
 *  A10 no self-hosted runners (`runs-on` is the literal ubuntu-24.04).
 *  A11 rollback validates `version_id` in its first step.
 *  A12 the ts job runs the ADR-0006 E2 web dependency gate.
 *  A13 weekly-audit installs cargo-audit only as `cargo install --locked` at an exact version.
 *  A14 top-level `permissions: {}`; job permissions within the allow-list (security-events: write
 *      only in `sast`).
 *  A15 no forbidden triggers (pull_request_target, workflow_run, issue_comment, issues,
 *      repository_dispatch).
 *  A16 `actions/checkout` with `persist-credentials: false`; full history only in secrets-scan.
 *  A17 no `${{ … }}` expression inside `run:` (event values only through `env:`).
 *  A18 `ci-ok` needs every gate job, runs `if: always()`, and is the documented required check.
 *  A19 wasm-ontology and workers share their `if`; workers needs wasm-ontology.
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseDocument } from "yaml";
import { isMain } from "./lib.ts";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => v !== null && typeof v === "object" && !Array.isArray(v);

export const RUNNER = "ubuntu-24.04";

/** A1: workflow → job → timeout-minutes (HP-020 C-2 values carried over). */
export const REQUIRED_JOBS: Readonly<Record<string, Readonly<Record<string, number>>>> = {
  "ci.yml": {
    changes: 5,
    ts: 15,
    rust: 20,
    "rust-pgdiff": 15,
    "supply-chain-rust": 10,
    "supply-chain-npm": 10,
    "secrets-scan": 10,
    sast: 15,
    "web-build-preview": 15,
    "web-e2e": 20,
    "wasm-ontology": 15,
    workers: 10,
    "deploy-preview": 15,
    "ci-ok": 5,
  },
  "deploy-production.yml": { "ci-passed": 5, deploy: 15 },
  "rollback-production.yml": { rollback: 10 },
  "weekly-audit.yml": { rust: 15, npm: 10 },
  "poc.yml": { measure: 30 },
};

/** A2: jobs that touch an environment (and its secrets). */
export const ENVIRONMENT_JOBS: Readonly<Record<string, readonly string[]>> = {
  "ci.yml": ["deploy-preview"],
  "deploy-production.yml": ["deploy"],
  "rollback-production.yml": ["rollback"],
  "poc.yml": ["measure"],
  // (Q) private + Pro only (HP-036 §5); optional file.
  "preview.yml": ["deploy-preview"],
};
const PRODUCTION_WORKFLOWS = ["deploy-production.yml", "rollback-production.yml"];

/** A4: allowed action repositories (HP-036 §2 A-2). */
export const ALLOWED_ACTIONS = [
  "actions/checkout",
  "actions/setup-node",
  "actions/cache",
  "actions/upload-artifact",
  "actions/download-artifact",
  "github/codeql-action",
];

/** A6: secret → where it may appear (workflow file, optional job id). */
export const SECRET_SCOPES: Readonly<Record<string, readonly [string, string | null][]>> = {
  CF_API_TOKEN_PRODUCTION: [
    ["deploy-production.yml", "deploy"],
    ["rollback-production.yml", "rollback"],
  ],
  CF_API_TOKEN_PREVIEW: [
    ["ci.yml", "deploy-preview"],
    ["preview.yml", null],
  ],
  CF_API_TOKEN_POC: [["poc.yml", "measure"]],
};

export const PREVIEW_BUILD_JOB = "web-build-preview";
export const G1_LINE = 'test -z "${DK_CONTENT_MODE:-}" || test "$DK_CONTENT_MODE" = production';
export const WEB_DEPS_LINE = "node scripts/ci/check-web-deps.ts";
export const CARGO_AUDIT_INSTALL_LINE =
  'cargo install --locked "cargo-audit@${CARGO_AUDIT_VERSION}"';
export const FORBIDDEN_TRIGGERS = [
  "pull_request_target",
  "workflow_run",
  "issue_comment",
  "issues",
  "repository_dispatch",
];
/** A14: permissions a job may request. */
export const ALLOWED_PERMISSIONS: Readonly<Record<string, string>> = {
  contents: "read",
  actions: "read",
};
export const SAST_JOB = "sast";
export const GITLEAKS_JOB = "secrets-scan";
/** A18: not a gate (waits for the Owner's approval under (P)), so not in `ci-ok`. */
export const NOT_IN_CI_OK = new Set(["ci-ok", "deploy-preview"]);

export interface Repo {
  /** `.github/workflows/<file>` → parsed YAML. */
  workflows: Record<string, Obj>;
  /** `.github/actions/<name>/action.yml` → parsed YAML. */
  actions: Record<string, Obj>;
  /** Raw text per workflow (string rules). */
  texts: Record<string, string>;
  gitlabCiExists: boolean;
  branchProtectionDoc: string;
}

export function parseYaml(text: string): Obj {
  const doc = parseDocument(text, { prettyErrors: true });
  const problems = [...doc.errors, ...doc.warnings];
  if (problems.length > 0) throw new Error(problems.map((e) => e.message).join("\n"));
  const value = doc.toJS({ maxAliasCount: 10_000 }) as unknown;
  if (!isObj(value)) throw new Error("top level is not a mapping");
  return value;
}

const jobsOf = (wf: Obj): [string, Obj][] =>
  isObj(wf.jobs) ? (Object.entries(wf.jobs).filter(([, j]) => isObj(j)) as [string, Obj][]) : [];
const stepsOf = (job: Obj): Obj[] =>
  Array.isArray(job.steps) ? (job.steps.filter(isObj) as Obj[]) : [];

/** `on:` as a key list (`on: push`, `on: [push]`, `on: {push: …}`; YAML 1.1 may read `on` as true). */
export function triggersOf(wf: Obj): string[] {
  const on = wf.on ?? (wf as Record<string, unknown>)["true"];
  if (typeof on === "string") return [on];
  if (Array.isArray(on)) return on.map(String);
  return isObj(on) ? Object.keys(on) : [];
}

/** Every string inside a value (for text rules over a job or step). */
function strings(v: unknown, out: string[] = []): string[] {
  if (typeof v === "string") out.push(v);
  else if (Array.isArray(v)) v.forEach((x) => strings(x, out));
  else if (isObj(v)) Object.values(v).forEach((x) => strings(x, out));
  return out;
}

/** All `uses:` values with their location. */
function usesOf(repo: Repo): [string, string][] {
  const out: [string, string][] = [];
  for (const [file, wf] of Object.entries(repo.workflows))
    for (const [id, job] of jobsOf(wf)) {
      if (typeof job.uses === "string") out.push([`${file} ${id}`, job.uses]);
      for (const s of stepsOf(job))
        if (typeof s.uses === "string") out.push([`${file} ${id}`, s.uses]);
    }
  for (const [name, action] of Object.entries(repo.actions)) {
    const runs = isObj(action.runs) ? action.runs : {};
    for (const s of stepsOf(runs as Obj))
      if (typeof s.uses === "string") out.push([`action ${name}`, s.uses]);
  }
  return out;
}

/** `run:` scripts with their location (workflows + composite actions). */
function runsOf(repo: Repo): [string, string, Obj][] {
  const out: [string, string, Obj][] = [];
  for (const [file, wf] of Object.entries(repo.workflows))
    for (const [id, job] of jobsOf(wf))
      for (const s of stepsOf(job))
        if (typeof s.run === "string") out.push([`${file} ${id}`, s.run, s]);
  for (const [name, action] of Object.entries(repo.actions)) {
    const runs = isObj(action.runs) ? action.runs : {};
    for (const s of stepsOf(runs as Obj))
      if (typeof s.run === "string") out.push([`action ${name}`, s.run, s]);
  }
  return out;
}

const SHA_PINNED = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_./-]+)?@[0-9a-f]{40}$/;

export function checkCiPolicy(repo: Repo): string[] {
  const v: string[] = [];
  const wfs = repo.workflows;

  // --- A1 / A10: required workflows and jobs, timeouts, runner
  for (const [file, jobs] of Object.entries(REQUIRED_JOBS)) {
    const wf = wfs[file];
    if (!wf) {
      v.push(`A1: workflow ${file} missing`);
      continue;
    }
    const map = new Map(jobsOf(wf));
    for (const [id, timeout] of Object.entries(jobs)) {
      const job = map.get(id);
      if (!job) v.push(`A1: ${file} job ${id} missing`);
      else if (job["timeout-minutes"] !== timeout)
        v.push(`A1: ${file} ${id}: timeout-minutes must be ${timeout}`);
    }
  }
  for (const [file, wf] of Object.entries(wfs))
    for (const [id, job] of jobsOf(wf)) {
      if (typeof job["timeout-minutes"] !== "number")
        v.push(`A1: ${file} ${id}: timeout-minutes missing`);
      if (job.uses === undefined && job["runs-on"] !== RUNNER)
        v.push(
          `A10: ${file} ${id}: runs-on must be exactly "${RUNNER}" (no self-hosted, no expressions)`,
        );
    }

  // --- A2: environments, production triggers and concurrency
  for (const [file, ids] of Object.entries(ENVIRONMENT_JOBS)) {
    const wf = wfs[file];
    if (!wf) continue;
    const map = new Map(jobsOf(wf));
    for (const id of ids) {
      const job = map.get(id);
      const env = job?.environment;
      const name = isObj(env) ? env.name : env;
      if (job && (typeof name !== "string" || name === ""))
        v.push(`A2: ${file} ${id}: must declare an environment`);
    }
  }
  for (const file of PRODUCTION_WORKFLOWS) {
    const wf = wfs[file];
    if (!wf) continue;
    const triggers = triggersOf(wf);
    if (triggers.length !== 1 || triggers[0] !== "workflow_dispatch")
      v.push(`A2: ${file}: trigger must be workflow_dispatch only`);
    const c = wf.concurrency;
    if (!isObj(c) || c.group !== "production" || c["cancel-in-progress"] !== false)
      v.push(`A2: ${file}: concurrency must be { group: production, cancel-in-progress: false }`);
    for (const [id, job] of jobsOf(wf)) {
      const env = job.environment;
      const name = isObj(env) ? env.name : env;
      if (job.environment !== undefined && name !== "production")
        v.push(`A2: ${file} ${id}: environment must be production`);
    }
  }

  // --- A3 / A4: pinned and allow-listed actions, pinned images
  for (const [where, uses] of usesOf(repo)) {
    if (uses.startsWith("./")) {
      if (uses.startsWith("./.github/workflows/") || uses.startsWith("./.github/actions/"))
        continue;
      v.push(`A4: ${where}: local uses must live under ./.github/ (${uses})`);
      continue;
    }
    if (!SHA_PINNED.test(uses)) {
      v.push(`A3: ${where}: uses must be pinned by a 40-hex commit SHA (${uses})`);
      continue;
    }
    const repoName = uses.split("@")[0]!.split("/").slice(0, 2).join("/");
    if (!ALLOWED_ACTIONS.includes(repoName)) v.push(`A4: ${where}: action ${repoName} not allowed`);
    if (uses.includes(".github/workflows/"))
      v.push(`A4: ${where}: reusable workflows only from this repository`);
  }
  for (const [file, wf] of Object.entries(wfs))
    for (const [id, job] of jobsOf(wf)) {
      const images: unknown[] = [];
      const c = job.container;
      images.push(isObj(c) ? c.image : c);
      if (isObj(job.services))
        for (const s of Object.values(job.services)) images.push(isObj(s) ? s.image : s);
      for (const img of images)
        if (img !== undefined && !(typeof img === "string" && /@sha256:[0-9a-f]{64}$/.test(img)))
          v.push(`A3: ${file} ${id}: image must be pinned by @sha256: (${String(img)})`);
    }

  // --- A5: debug switches, Cloudflare token variable only in step env
  for (const [file, text] of Object.entries(repo.texts))
    for (const flag of ["ACTIONS_STEP_DEBUG", "ACTIONS_RUNNER_DEBUG"])
      if (text.includes(flag)) v.push(`A5: ${file}: ${flag} must not appear`);
  for (const [file, wf] of Object.entries(wfs)) {
    if (isObj(wf.env) && "CLOUDFLARE_API_TOKEN" in wf.env)
      v.push(`A5: ${file}: CLOUDFLARE_API_TOKEN only in a step env`);
    for (const [id, job] of jobsOf(wf))
      if (isObj(job.env) && "CLOUDFLARE_API_TOKEN" in job.env)
        v.push(`A5: ${file} ${id}: CLOUDFLARE_API_TOKEN only in a step env`);
  }

  // --- A6: secrets
  for (const [file, wf] of Object.entries(wfs)) {
    const top = strings({ on: wf.on, env: wf.env, defaults: wf.defaults }).join("\n");
    if (/secrets\./.test(top)) v.push(`A6: ${file}: secrets only inside a job step`);
    for (const [id, job] of jobsOf(wf)) {
      for (const m of strings(job)
        .join("\n")
        .matchAll(/secrets\.([A-Za-z0-9_]+)/g)) {
        const name = m[1] as string;
        const scopes = SECRET_SCOPES[name];
        if (!scopes) {
          v.push(`A6: ${file} ${id}: secret ${name} is not allowed`);
          continue;
        }
        if (!scopes.some(([f, j]) => f === file && (j === null || j === id)))
          v.push(
            `A6: ${file} ${id}: ${name} is only allowed in ${scopes.map(([f, j]) => `${f}${j ? ` ${j}` : ""}`).join(", ")}`,
          );
      }
      if (isObj(job.env) && strings(job.env).some((s) => s.includes("secrets.")))
        v.push(`A6: ${file} ${id}: secrets only in a step env (not job env)`);
    }
  }

  // --- A7: preview content mode
  for (const [file, wf] of Object.entries(wfs))
    for (const [id, job] of jobsOf(wf)) {
      const steps = stepsOf(job).filter((s) => s.run !== G1_LINE);
      // Keys too (an env named DK_CONTENT_MODE counts), so stringify instead of `strings`.
      const text = JSON.stringify({ ...job, steps });
      const isPreviewBuild = file === "ci.yml" && id === PREVIEW_BUILD_JOB;
      if (!isPreviewBuild && text.includes("build:preview"))
        v.push(`A7: ${file} ${id}: build:preview only in ${PREVIEW_BUILD_JOB}`);
      if (!isPreviewBuild && text.includes("DK_CONTENT_MODE"))
        v.push(`A7: ${file} ${id}: DK_CONTENT_MODE only in ${PREVIEW_BUILD_JOB} and the G1 line`);
    }
  const deployJob = new Map(jobsOf(wfs["deploy-production.yml"] ?? {})).get("deploy");
  if (deployJob && !stepsOf(deployJob).some((s) => s.run === G1_LINE))
    v.push("A7: deploy-production.yml deploy: G1 line missing");

  // --- A8: no GitLab CI left
  if (repo.gitlabCiExists) v.push("A8: .gitlab-ci.yml must be removed (ADR-0014)");
  for (const [file, text] of Object.entries(repo.texts)) {
    if (/\$CI_[A-Z_]+|\$\{CI_[A-Z_]+/.test(text)) v.push(`A8: ${file}: GitLab $CI_* variable`);
    const wf = wfs[file] ?? {};
    for (const key of ["stages", "include", "workflow", "variables", "image"])
      if (key in wf) v.push(`A8: ${file}: GitLab keyword "${key}" at the top level`);
  }

  // --- A9 / A15: triggers
  for (const [file, wf] of Object.entries(wfs)) {
    const triggers = triggersOf(wf);
    if (triggers.includes("schedule") && file !== "weekly-audit.yml")
      v.push(`A9: ${file}: schedule trigger only in weekly-audit.yml`);
    for (const t of FORBIDDEN_TRIGGERS)
      if (triggers.includes(t)) v.push(`A15: ${file}: forbidden trigger ${t}`);
  }

  // --- A11: rollback input check first
  const rollback = new Map(jobsOf(wfs["rollback-production.yml"] ?? {})).get("rollback");
  if (rollback) {
    const first = stepsOf(rollback)[0];
    const env = isObj(first?.env) ? first.env : {};
    if (
      typeof first?.run !== "string" ||
      !first.run.includes("^[0-9a-f-]{36}$") ||
      env.VERSION_ID !== "${{ inputs.version_id }}"
    )
      v.push("A11: rollback-production.yml rollback: first step must validate version_id");
  }

  // --- A12: web dependency gate
  const ts = new Map(jobsOf(wfs["ci.yml"] ?? {})).get("ts");
  if (ts && !stepsOf(ts).some((s) => s.run === WEB_DEPS_LINE))
    v.push(`A12: ci.yml ts: must run \`${WEB_DEPS_LINE}\``);

  // --- A13: cargo-audit
  const audit = wfs["weekly-audit.yml"];
  if (audit) {
    const runs = jobsOf(audit).flatMap(([, j]) =>
      stepsOf(j).flatMap((s) => (typeof s.run === "string" ? [s.run] : [])),
    );
    const versions = jobsOf(audit).flatMap(([, j]) =>
      isObj(j.env) && j.env.CARGO_AUDIT_VERSION !== undefined
        ? [String(j.env.CARGO_AUDIT_VERSION)]
        : [],
    );
    if (!runs.includes(CARGO_AUDIT_INSTALL_LINE))
      v.push(
        `A13: weekly-audit.yml: cargo-audit must be installed with \`${CARGO_AUDIT_INSTALL_LINE}\``,
      );
    if (versions.length !== 1 || !/^\d+\.\d+\.\d+$/.test(versions[0] as string))
      v.push("A13: weekly-audit.yml: CARGO_AUDIT_VERSION must be one exact x.y.z version");
    if (
      runs.some(
        (r) =>
          r !== CARGO_AUDIT_INSTALL_LINE &&
          (/cargo\s+install\b.*cargo-audit/.test(r) ||
            /cargo-audit[^\s]*\.(tgz|tar\.gz|zip)\b/.test(r)),
      )
    )
      v.push(
        "A13: weekly-audit.yml: only the pinned --locked cargo install of cargo-audit is allowed",
      );
    if (!runs.some((r) => r.includes("cargo deny --locked check advisories")))
      v.push("A13: weekly-audit.yml: must run `cargo deny --locked check advisories` (the gate)");
  }

  // --- A14: permissions
  for (const [file, wf] of Object.entries(wfs)) {
    if (!isObj(wf.permissions) || Object.keys(wf.permissions).length !== 0)
      v.push(`A14: ${file}: top-level permissions must be {}`);
    for (const [id, job] of jobsOf(wf)) {
      const p = job.permissions;
      if (!isObj(p)) {
        v.push(`A14: ${file} ${id}: job permissions must be an explicit map`);
        continue;
      }
      for (const [scope, level] of Object.entries(p)) {
        const ok =
          ALLOWED_PERMISSIONS[scope] === level ||
          (scope === "security-events" &&
            level === "write" &&
            file === "ci.yml" &&
            id === SAST_JOB);
        if (!ok) v.push(`A14: ${file} ${id}: permission ${scope}: ${String(level)} not allowed`);
      }
    }
  }

  // --- A16: checkout
  for (const [file, wf] of Object.entries(wfs))
    for (const [id, job] of jobsOf(wf))
      for (const s of stepsOf(job)) {
        if (typeof s.uses !== "string" || !s.uses.startsWith("actions/checkout@")) continue;
        const w = isObj(s.with) ? s.with : {};
        if (w["persist-credentials"] !== false)
          v.push(`A16: ${file} ${id}: actions/checkout needs persist-credentials: false`);
        if (
          w["fetch-depth"] !== undefined &&
          w["fetch-depth"] !== 1 &&
          !(file === "ci.yml" && id === GITLEAKS_JOB)
        )
          v.push(`A16: ${file} ${id}: fetch-depth other than 1 only in ${GITLEAKS_JOB}`);
      }

  // --- A17: no expressions in run
  for (const [where, run] of runsOf(repo))
    if (run.includes("${{"))
      v.push(`A17: ${where}: no \${{ }} inside run: — pass values through env:`);

  // --- A18: ci-ok
  const ci = wfs["ci.yml"];
  if (ci) {
    const jobs = new Map(jobsOf(ci));
    const ok = jobs.get("ci-ok");
    if (ok) {
      const needs = new Set(Array.isArray(ok.needs) ? ok.needs.map(String) : []);
      for (const id of jobs.keys())
        if (!NOT_IN_CI_OK.has(id) && !needs.has(id)) v.push(`A18: ci.yml ci-ok must need ${id}`);
      if (ok.if !== "always()") v.push("A18: ci.yml ci-ok must run if: always()");
    }
    if (!/`ci-ok`/.test(repo.branchProtectionDoc))
      v.push("A18: docs/dev/BRANCH_PROTECTION.md must name `ci-ok` as the required status check");

    // --- A19: wasm-ontology / workers
    const wasm = jobs.get("wasm-ontology");
    const workers = jobs.get("workers");
    if (wasm && workers) {
      if (wasm.if !== workers.if)
        v.push("A19: ci.yml wasm-ontology and workers must have the same if");
      const needs = Array.isArray(workers.needs)
        ? workers.needs.map(String)
        : [String(workers.needs)];
      if (!needs.includes("wasm-ontology")) v.push("A19: ci.yml workers must need wasm-ontology");
    }
  }

  return v;
}

export function loadRepo(root: string): Repo {
  const wfDir = join(root, ".github", "workflows");
  const workflows: Record<string, Obj> = {};
  const texts: Record<string, string> = {};
  for (const f of existsSync(wfDir) ? readdirSync(wfDir) : []) {
    if (!/\.ya?ml$/.test(f)) continue;
    texts[f] = readFileSync(join(wfDir, f), "utf8");
    workflows[f] = parseYaml(texts[f]);
  }
  const actDir = join(root, ".github", "actions");
  const actions: Record<string, Obj> = {};
  for (const d of existsSync(actDir) ? readdirSync(actDir) : []) {
    const file = join(actDir, d, "action.yml");
    if (existsSync(file)) actions[d] = parseYaml(readFileSync(file, "utf8"));
  }
  const bp = join(root, "docs", "dev", "BRANCH_PROTECTION.md");
  return {
    workflows,
    actions,
    texts,
    gitlabCiExists: existsSync(join(root, ".gitlab-ci.yml")),
    branchProtectionDoc: existsSync(bp) ? readFileSync(bp, "utf8") : "",
  };
}

function main(argv: string[]): number {
  const root = resolve(argv[0] ?? join(dirname(fileURLToPath(import.meta.url)), "..", ".."));
  let violations: string[];
  try {
    violations = checkCiPolicy(loadRepo(root));
  } catch (err) {
    console.error(`[ci-policy] FAIL: ${(err as Error).message}`);
    return 1;
  }
  if (violations.length > 0) {
    console.error(`[ci-policy] FAIL: ${violations.length} violation(s)`);
    for (const x of violations) console.error(`  - ${x}`);
    return 1;
  }
  console.log(`[ci-policy] ok ${join(root, ".github")}`);
  return 0;
}

if (isMain(import.meta.url)) process.exit(main(process.argv.slice(2)));
