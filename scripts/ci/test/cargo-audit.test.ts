/**
 * scripts/ci/cargo-audit.sh with a fake `cargo` on PATH (no network): the --ignore list comes from
 * deny.toml's [advisories] section only, comments excluded; missing files fail.
 */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), "..", "cargo-audit.sh");
let dir = "";

before(() => {
  dir = mkdtempSync(join(tmpdir(), "cargo-audit-"));
  writeFileSync(
    join(dir, "cargo"),
    ["#!/usr/bin/env bash", 'echo "FAKE-CARGO $*"', 'exit "${FAKE_CARGO_EXIT:-0}"', ""].join("\n"),
  );
  chmodSync(join(dir, "cargo"), 0o755);
  writeFileSync(join(dir, "Cargo.lock"), "version = 4\n");
});
after(() => rmSync(dir, { recursive: true, force: true }));

function run(denyToml: string | null, env: Record<string, string> = {}, cwd = dir) {
  const deny = join(dir, "deny.toml");
  if (denyToml !== null) writeFileSync(deny, denyToml);
  else rmSync(deny, { force: true });
  const r = spawnSync("bash", [SCRIPT, deny], {
    cwd,
    encoding: "utf8",
    env: { ...process.env, PATH: `${dir}:${process.env.PATH}`, ...env },
  });
  return { status: r.status, out: r.stdout + r.stderr };
}

test("no ignores: plain `cargo audit`", () => {
  const r = run("[advisories]\nversion = 2\nignore = []\n\n[licenses]\n");
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /ignores from .*deny\.toml: none/);
  assert.match(r.out, /FAKE-CARGO audit\n/);
});

test("ignores from [advisories] (string and table forms), comments and other sections excluded", () => {
  const r = run(
    [
      "[advisories]",
      "ignore = [",
      '  "RUSTSEC-2024-0001",',
      '  { id = "RUSTSEC-2025-0042", reason = "not reachable; expires 2027-01-01" },',
      '  # "RUSTSEC-2020-9999" commented out',
      "]",
      "",
      "[bans]",
      "# RUSTSEC-2021-0003 mentioned elsewhere",
      'deny = [{ name = "x", reason = "RUSTSEC-2022-0004" }]',
      "",
    ].join("\n"),
  );
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /FAKE-CARGO audit --ignore RUSTSEC-2024-0001 --ignore RUSTSEC-2025-0042\n/);
  assert.doesNotMatch(r.out, /2020-9999|2021-0003|2022-0004/);
});

test("cargo audit failure (vulnerability) propagates", () => {
  const r = run("[advisories]\nignore = []\n", { FAKE_CARGO_EXIT: "1" });
  assert.equal(r.status, 1, r.out);
});

test("missing deny.toml or Cargo.lock fails before running cargo audit", () => {
  const r = run(null);
  assert.equal(r.status, 1);
  assert.match(r.out, /deny\.toml not found/);
  const empty = mkdtempSync(join(tmpdir(), "cargo-audit-nolock-"));
  try {
    const r2 = run("[advisories]\nignore = []\n", {}, empty);
    assert.equal(r2.status, 1);
    assert.match(r2.out, /Cargo\.lock not found/);
    assert.doesNotMatch(r2.out, /FAKE-CARGO audit/);
  } finally {
    rmSync(empty, { recursive: true, force: true });
  }
});
