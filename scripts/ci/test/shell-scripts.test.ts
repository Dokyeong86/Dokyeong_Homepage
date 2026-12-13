/**
 * check-access-protected.sh / verify-production.sh with a fake `curl` on PATH (no network).
 * The fake prints $FAKE_CURL_OUT and exits with $FAKE_CURL_EXIT.
 */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const CI = join(dirname(fileURLToPath(import.meta.url)), "..");
let fakeBin = "";

before(() => {
  fakeBin = mkdtempSync(join(tmpdir(), "fake-curl-"));
  writeFileSync(
    join(fakeBin, "curl"),
    '#!/usr/bin/env bash\nprintf "%b" "${FAKE_CURL_OUT:-}"\nexit "${FAKE_CURL_EXIT:-0}"\n',
  );
  chmodSync(join(fakeBin, "curl"), 0o755);
});
after(() => rmSync(fakeBin, { recursive: true, force: true }));

function run(script: string, arg: string, out: string, exit = 0) {
  const r = spawnSync("bash", [join(CI, script), arg], {
    encoding: "utf8",
    env: {
      ...process.env,
      PATH: `${fakeBin}:${process.env.PATH}`,
      FAKE_CURL_OUT: out,
      FAKE_CURL_EXIT: String(exit),
    },
  });
  return { status: r.status, output: r.stdout + r.stderr };
}

const URL_OK = "https://dokyeong-web-preview.example.workers.dev/";

test("access check passes only for an Access challenge", () => {
  const access = (out: string, exit = 0, url = URL_OK) =>
    run("check-access-protected.sh", url, out, exit).status;
  assert.equal(access("403 "), 0);
  assert.equal(access("401 "), 0);
  assert.equal(access("302 https://team.cloudflareaccess.com/cdn-cgi/access/login?x=1"), 0);
  assert.equal(access("303 https://TEAM.CloudflareAccess.com:443/login"), 0);
});

test("access check fails closed on everything else", () => {
  const access = (out: string, exit = 0, url = URL_OK) =>
    run("check-access-protected.sh", url, out, exit).status;
  assert.equal(access("200 "), 1);
  assert.equal(access("404 "), 1);
  assert.equal(access("500 "), 1);
  assert.equal(access("301 https://team.cloudflareaccess.com/login"), 1);
  assert.equal(access("302 https://evil.example/login"), 1);
  assert.equal(access("302 https://team.cloudflareaccess.com.evil.example/login"), 1);
  assert.equal(access("000 ", 6), 1);
  // Unset CF_WORKERS_SUBDOMAIN → empty label in the host.
  assert.equal(access("403 ", 0, "https://dokyeong-web-preview..workers.dev/"), 1);
  assert.equal(access("403 ", 0, "http://dokyeong-web-preview.example.workers.dev/"), 1);
});

const headers = (lines: string[]) => ["HTTP/2 200", ...lines, "", ""].join("\\r\\n");
const GOOD = [
  "content-security-policy: default-src 'self'",
  "strict-transport-security: max-age=63072000; includeSubDomains",
  "x-content-type-options: nosniff",
];

test("verify-production passes with one CSP, HSTS and no noindex", () => {
  const r = run("verify-production.sh", "https://dokyeong.example", headers(GOOD));
  assert.equal(r.status, 0, r.output);
  assert.doesNotMatch(r.output, /default-src/); // values are not printed
});

test("verify-production fails on two CSP headers, missing HSTS, noindex or bad URL", () => {
  const verify = (lines: string[], url = "https://dokyeong.example") =>
    run("verify-production.sh", url, headers(lines)).status;
  assert.equal(verify([...GOOD, "Content-Security-Policy: default-src 'none'"]), 1);
  assert.equal(verify(GOOD.filter((l) => !l.startsWith("strict"))), 1);
  assert.equal(verify([...GOOD, "X-Robots-Tag: noindex, nofollow"]), 1);
  assert.equal(verify(GOOD, "https://dokyeong-web..workers.dev"), 1);
  assert.equal(run("verify-production.sh", "https://dokyeong.example", "", 7).status, 1);
});
