import { test } from "node:test";
import assert from "node:assert/strict";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  CARGO_AUDIT_INSTALL_LINE,
  G1_LINE,
  REQUIRED_JOBS,
  WEB_DEPS_LINE,
  type Repo,
  checkCiPolicy,
  loadRepo,
  parseYaml,
  triggersOf,
} from "../check-ci-policy.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const REAL = loadRepo(ROOT);

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

/** Real repository, mutated (deep copy). */
function mutated(
  mutate: (r: Repo & { workflows: Record<string, Obj>; actions: Record<string, Obj> }) => void,
): string[] {
  const repo = structuredClone(REAL) as Repo & {
    workflows: Record<string, Obj>;
    actions: Record<string, Obj>;
  };
  mutate(repo);
  return checkCiPolicy(repo);
}
const has = (list: string[], re: RegExp) =>
  assert.ok(
    list.some((x) => re.test(x)),
    `expected a violation matching ${re}, got:\n${list.join("\n")}`,
  );
const job = (r: { workflows: Record<string, Obj> }, file: string, id: string): Obj =>
  r.workflows[file]!.jobs[id];
const step = (
  r: { workflows: Record<string, Obj> },
  file: string,
  id: string,
  pred: (s: Obj) => boolean,
): Obj => (job(r, file, id).steps as Obj[]).find(pred)!;

test("the repository's workflows pass the policy", () => {
  assert.deepEqual(checkCiPolicy(REAL), []);
});

test("every required workflow/job is present with its timeout", () => {
  for (const [file, jobs] of Object.entries(REQUIRED_JOBS))
    for (const [id, t] of Object.entries(jobs))
      assert.equal(job(REAL as never, file, id)["timeout-minutes"], t, `${file} ${id}`);
});

test("A1: missing workflow, missing job, wrong or missing timeout", () => {
  has(
    mutated((r) => delete r.workflows["poc.yml"]),
    /A1: workflow poc\.yml missing/,
  );
  has(
    mutated((r) => delete r.workflows["ci.yml"]!.jobs.sast),
    /A1: ci\.yml job sast missing/,
  );
  has(
    mutated((r) => (job(r, "ci.yml", "rust")["timeout-minutes"] = 60)),
    /A1: ci\.yml rust: timeout-minutes must be 20/,
  );
  has(
    mutated((r) => delete job(r, "weekly-audit.yml", "npm")["timeout-minutes"]),
    /A1: weekly-audit\.yml npm: timeout-minutes missing/,
  );
});

test("A2: environment, workflow_dispatch only, production concurrency", () => {
  has(
    mutated((r) => delete job(r, "deploy-production.yml", "deploy").environment),
    /A2: deploy-production\.yml deploy: must declare an environment/,
  );
  has(
    mutated(
      (r) =>
        (r.workflows["deploy-production.yml"]!.on = {
          workflow_dispatch: null,
          push: { branches: ["main"] },
        }),
    ),
    /A2: deploy-production\.yml: trigger must be workflow_dispatch only/,
  );
  has(
    mutated(
      (r) =>
        (r.workflows["rollback-production.yml"]!.concurrency = {
          group: "production",
          "cancel-in-progress": true,
        }),
    ),
    /A2: rollback-production\.yml: concurrency/,
  );
  has(
    mutated(
      (r) => (job(r, "rollback-production.yml", "rollback").environment = { name: "preview" }),
    ),
    /A2: rollback-production\.yml rollback: environment must be production/,
  );
  has(
    mutated((r) => delete job(r, "ci.yml", "deploy-preview").environment),
    /A2: ci\.yml deploy-preview: must declare an environment/,
  );
});

test("A3/A4: SHA pinning, image digests, allowed owners", () => {
  has(
    mutated(
      (r) =>
        (step(r, "ci.yml", "ts", (s) => String(s.uses).startsWith("actions/checkout")).uses =
          "actions/checkout@v7"),
    ),
    /A3: .*40-hex commit SHA/,
  );
  has(
    mutated((r) => (job(r, "ci.yml", "rust-pgdiff").services.postgres.image = "postgres:17")),
    /A3: ci\.yml rust-pgdiff: image must be pinned/,
  );
  has(
    mutated((r) =>
      job(r, "ci.yml", "ts").steps.push({ uses: `dorny/paths-filter@${"a".repeat(40)}` }),
    ),
    /A4: .*action dorny\/paths-filter not allowed/,
  );
  has(
    mutated((r) => job(r, "ci.yml", "ts").steps.push({ uses: "./scripts/x" })),
    /A4: .*local uses must live under/,
  );
  // Composite actions are checked too.
  has(
    mutated((r) => (r.actions["setup-pnpm"]!.runs.steps[0].uses = "actions/setup-node@v7")),
    /A3: action setup-pnpm/,
  );
});

test("A5: debug switches and CLOUDFLARE_API_TOKEN outside a step env", () => {
  has(
    mutated((r) => (r.texts["ci.yml"] += "\n# ACTIONS_STEP_DEBUG\n")),
    /A5: ci\.yml: ACTIONS_STEP_DEBUG/,
  );
  has(
    mutated((r) => (job(r, "deploy-production.yml", "deploy").env = { CLOUDFLARE_API_TOKEN: "x" })),
    /A5: deploy-production\.yml deploy: CLOUDFLARE_API_TOKEN only in a step env/,
  );
  has(
    mutated((r) => (r.workflows["ci.yml"]!.env.CLOUDFLARE_API_TOKEN = "x")),
    /A5: ci\.yml: CLOUDFLARE_API_TOKEN/,
  );
});

test("A6: secrets only where scoped", () => {
  has(
    mutated((r) =>
      job(r, "ci.yml", "ts").steps.push({
        run: "true",
        env: { T: "${{ secrets.CF_API_TOKEN_PRODUCTION }}" },
      }),
    ),
    /A6: ci\.yml ts: CF_API_TOKEN_PRODUCTION is only allowed/,
  );
  has(
    mutated((r) =>
      job(r, "deploy-production.yml", "deploy").steps.push({
        run: "true",
        env: { T: "${{ secrets.CF_API_TOKEN_PREVIEW }}" },
      }),
    ),
    /A6: .*CF_API_TOKEN_PREVIEW is only allowed/,
  );
  has(
    mutated((r) =>
      job(r, "ci.yml", "ts").steps.push({ run: "true", env: { T: "${{ secrets.NPM_TOKEN }}" } }),
    ),
    /A6: ci\.yml ts: secret NPM_TOKEN is not allowed/,
  );
  has(
    mutated((r) => (job(r, "poc.yml", "measure").env = { T: "${{ secrets.CF_API_TOKEN_POC }}" })),
    /A6: poc\.yml measure: secrets only in a step env/,
  );
});

test("A7: preview content mode only in web-build-preview; the G1 line stays in the deploy", () => {
  has(
    mutated((r) =>
      job(r, "ci.yml", "ts").steps.push({ run: "pnpm --filter @dokyeong/web build:preview" }),
    ),
    /A7: ci\.yml ts: build:preview/,
  );
  has(
    mutated(
      (r) => (job(r, "deploy-production.yml", "deploy").env = { DK_CONTENT_MODE: "preview" }),
    ),
    /A7: deploy-production\.yml deploy: DK_CONTENT_MODE/,
  );
  has(
    mutated(
      (r) =>
        (job(r, "deploy-production.yml", "deploy").steps = job(
          r,
          "deploy-production.yml",
          "deploy",
        ).steps.filter((s: Obj) => s.run !== G1_LINE)),
    ),
    /A7: .*G1 line missing/,
  );
});

test("A8: GitLab leftovers", () => {
  has(
    mutated((r) => (r.gitlabCiExists = true)),
    /A8: \.gitlab-ci\.yml must be removed/,
  );
  has(
    mutated((r) => (r.texts["ci.yml"] += "\n# $CI_PROJECT_DIR\n")),
    /A8: ci\.yml: GitLab \$CI_\* variable/,
  );
  has(
    mutated((r) => (r.workflows["ci.yml"]!.stages = ["check"])),
    /A8: ci\.yml: GitLab keyword "stages"/,
  );
});

test("A9/A15: schedule only in weekly-audit; forbidden triggers", () => {
  has(
    mutated((r) => (r.workflows["ci.yml"]!.on.schedule = [{ cron: "0 0 * * *" }])),
    /A9: ci\.yml: schedule/,
  );
  for (const t of [
    "pull_request_target",
    "workflow_run",
    "issue_comment",
    "issues",
    "repository_dispatch",
  ])
    has(
      mutated((r) => (r.workflows["ci.yml"]!.on[t] = null)),
      new RegExp(`A15: ci\\.yml: forbidden trigger ${t}`),
    );
  assert.deepEqual(triggersOf(parseYaml("on: [push, pull_request]\njobs: {}\n")), [
    "push",
    "pull_request",
  ]);
});

test("A10: no self-hosted or expression runners", () => {
  has(
    mutated((r) => (job(r, "ci.yml", "rust")["runs-on"] = ["self-hosted", "linux"])),
    /A10: ci\.yml rust: runs-on must be exactly/,
  );
  has(
    mutated((r) => (job(r, "ci.yml", "rust")["runs-on"] = "ubuntu-latest")),
    /A10/,
  );
});

test("A11: rollback validates version_id first", () => {
  has(
    mutated((r) => job(r, "rollback-production.yml", "rollback").steps.reverse()),
    /A11/,
  );
  has(
    mutated((r) => (job(r, "rollback-production.yml", "rollback").steps[0].run = "true")),
    /A11/,
  );
});

test("A12/A13: web dependency gate; cargo-audit install", () => {
  has(
    mutated(
      (r) =>
        (job(r, "ci.yml", "ts").steps = job(r, "ci.yml", "ts").steps.filter(
          (s: Obj) => s.run !== WEB_DEPS_LINE,
        )),
    ),
    /A12/,
  );
  const audit = (f: (steps: Obj[], j: Obj) => void) =>
    mutated((r) => f(job(r, "weekly-audit.yml", "rust").steps, job(r, "weekly-audit.yml", "rust")));
  has(
    audit((s) =>
      s.splice(
        s.findIndex((x) => x.run === CARGO_AUDIT_INSTALL_LINE),
        1,
      ),
    ),
    /A13: .*must be installed with/,
  );
  has(
    audit((s) => s.push({ run: "cargo install cargo-audit" })),
    /A13: .*only the pinned --locked/,
  );
  has(
    audit((s) => s.push({ run: "curl -o /tmp/a https://x/cargo-audit-x86_64-v0.23.0.tgz" })),
    /A13: .*only the pinned --locked/,
  );
  has(
    audit((_, j) => (j.env.CARGO_AUDIT_VERSION = "0.23")),
    /A13: .*exact x\.y\.z/,
  );
  has(
    audit((s) =>
      s.forEach(
        (x) =>
          typeof x.run === "string" && (x.run = x.run.replace("check advisories", "check bans")),
      ),
    ),
    /A13: .*cargo deny --locked check advisories/,
  );
});

test("A14: permissions {} at the top, allow-listed per job, security-events only for sast", () => {
  has(
    mutated((r) => (r.workflows["ci.yml"]!.permissions = { contents: "read" })),
    /A14: ci\.yml: top-level permissions must be \{\}/,
  );
  has(
    mutated((r) => delete job(r, "ci.yml", "ts").permissions),
    /A14: ci\.yml ts: job permissions must be an explicit map/,
  );
  has(
    mutated((r) => (job(r, "ci.yml", "ts").permissions = { contents: "write" })),
    /A14: ci\.yml ts: permission contents: write/,
  );
  has(
    mutated(
      (r) =>
        (job(r, "ci.yml", "rust").permissions = { contents: "read", "security-events": "write" }),
    ),
    /A14: ci\.yml rust: permission security-events/,
  );
  has(
    mutated((r) => (job(r, "ci.yml", "ts").permissions = { "id-token": "write" })),
    /A14/,
  );
});

test("A16: checkout without persisted credentials; full history only for secrets-scan", () => {
  has(
    mutated(
      (r) =>
        delete step(r, "ci.yml", "rust", (s) => String(s.uses).startsWith("actions/checkout")).with[
          "persist-credentials"
        ],
    ),
    /A16: ci\.yml rust: .*persist-credentials/,
  );
  has(
    mutated(
      (r) =>
        (step(r, "ci.yml", "rust", (s) => String(s.uses).startsWith("actions/checkout")).with[
          "fetch-depth"
        ] = 0),
    ),
    /A16: ci\.yml rust: fetch-depth/,
  );
});

test("A17: no ${{ }} inside run (workflows and composite actions)", () => {
  has(
    mutated((r) =>
      job(r, "ci.yml", "ts").steps.push({ run: 'echo "${{ github.event.pull_request.title }}"' }),
    ),
    /A17: ci\.yml ts/,
  );
  has(
    mutated((r) =>
      r.actions["setup-pnpm"]!.runs.steps.push({ run: "echo ${{ inputs.filter }}", shell: "bash" }),
    ),
    /A17: action setup-pnpm/,
  );
});

test("A18: ci-ok aggregates every gate, always(), documented as the required check", () => {
  has(
    mutated(
      (r) =>
        (job(r, "ci.yml", "ci-ok").needs = job(r, "ci.yml", "ci-ok").needs.filter(
          (n: string) => n !== "sast",
        )),
    ),
    /A18: ci\.yml ci-ok must need sast/,
  );
  has(
    mutated((r) => (r.workflows["ci.yml"]!.jobs["new-gate"] = { ...job(r, "ci.yml", "ts") })),
    /A18: ci\.yml ci-ok must need new-gate/,
  );
  has(
    mutated((r) => delete job(r, "ci.yml", "ci-ok").if),
    /A18: .*if: always\(\)/,
  );
  has(
    mutated((r) => (r.branchProtectionDoc = "required: everything")),
    /A18: docs\/dev\/BRANCH_PROTECTION\.md/,
  );
});

test("A19: wasm-ontology and workers share their if; workers needs wasm-ontology", () => {
  has(
    mutated((r) => (job(r, "ci.yml", "workers").if = "always()")),
    /A19: .*same if/,
  );
  has(
    mutated((r) => (job(r, "ci.yml", "workers").needs = ["changes"])),
    /A19: ci\.yml workers must need wasm-ontology/,
  );
});
