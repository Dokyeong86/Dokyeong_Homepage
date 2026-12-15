import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { AREAS, allAreas, areasFor, globToRegExp, needsDiff } from "../changed-areas.ts";

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), "..", "changed-areas.ts");

test("globToRegExp: ** crosses directories, * does not, {a,b} alternates", () => {
  assert.ok(globToRegExp("apps/**/*").test("apps/web/src/x.ts"));
  assert.ok(globToRegExp("apps/**/*").test("apps/x"));
  assert.ok(!globToRegExp("apps/*/package.json").test("apps/web/sub/package.json"));
  assert.ok(globToRegExp("apps/*/package.json").test("apps/web/package.json"));
  const sast = globToRegExp("**/*.{ts,tsx,js,jsx,mjs,cjs}");
  assert.ok(
    sast.test("a.ts") && sast.test("x/y/z.tsx") && !sast.test("x/y.rs") && !sast.test("x.tsy"),
  );
  assert.ok(globToRegExp(".github/**/*").test(".github/workflows/ci.yml"));
  assert.ok(!globToRegExp("Cargo.lock").test("xCargo.lock"));
});

test("areasFor: docs-only change touches nothing (only changes/secrets-scan/ci-ok run — V2)", () => {
  assert.deepEqual(areasFor(["docs/pm/BACKLOG.md", "README.md", "CLAUDE.md"]), allAreas(false));
});

test("areasFor: representative paths map to the GitLab C-4 areas", () => {
  const f = (p: string) =>
    Object.entries(areasFor([p]))
      .filter(([, v]) => v)
      .map(([k]) => k)
      .sort();
  assert.deepEqual(f("apps/web/src/app/page.tsx"), ["sast", "ts", "web"]);
  assert.deepEqual(f("crates/ontology-core/src/lib.rs"), ["pgdiff", "rust", "wasm"]);
  assert.deepEqual(f("crates/ontology-wasm/src/lib.rs"), ["rust", "wasm"]);
  assert.deepEqual(f("workers/ontology/src/index.ts"), ["sast", "wasm"]);
  assert.deepEqual(f("pnpm-lock.yaml"), ["npm", "ts", "wasm", "web"]);
  assert.deepEqual(f("deny.toml"), ["rust"]);
  assert.deepEqual(f("docs/design/assets/quest/web/keyart-wide-1920.avif"), ["web"]);
  // A workflow change runs every area (the workflows themselves are under test).
  assert.deepEqual(f(".github/workflows/ci.yml"), [...AREAS].sort());
});

test("needsDiff: only PR/push with a real base sha; dispatch and new branches run everything", () => {
  const sha = "a".repeat(40);
  assert.equal(needsDiff("pull_request", sha), true);
  assert.equal(needsDiff("push", sha), true);
  assert.equal(needsDiff("workflow_dispatch", sha), false);
  assert.equal(needsDiff("push", "0".repeat(40)), false);
  assert.equal(needsDiff("push", ""), false);
  assert.equal(needsDiff("push", "abc; rm -rf /"), false);
});

test("CLI: workflow_dispatch → all areas true in $GITHUB_OUTPUT", () => {
  const dir = mkdtempSync(join(tmpdir(), "changes-"));
  try {
    const out = join(dir, "out");
    const r = spawnSync(process.execPath, [SCRIPT], {
      encoding: "utf8",
      env: { ...process.env, EVENT_NAME: "workflow_dispatch", GITHUB_OUTPUT: out },
    });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(readFileSync(out, "utf8"), AREAS.map((a) => `${a}=true`).join("\n") + "\n");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("CLI: push diff against a real commit of this repository", () => {
  const head = spawnSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).stdout.trim();
  const r = spawnSync(process.execPath, [SCRIPT], {
    encoding: "utf8",
    env: { ...process.env, EVENT_NAME: "push", BASE_SHA: head, HEAD_SHA: head, GITHUB_OUTPUT: "" },
  });
  assert.equal(r.status, 0, r.stderr);
  // Same commit on both sides: nothing changed.
  assert.match(r.stdout, /0 file\(s\) changed/);
  for (const a of AREAS) assert.match(r.stdout, new RegExp(`^${a}=false$`, "m"));
});
