/**
 * `node scripts/ci/check-ci-policy.ts [.gitlab-ci.yml]` — CI policy check (HP-020 C-12, ADR-0013,
 * BASELINE SEC-01·43). Parses the GitLab CI file with `yaml` and fails on any violation:
 *
 *  1. C-2 jobs exist with the fixed stage / timeout / interruptible / tags (+ fixed `stages`).
 *  2. Deploy-family jobs (`deploy:*`, `stop:preview`, `verify:production`, `rollback:production`):
 *     tags exactly ["saas-linux-small-amd64"], not interruptible, have an `environment`.
 *     Production deploy is manual with allow_failure false and `resource_group: production`.
 *  3. Every `image` is pinned by digest (`@sha256:`); template jobs without `image` are skipped.
 *  4. `include`: no `remote`/`local`; `project` includes need a 40-hex `ref`.
 *  5. No CI_DEBUG_TRACE / CI_DEBUG_SERVICES anywhere; no `CLOUDFLARE_API_TOKEN` variable definition.
 *  6. Production token only in production deploy/rollback jobs, preview token only in `deploy:preview`.
 *     Tokens only as a one-command env prefix; no export / set -x / env dumps in deploy jobs.
 *  7. `build:preview` and `DK_CONTENT_MODE` only in `build:web:preview` (+ the exact G1 lines).
 *  8. No GitHub Actions leftovers (`pull_request`, `${{`, `runs-on`, top-level `on`/`jobs`).
 *  9. Only `audit:weekly*` jobs run in scheduled pipelines; every job declares `rules`.
 * 10. Heavy (PC) runner tag (REVIEW-HP-020 M1): `$HEAVY_RUNNER_TAG` appears only as
 *     `RUNNER_TAG` of a rule whose `if` is exactly the same-project MR condition, its global default
 *     is the SaaS tag, and every such rule is followed by an MR rule with the SaaS tag (fork MRs).
 * 11. `rollback:production` validates ROLLBACK_VERSION_ID before anything else (REVIEW-HP-020 m2).
 * 12. `ts` runs the ADR-0006 E2 web dependency gate (`node scripts/ci/check-web-deps.ts`, HP-034).
 * 13. `audit:weekly` runs cargo-deny advisories and the auxiliary cargo-audit (HP-015): installed
 *     only as `cargo install --locked "cargo-audit@${CARGO_AUDIT_VERSION}"` with an exact
 *     CARGO_AUDIT_VERSION (REVIEW-HP-034 m2), no downloaded binary, audit via cargo-audit.sh.
 * 14. `wasm:ontology` and `workers` (DEV-POC-LOCAL-02 L0-7, decision A) have identical rules whose
 *     `changes` cover the Worker and Wasm inputs; `workers` needs `wasm:ontology` with artifacts
 *     (not optional); `wasm:ontology` checks the CLI version and keeps `generated/` as an artifact.
 */
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseDocument } from "yaml";
import { isMain } from "./lib.ts";

export const SAAS_TAG = "saas-linux-small-amd64";
const RUNNER_TAG = "$RUNNER_TAG";
const HEAVY_TAG = "$HEAVY_RUNNER_TAG";
/** The only `if` that may select the heavy (PC) runner: same-project MRs (REVIEW-HP-020 M1). */
export const MR_SAME_IF =
  '$CI_PIPELINE_SOURCE == "merge_request_event" && $CI_MERGE_REQUEST_SOURCE_PROJECT_ID == $CI_PROJECT_ID';
const MR_IF = '$CI_PIPELINE_SOURCE == "merge_request_event"';
/** First script line of `rollback:production` (REVIEW-HP-020 m2). */
export const ROLLBACK_ID_CHECK_LINE =
  'bash scripts/ci/check-version-id.sh "${ROLLBACK_VERSION_ID:-}"';

export const STAGES = ["check", "test", "build", "e2e", "deploy", "verify"];

interface JobSpec {
  stage: string;
  timeout: string;
  interruptible: boolean;
  /** undefined = template job (tags come from the GitLab template). */
  tags?: string[];
}

/** C-2 table. `deploy:production:gateway` is reserved for Phase 2 and may be absent. */
export const REQUIRED_JOBS: Readonly<Record<string, JobSpec>> = {
  ts: { stage: "check", timeout: "15m", interruptible: true, tags: [SAAS_TAG] },
  rust: { stage: "check", timeout: "20m", interruptible: true, tags: [RUNNER_TAG] },
  "rust:pgdiff": { stage: "check", timeout: "15m", interruptible: true, tags: [SAAS_TAG] },
  "supply-chain:rust": { stage: "check", timeout: "10m", interruptible: true, tags: [SAAS_TAG] },
  "supply-chain:npm": { stage: "check", timeout: "10m", interruptible: true, tags: [SAAS_TAG] },
  "secrets-scan": { stage: "check", timeout: "10m", interruptible: true, tags: [SAAS_TAG] },
  "semgrep-sast": { stage: "check", timeout: "15m", interruptible: true },
  "sast:gate": { stage: "check", timeout: "5m", interruptible: true, tags: [SAAS_TAG] },
  "build:web:preview": { stage: "build", timeout: "15m", interruptible: true, tags: [RUNNER_TAG] },
  "build:web:production": {
    stage: "build",
    timeout: "15m",
    interruptible: true,
    tags: [SAAS_TAG],
  },
  "e2e:web": { stage: "e2e", timeout: "20m", interruptible: true, tags: [RUNNER_TAG] },
  "deploy:preview": { stage: "deploy", timeout: "15m", interruptible: false, tags: [SAAS_TAG] },
  "stop:preview": { stage: "deploy", timeout: "5m", interruptible: false, tags: [SAAS_TAG] },
  "deploy:production:web": {
    stage: "deploy",
    timeout: "15m",
    interruptible: false,
    tags: [SAAS_TAG],
  },
  "verify:production": { stage: "verify", timeout: "5m", interruptible: false, tags: [SAAS_TAG] },
  "rollback:production": {
    stage: "deploy",
    timeout: "10m",
    interruptible: false,
    tags: [SAAS_TAG],
  },
  "audit:weekly": { stage: "check", timeout: "10m", interruptible: true, tags: [SAAS_TAG] },
  "wasm:ontology": { stage: "check", timeout: "15m", interruptible: true, tags: [SAAS_TAG] },
  workers: { stage: "check", timeout: "10m", interruptible: true, tags: [SAAS_TAG] },
};

/** Rule 14: inputs that must trigger both wasm:ontology and workers. */
export const WORKERS_REQUIRED_CHANGES = [
  "workers/**/*",
  "crates/ontology-core/**/*",
  "crates/ontology-wasm/**/*",
  "crates/domain-core/**/*",
  "Cargo.lock",
  "rust-toolchain.toml",
  "pnpm-lock.yaml",
  "package.json",
  "pnpm-workspace.yaml",
  "tsconfig.base.json",
  "packages/**/*",
  ".gitlab-ci.yml",
];
export const WASM_BUILD_LINE = "bash scripts/wasm/build-ontology.sh";

/** C-7: needs of the production deploy (job → [optional, artifacts]). */
export const PRODUCTION_NEEDS: Readonly<Record<string, [boolean, boolean]>> = {
  ts: [true, false],
  rust: [true, false],
  "supply-chain:rust": [true, false],
  "supply-chain:npm": [true, false],
  "semgrep-sast": [true, false],
  "sast:gate": [true, false],
  "e2e:web": [true, false],
  "secrets-scan": [false, false],
  "build:web:production": [false, true],
};

const PRODUCTION_TOKEN = "CF_API_TOKEN_PRODUCTION";
const PREVIEW_TOKEN = "CF_API_TOKEN_PREVIEW";
const PRODUCTION_TOKEN_JOBS = new Set([
  "deploy:production:web",
  "rollback:production",
  "deploy:production:gateway",
]);
const PREVIEW_TOKEN_JOBS = new Set(["deploy:preview"]);
/** G1 line allowed (exactly) in the production build/deploy jobs. */
export const G1_LINE = 'test -z "${DK_CONTENT_MODE:-}" || test "$DK_CONTENT_MODE" = production';
const G1_JOBS = new Set(["build:web:production", "deploy:production:web"]);
const PREVIEW_BUILD_JOB = "build:web:preview";

export const WEB_DEPS_LINE = "node scripts/ci/check-web-deps.ts";
export const CARGO_AUDIT_INSTALL_LINE =
  'cargo install --locked "cargo-audit@${CARGO_AUDIT_VERSION}"';
export const CARGO_AUDIT_RUN_LINE = "bash scripts/ci/cargo-audit.sh deny.toml";
const CARGO_DENY_ADVISORIES = /cargo deny --locked check advisories/;

/** Top-level keys that are GitLab keywords, not jobs. */
const GLOBAL_KEYWORDS = new Set([
  "default",
  "include",
  "stages",
  "variables",
  "workflow",
  "image",
  "services",
  "cache",
  "before_script",
  "after_script",
  "spec",
]);

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => v !== null && typeof v === "object" && !Array.isArray(v);

export const isDeployFamily = (name: string): boolean =>
  name.startsWith("deploy:") ||
  name === "stop:preview" ||
  name === "verify:production" ||
  name === "rollback:production";

/** Flattens nested script arrays (YAML anchors inside `script`) into lines. */
export function scriptLines(job: Obj): string[] {
  const out: string[] = [];
  const walk = (v: unknown) => {
    if (Array.isArray(v)) v.forEach(walk);
    else if (typeof v === "string") out.push(v);
  };
  for (const key of ["before_script", "script", "after_script"]) walk(job[key]);
  return out;
}

const imageName = (image: unknown): string | undefined =>
  typeof image === "string" ? image : isObj(image) ? (image.name as string) : undefined;

function variableMaps(config: Obj): [string, Obj][] {
  const maps: [string, Obj][] = [];
  if (isObj(config.variables)) maps.push(["variables", config.variables]);
  if (isObj(config.default) && isObj(config.default.variables))
    maps.push(["default.variables", config.default.variables]);
  for (const [name, job] of Object.entries(config)) {
    if (!isObj(job) || GLOBAL_KEYWORDS.has(name)) continue;
    if (isObj(job.variables)) maps.push([`${name}.variables`, job.variables]);
    if (Array.isArray(job.rules))
      job.rules.forEach((r, i) => {
        if (isObj(r) && isObj(r.variables))
          maps.push([`${name}.rules[${i}].variables`, r.variables]);
      });
  }
  if (isObj(config.workflow) && Array.isArray(config.workflow.rules))
    config.workflow.rules.forEach((r, i) => {
      if (isObj(r) && isObj(r.variables))
        maps.push([`workflow.rules[${i}].variables`, r.variables]);
    });
  return maps;
}

/** Parses GitLab CI YAML (anchors resolved). Throws on YAML errors or warnings. */
export function parseCi(text: string): Obj {
  const doc = parseDocument(text, { merge: true, prettyErrors: true });
  const problems = [...doc.errors, ...doc.warnings];
  if (problems.length > 0) throw new Error(problems.map((e) => e.message).join("\n"));
  const value = doc.toJS({ maxAliasCount: 10_000 }) as unknown;
  if (!isObj(value)) throw new Error("top level is not a mapping");
  return value;
}

export function checkCiPolicy(text: string): string[] {
  const v: string[] = [];
  let config: Obj;
  try {
    config = parseCi(text);
  } catch (err) {
    return [`YAML: ${(err as Error).message}`];
  }

  const jobs = Object.entries(config).filter(
    ([name, job]) => !name.startsWith(".") && !GLOBAL_KEYWORDS.has(name) && isObj(job),
  ) as [string, Obj][];
  const jobMap = new Map(jobs);

  // --- 1. stages and C-2 jobs
  if (JSON.stringify(config.stages) !== JSON.stringify(STAGES))
    v.push(`stages must be ${JSON.stringify(STAGES)}`);
  for (const [name, spec] of Object.entries(REQUIRED_JOBS)) {
    const job = jobMap.get(name);
    if (!job) {
      v.push(`${name}: required job missing (C-2)`);
      continue;
    }
    if (job.stage !== spec.stage) v.push(`${name}: stage must be ${spec.stage}`);
    if (job.timeout !== spec.timeout) v.push(`${name}: timeout must be ${spec.timeout}`);
    if (job.interruptible !== spec.interruptible)
      v.push(`${name}: interruptible must be ${spec.interruptible}`);
    if (spec.tags && JSON.stringify(job.tags) !== JSON.stringify(spec.tags))
      v.push(`${name}: tags must be ${JSON.stringify(spec.tags)}`);
    if (spec.tags?.[0] === RUNNER_TAG) {
      // C-6 + M1: RUNNER_TAG comes from rules; only same-project MR rules may use the heavy (PC)
      // runner tag, and each of them needs a later MR rule with the SaaS tag for fork MRs.
      const rules = (job.rules as unknown[]) ?? [];
      let heavyAt = -1;
      for (const [i, r] of rules.entries()) {
        const tag = isObj(r) && isObj(r.variables) ? r.variables.RUNNER_TAG : undefined;
        const ifExpr = isObj(r) ? String(r.if ?? "") : "";
        if (tag === HEAVY_TAG && ifExpr === MR_SAME_IF) {
          heavyAt = i;
          continue;
        }
        if (tag !== SAAS_TAG)
          v.push(
            `${name}: rules[${i}] must set RUNNER_TAG to the SaaS tag ($HEAVY_RUNNER_TAG only on the same-project MR rule)`,
          );
        if (heavyAt >= 0 && tag === SAAS_TAG && ifExpr === MR_IF) heavyAt = -2; // fork rule found
      }
      if (heavyAt >= 0)
        v.push(
          `${name}: the same-project MR rule needs a later MR rule with the SaaS tag (fork MRs)`,
        );
    }
  }

  // --- 10. $HEAVY_RUNNER_TAG only where rule 1 allows it
  const globalVars = isObj(config.variables) ? config.variables : {};
  if (globalVars.HEAVY_RUNNER_TAG !== SAAS_TAG)
    v.push(`variables.HEAVY_RUNNER_TAG default must be ${SAAS_TAG} (the Owner overrides it)`);
  const heavyRef = (x: unknown) => (JSON.stringify(x) ?? "").includes("HEAVY_RUNNER_TAG");
  for (const [name, job] of jobs) {
    const allowRuleTag = REQUIRED_JOBS[name]?.tags?.[0] === RUNNER_TAG;
    const { rules, ...rest } = job;
    if (heavyRef(rest))
      v.push(`${name}: $HEAVY_RUNNER_TAG may only appear in a same-project MR rule's RUNNER_TAG`);
    for (const [i, r] of (Array.isArray(rules) ? rules : []).entries()) {
      if (!heavyRef(r)) continue;
      const ok =
        allowRuleTag &&
        isObj(r) &&
        r.if === MR_SAME_IF &&
        isObj(r.variables) &&
        r.variables.RUNNER_TAG === HEAVY_TAG &&
        Object.keys(r.variables).length === 1 &&
        !heavyRef({ ...r, variables: {} });
      if (!ok)
        v.push(
          `${name}: rules[${i}] — $HEAVY_RUNNER_TAG may only appear in a same-project MR rule's RUNNER_TAG`,
        );
    }
  }
  for (const key of ["default", "workflow"])
    if (heavyRef(config[key])) v.push(`${key}: $HEAVY_RUNNER_TAG must not be used here`);

  // --- workflow
  const wf =
    isObj(config.workflow) && Array.isArray(config.workflow.rules) ? config.workflow.rules : [];
  const lastWf = wf[wf.length - 1];
  if (!isObj(lastWf) || lastWf.when !== "never" || "if" in lastWf)
    v.push("workflow.rules must end with `- when: never`");

  // --- 2. deploy family + production deploy rules
  for (const [name, job] of jobs) {
    if (!isDeployFamily(name)) continue;
    if (JSON.stringify(job.tags) !== JSON.stringify([SAAS_TAG]))
      v.push(`${name}: deploy-family tags must be exactly ["${SAAS_TAG}"] (no variables)`);
    if (job.interruptible === true) v.push(`${name}: deploy-family job must not be interruptible`);
    if (!isObj(job.environment)) v.push(`${name}: deploy-family job needs an environment`);
    for (const line of scriptLines(job)) {
      if (/^\s*(export\b|set\s+-[a-z]*x|set\s+-o\s+xtrace|env\s*$|env\s*\||printenv)/.test(line))
        v.push(`${name}: forbidden environment dump / xtrace / export in script: ${line}`);
    }
  }
  for (const name of ["deploy:production:web", "deploy:production:gateway"]) {
    const job = jobMap.get(name);
    if (!job) continue;
    if (job.resource_group !== "production") v.push(`${name}: resource_group must be production`);
    const rules = Array.isArray(job.rules) ? job.rules : [];
    if (rules.length === 0) v.push(`${name}: needs rules`);
    for (const [i, r] of rules.entries()) {
      if (!isObj(r) || r.when !== "manual" || r.allow_failure !== false)
        v.push(`${name}: rules[${i}] must be when: manual, allow_failure: false`);
      if (isObj(r) && !String(r.if ?? "").includes("$CI_COMMIT_BRANCH == $CI_DEFAULT_BRANCH"))
        v.push(`${name}: rules[${i}] must be limited to the default branch`);
    }
  }
  const rollback = jobMap.get("rollback:production");
  if (rollback) {
    if (rollback.resource_group !== "production")
      v.push("rollback:production: resource_group must be production");
    // --- 11. ROLLBACK_VERSION_ID is validated first (REVIEW-HP-020 m2)
    if (scriptLines(rollback)[0] !== ROLLBACK_ID_CHECK_LINE)
      v.push(`rollback:production: first script line must be: ${ROLLBACK_ID_CHECK_LINE}`);
    for (const [i, r] of ((rollback.rules as unknown[]) ?? []).entries())
      if (!isObj(r) || r.when !== "manual")
        v.push(`rollback:production: rules[${i}] must be when: manual`);
  }
  const prod = jobMap.get("deploy:production:web");
  if (prod) {
    const needs = Array.isArray(prod.needs) ? prod.needs : [];
    const got = new Map(
      needs.map((n) =>
        isObj(n)
          ? [String(n.job), [n.optional === true, n.artifacts !== false] as [boolean, boolean]]
          : [String(n), [false, true] as [boolean, boolean]],
      ),
    );
    const want = Object.entries(PRODUCTION_NEEDS);
    if (got.size !== want.length) v.push("deploy:production:web: needs must match C-7 exactly");
    for (const [job, [optional, artifacts]] of want) {
      const g = got.get(job);
      if (!g || g[0] !== optional || g[1] !== artifacts)
        v.push(
          `deploy:production:web: needs ${job} must be optional=${optional}, artifacts=${artifacts}`,
        );
    }
  }

  // --- 3. images pinned by digest
  const pinned = (img: unknown) => /@sha256:[0-9a-f]{64}$/.test(imageName(img) ?? "");
  if (config.image !== undefined && !pinned(config.image)) v.push("image: not pinned by digest");
  if (isObj(config.default) && config.default.image !== undefined && !pinned(config.default.image))
    v.push("default.image: not pinned by digest");
  // Hidden keys too (image anchors live in hidden jobs).
  for (const [name, job] of Object.entries(config).filter(
    ([n, j]) => !GLOBAL_KEYWORDS.has(n) && isObj(j),
  ) as [string, Obj][]) {
    if (job.image !== undefined && !pinned(job.image))
      v.push(`${name}: image not pinned by digest (@sha256:)`);
    for (const s of Array.isArray(job.services) ? job.services : [])
      if (!pinned(s)) v.push(`${name}: service image not pinned by digest`);
  }

  // --- 4. include
  const includes = config.include === undefined ? [] : [config.include].flat();
  for (const inc of includes) {
    if (typeof inc === "string") {
      v.push(`include: string form not allowed (${inc}) — use template:`);
      continue;
    }
    if (!isObj(inc)) continue;
    if ("remote" in inc) v.push("include: remote is forbidden");
    if ("local" in inc) v.push("include: local is not used (single-file policy, C-1)");
    if ("project" in inc && !/^[0-9a-f]{40}$/.test(String(inc.ref ?? "")))
      v.push(`include: project ${String(inc.project)} needs a 40-hex commit SHA ref`);
  }

  // --- 5. debug tracing and CLOUDFLARE_API_TOKEN definitions
  for (const word of ["CI_DEBUG_TRACE", "CI_DEBUG_SERVICES"])
    if (text.includes(word)) v.push(`${word} must not appear in the CI file`);
  for (const [where, map] of variableMaps(config))
    if ("CLOUDFLARE_API_TOKEN" in map)
      v.push(`${where}: CLOUDFLARE_API_TOKEN must not be defined as a variable (set per command)`);

  // --- 6. token scoping
  for (const [name, value] of Object.entries(config)) {
    const s = JSON.stringify(value) ?? "";
    if (s.includes(PRODUCTION_TOKEN) && !PRODUCTION_TOKEN_JOBS.has(name))
      v.push(`${name}: ${PRODUCTION_TOKEN} is only allowed in production deploy/rollback jobs`);
    if (s.includes(PREVIEW_TOKEN) && !PREVIEW_TOKEN_JOBS.has(name))
      v.push(`${name}: ${PREVIEW_TOKEN} is only allowed in deploy:preview`);
  }
  for (const [name, job] of jobs) {
    for (const line of scriptLines(job)) {
      if (!line.includes("CF_API_TOKEN_")) continue;
      if (!/^CLOUDFLARE_API_TOKEN="\$CF_API_TOKEN_(PRODUCTION|PREVIEW)" \S/.test(line))
        v.push(`${name}: a Cloudflare token may only be used as a one-command env prefix`);
      if (/\becho\b|\bprintf\b/.test(line)) v.push(`${name}: token line must not print`);
    }
  }

  // --- 12. ADR-0006 E2 web dependency gate
  const tsJob = jobMap.get("ts");
  if (tsJob && !scriptLines(tsJob).includes(WEB_DEPS_LINE))
    v.push(`ts: must run \`${WEB_DEPS_LINE}\` (ADR-0006 E2)`);

  // --- 13. weekly RustSec audit: cargo-deny gate + cargo-audit built with --locked at a pinned version
  const audit = jobMap.get("audit:weekly");
  if (audit) {
    const lines = scriptLines(audit);
    const vars = isObj(audit.variables) ? audit.variables : {};
    if (!lines.some((l) => CARGO_DENY_ADVISORIES.test(l)))
      v.push("audit:weekly: must run `cargo deny --locked check advisories` (the gate)");
    if (!/^\d+\.\d+\.\d+$/.test(String(vars.CARGO_AUDIT_VERSION ?? "")))
      v.push("audit:weekly: CARGO_AUDIT_VERSION must be an exact x.y.z version");
    const install = lines.indexOf(CARGO_AUDIT_INSTALL_LINE);
    if (install < 0)
      v.push(`audit:weekly: cargo-audit must be installed with \`${CARGO_AUDIT_INSTALL_LINE}\``);
    if (
      lines.some(
        (l, i) =>
          i !== install &&
          (/cargo\s+install\b.*cargo-audit/.test(l) ||
            /cargo-audit[^\s]*\.(tgz|tar\.gz|zip)\b/.test(l)),
      )
    )
      v.push("audit:weekly: only the pinned --locked cargo install of cargo-audit is allowed");
    const run = lines.indexOf(CARGO_AUDIT_RUN_LINE);
    if (run < 0 || run < install)
      v.push(`audit:weekly: must run \`${CARGO_AUDIT_RUN_LINE}\` after installing cargo-audit`);
  }

  // --- 14. wasm:ontology → workers: same rules, required artifact (no skipped Worker tests)
  const wasmJob = jobMap.get("wasm:ontology");
  const workersJob = jobMap.get("workers");
  if (wasmJob && workersJob) {
    if (JSON.stringify(wasmJob.rules) !== JSON.stringify(workersJob.rules))
      v.push("wasm:ontology and workers must have identical rules (L0-7)");
    const changes = new Set(
      (Array.isArray(wasmJob.rules) ? wasmJob.rules : [])
        .flatMap((r) => (isObj(r) && Array.isArray(r.changes) ? r.changes : []))
        .map(String),
    );
    for (const path of WORKERS_REQUIRED_CHANGES)
      if (!changes.has(path)) v.push(`wasm:ontology/workers: rules.changes must include ${path}`);
    const needs = Array.isArray(workersJob.needs) ? workersJob.needs : [];
    const need = needs.find((n) => isObj(n) && n.job === "wasm:ontology");
    if (!isObj(need) || need.artifacts !== true || need.optional === true)
      v.push("workers: must need wasm:ontology with artifacts: true and not optional");
    if (!scriptLines(wasmJob).includes(WASM_BUILD_LINE))
      v.push(`wasm:ontology: must run \`${WASM_BUILD_LINE}\` (CLI version check + build)`);
    const paths =
      isObj(wasmJob.artifacts) && Array.isArray(wasmJob.artifacts.paths)
        ? wasmJob.artifacts.paths
        : [];
    if (!paths.includes("workers/ontology/generated/"))
      v.push("wasm:ontology: artifacts.paths must include workers/ontology/generated/");
  }

  // --- 7. preview build markers
  for (const [name, value] of Object.entries(config)) {
    if (name === PREVIEW_BUILD_JOB) continue;
    let probe = value;
    if (G1_JOBS.has(name) && isObj(value)) {
      const lines = scriptLines(value).filter((l) => l !== G1_LINE);
      probe = { ...value, before_script: [], script: lines, after_script: [] };
    }
    const s = JSON.stringify(probe) ?? "";
    if (s.includes("build:preview"))
      v.push(`${name}: build:preview is only allowed in ${PREVIEW_BUILD_JOB} (G1)`);
    if (s.includes("DK_CONTENT_MODE"))
      v.push(
        `${name}: DK_CONTENT_MODE is only allowed in ${PREVIEW_BUILD_JOB} and the G1 check line`,
      );
  }
  for (const name of G1_JOBS) {
    const job = jobMap.get(name);
    if (job && !scriptLines(job).includes(G1_LINE)) v.push(`${name}: G1 check line missing`);
  }

  // --- 8. GitHub Actions leftovers
  if (text.includes("${{")) v.push("GitHub Actions expression `${{` found");
  if (/\bpull_request\b/.test(text)) v.push("GitHub keyword `pull_request` found");
  for (const key of ["on", "jobs"])
    if (key in config) v.push(`top-level \`${key}\` (GitHub) found`);
  for (const [name, job] of jobs) if ("runs-on" in job) v.push(`${name}: runs-on (GitHub) found`);

  // --- 9. rules / schedule
  for (const [name, job] of jobs) {
    if (!Array.isArray(job.rules) || job.rules.length === 0) {
      v.push(`${name}: must declare rules (no only/except, no implicit pipelines)`);
      continue;
    }
    if ("only" in job || "except" in job) v.push(`${name}: only/except not allowed`);
    const rulesText = JSON.stringify(job.rules);
    const isAudit = name === "audit:weekly" || name.startsWith("audit:weekly:");
    if (isAudit) {
      for (const r of job.rules)
        if (
          !isObj(r) ||
          !/^\$CI_PIPELINE_SOURCE == "schedule" && \$SCHEDULE_KIND == "weekly-audit"$/.test(
            String(r.if ?? ""),
          )
        )
          v.push(`${name}: must run only in the weekly-audit schedule`);
    } else if (rulesText.includes('"schedule"') || rulesText.includes('\\"schedule\\"'))
      v.push(`${name}: only audit:weekly jobs may run in scheduled pipelines`);
  }

  return v;
}

function main(argv: string[]): number {
  const file = resolve(
    argv[0] ?? join(dirname(fileURLToPath(import.meta.url)), "..", "..", ".gitlab-ci.yml"),
  );
  let text: string;
  try {
    text = readFileSync(file, "utf8");
  } catch {
    console.error(`[ci-policy] FAIL: cannot read ${file}`);
    return 1;
  }
  const violations = checkCiPolicy(text);
  if (violations.length > 0) {
    console.error(`[ci-policy] FAIL: ${violations.length} violation(s) in ${file}`);
    for (const x of violations) console.error(`  - ${x}`);
    return 1;
  }
  console.log(`[ci-policy] ok ${file}`);
  return 0;
}

if (isMain(import.meta.url)) process.exit(main(process.argv.slice(2)));
