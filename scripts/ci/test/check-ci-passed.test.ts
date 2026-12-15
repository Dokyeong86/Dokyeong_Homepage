/** scripts/ci/check-ci-passed.sh with a fake `gh` on PATH (no network). */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), "..", "check-ci-passed.sh");
let dir = "";
const SHA = "0123456789abcdef0123456789abcdef01234567";

before(() => {
  dir = mkdtempSync(join(tmpdir(), "fake-gh-"));
  writeFileSync(
    join(dir, "gh"),
    [
      "#!/usr/bin/env bash",
      'echo "$*" > "$FAKE_GH_ARGS"',
      'printf "%s" "${FAKE_GH_OUT:-}"',
      'exit "${FAKE_GH_EXIT:-0}"',
      "",
    ].join("\n"),
  );
  chmodSync(join(dir, "gh"), 0o755);
});
after(() => rmSync(dir, { recursive: true, force: true }));

function run(sha: string, out: string, exit = 0) {
  const r = spawnSync("bash", [SCRIPT, sha], {
    encoding: "utf8",
    env: {
      ...process.env,
      PATH: `${dir}:${process.env.PATH}`,
      GITHUB_REPOSITORY: "owner/repo",
      FAKE_GH_OUT: out,
      FAKE_GH_EXIT: String(exit),
      FAKE_GH_ARGS: join(dir, "args"),
    },
  });
  return { status: r.status, output: r.stdout + r.stderr };
}

test("a successful ci.yml run on the commit passes; the query names that exact sha", () => {
  const r = run(SHA, "1");
  assert.equal(r.status, 0, r.output);
  const args = spawnSync("cat", [join(dir, "args")], { encoding: "utf8" }).stdout;
  assert.match(
    args,
    new RegExp(`repos/owner/repo/actions/workflows/ci\\.yml/runs\\?head_sha=${SHA}&status=success`),
  );
});

test("no successful run, gh failure or garbage output fails", () => {
  assert.equal(run(SHA, "0").status, 1);
  assert.equal(run(SHA, "", 1).status, 1);
  assert.equal(run(SHA, "null").status, 1);
});

test("a non-sha argument fails before calling gh", () => {
  const r = run("main; echo pwned", "1");
  assert.equal(r.status, 1);
  assert.match(r.output, /invalid commit sha/);
});
