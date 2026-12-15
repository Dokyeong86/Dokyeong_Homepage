import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { isCi, missingSource } from "../scripts/source.ts";

const PKG = join(dirname(fileURLToPath(import.meta.url)), "..");

test("isCi: CI=true (GitHub Actions) is CI; unset, empty, 0 and false are not", () => {
  assert.equal(isCi({ CI: "true" }), true);
  assert.equal(isCi({ CI: "1" }), true);
  assert.equal(isCi({}), false);
  assert.equal(isCi({ CI: "" }), false);
  assert.equal(isCi({ CI: "0" }), false);
  assert.equal(isCi({ CI: "False" }), false);
});

test("missing tokens.json: CI fails (exit 1, error), local warns (exit 0)", () => {
  const ci = missingSource({ CI: "true" });
  assert.equal(ci.exitCode, 1);
  assert.equal(ci.level, "error");
  assert.match(ci.message, /FAIL: src\/tokens\.json not found/);
  const local = missingSource({});
  assert.equal(local.exitCode, 0);
  assert.equal(local.level, "warn");
});

test("build.ts without src/tokens.json: exit 1 under CI=true, exit 0 locally", () => {
  // Copy the scripts into a temp package that has no src/tokens.json.
  const dir = mkdtempSync(join(tmpdir(), "dk-tokens-"));
  try {
    cpSync(join(PKG, "scripts"), join(dir, "scripts"), { recursive: true });
    const run = (ci: string | undefined) => {
      const env = { ...process.env };
      delete env.CI;
      if (ci !== undefined) env.CI = ci;
      return spawnSync(process.execPath, [join(dir, "scripts", "build.ts")], {
        env,
        encoding: "utf8",
      });
    };
    const inCi = run("true");
    assert.equal(inCi.status, 1, inCi.stderr);
    assert.match(inCi.stderr, /FAIL: src\/tokens\.json not found/);
    const local = run(undefined);
    assert.equal(local.status, 0, local.stderr);
    assert.match(local.stderr, /WARN: src\/tokens\.json not found/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
