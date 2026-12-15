/**
 * check-access-protected.sh / verify-production.sh / check-version-id.sh with a fake `curl` on
 * PATH (no network). The fake prints $FAKE_CURL_OUT and exits with $FAKE_CURL_EXIT. With
 * $FAKE_CURL_COUNTER set it counts calls in that file and prints $FAKE_CURL_OUT_FAIL for the first
 * $FAKE_CURL_FAIL_CALLS calls (retry tests).
 */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const CI = join(dirname(fileURLToPath(import.meta.url)), "..");
let fakeBin = "";

before(() => {
  fakeBin = mkdtempSync(join(tmpdir(), "fake-curl-"));
  writeFileSync(
    join(fakeBin, "curl"),
    [
      "#!/usr/bin/env bash",
      'if [ -n "${FAKE_CURL_COUNTER:-}" ]; then',
      '  n=$(( $(cat "$FAKE_CURL_COUNTER" 2>/dev/null || echo 0) + 1 )); echo "$n" > "$FAKE_CURL_COUNTER"',
      '  if [ "$n" -le "${FAKE_CURL_FAIL_CALLS:-0}" ]; then printf "%b" "${FAKE_CURL_OUT_FAIL:-}"; exit 0; fi',
      "fi",
      'printf "%b" "${FAKE_CURL_OUT:-}"',
      'exit "${FAKE_CURL_EXIT:-0}"',
      "",
    ].join("\n"),
  );
  chmodSync(join(fakeBin, "curl"), 0o755);
});
after(() => rmSync(fakeBin, { recursive: true, force: true }));

function run(
  script: string,
  arg: string | string[],
  out: string,
  exit = 0,
  env: Record<string, string> = {},
) {
  const r = spawnSync("bash", [join(CI, script), ...[arg].flat()], {
    encoding: "utf8",
    env: {
      ...process.env,
      PATH: `${fakeBin}:${process.env.PATH}`,
      FAKE_CURL_OUT: out,
      FAKE_CURL_EXIT: String(exit),
      // No real waiting between verify rounds in tests (default 10 20 40 is asserted below).
      VERIFY_RETRY_DELAYS: "0 0 0",
      ...env,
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

// --- REVIEW-HP-020 m1: a 403 from a Cloudflare challenge / WAF block is not Access.

/** curl -D - output (headers) followed by the write-out line, as the script requests it. */
const withHeaders = (status: number, lines: string[], writeOut: string) =>
  [`HTTP/2 ${status}`, ...lines, "", ""].join("\\r\\n") + `\\n${writeOut}`;

test("m1: 403 with cf-mitigated fails, 403 without it passes", () => {
  const access = (out: string) => run("check-access-protected.sh", URL_OK, out);
  const challenge = access(withHeaders(403, ["cf-mitigated: challenge"], "403 "));
  assert.equal(challenge.status, 1, challenge.output);
  assert.match(challenge.output, /cf-mitigated: challenge/);
  assert.equal(access(withHeaders(403, ["CF-Mitigated: block"], "403 ")).status, 1);
  assert.equal(access(withHeaders(403, ["cf-mitigated:"], "403 ")).status, 1);
  const plain = access(withHeaders(403, ["content-type: text/html", "cf-ray: 1-ICN"], "403 "));
  assert.equal(plain.status, 0, plain.output);
  assert.equal(access(withHeaders(401, [], "401 ")).status, 0);
  const redirect = withHeaders(
    302,
    ["location: https://team.cloudflareaccess.com/cdn-cgi/access/login"],
    "302 https://team.cloudflareaccess.com/cdn-cgi/access/login",
  );
  assert.equal(access(redirect).status, 0);
});

test("m1: the cf-mitigated value is sanitised before printing", () => {
  const r = run(
    "check-access-protected.sh",
    URL_OK,
    withHeaders(403, ["cf-mitigated: challenge; $(id) <b>"], "403 "),
  );
  assert.equal(r.status, 1);
  assert.doesNotMatch(r.output, /\$\(id\)|<b>|;/);
});

// --- REVIEW-HP-020 m4: post-upload failures print the Owner action.

test("m4: post-upload failure prints the Owner action, success and pre-upload do not", () => {
  const post = run("check-access-protected.sh", [URL_OK, "post-upload"], "200 ");
  assert.equal(post.status, 1);
  assert.match(post.output, /OWNER ACTION REQUIRED/);
  assert.match(post.output, /CLOUDFLARE-SETUP\.md §preview/);
  assert.match(post.output, /Preview URLs/);
  const pre = run("check-access-protected.sh", URL_OK, "200 ");
  assert.equal(pre.status, 1);
  assert.doesNotMatch(pre.output, /OWNER ACTION/);
  const ok = run("check-access-protected.sh", [URL_OK, "post-upload"], "403 ");
  assert.equal(ok.status, 0);
  assert.doesNotMatch(ok.output, /OWNER ACTION/);
  const badUrl = run("check-access-protected.sh", ["https://x..workers.dev/", "post-upload"], "");
  assert.equal(badUrl.status, 1);
  assert.match(badUrl.output, /OWNER ACTION REQUIRED/);
  assert.equal(run("check-access-protected.sh", [URL_OK, "after"], "403 ").status, 1);
});

// --- REVIEW-HP-020 m2: ROLLBACK_VERSION_ID must be empty or a UUID.

test("m2: check-version-id accepts empty or a UUID only", () => {
  const id = (...args: string[]) => run("check-version-id.sh", args, "");
  assert.equal(id().status, 0);
  assert.equal(id("").status, 0);
  assert.equal(id("0f8e6a3c-1b2d-4c5e-8f90-a1b2c3d4e5f6").status, 0);
  assert.equal(id("0F8E6A3C-1B2D-4C5E-8F90-A1B2C3D4E5F6").status, 0);
  for (const bad of [
    "--env=production",
    "-e",
    "0f8e6a3c-1b2d-4c5e-8f90-a1b2c3d4e5f6 --env=x",
    "0f8e6a3c1b2d4c5e8f90a1b2c3d4e5f6",
    "0f8e6a3c-1b2d-4c5e-8f90-a1b2c3d4e5f",
    "------------------------------------",
    "0f8e6a3c-1b2d-4c5e-8f90-a1b2c3d4e5f6\n--yes",
    "g0000000-0000-0000-0000-000000000000",
  ]) {
    const r = id(bad);
    assert.equal(r.status, 1, `accepted: ${bad}`);
    assert.doesNotMatch(r.output, /--env|--yes/); // the rejected value is not echoed
  }
  assert.equal(id("0f8e6a3c-1b2d-4c5e-8f90-a1b2c3d4e5f6", "--yes").status, 1);
});

// --- REVIEW-HP-020 m3: verify-production retries 3 times (10, 20, 40 s).

test("m3: verify-production passes when a later round succeeds", () => {
  const counter = join(fakeBin, `count-${process.pid}-a`);
  const r = run("verify-production.sh", "https://dokyeong.example", headers(GOOD), 0, {
    FAKE_CURL_COUNTER: counter,
    FAKE_CURL_FAIL_CALLS: "4", // rounds 1 and 2 (2 requests each) see a stale deployment
    FAKE_CURL_OUT_FAIL: headers([...GOOD, "X-Robots-Tag: noindex"]),
  });
  assert.equal(r.status, 0, r.output);
  assert.match(r.output, /round 1 failed — retrying/);
  assert.match(r.output, /round 2 failed — retrying/);
  assert.match(r.output, /ok after round 3\/4/);
});

test("m3: verify-production fails after 4 rounds and reports each round", () => {
  const counter = join(fakeBin, `count-${process.pid}-b`);
  const r = run("verify-production.sh", "https://dokyeong.example", headers(GOOD), 0, {
    FAKE_CURL_COUNTER: counter,
    FAKE_CURL_FAIL_CALLS: "99",
    FAKE_CURL_OUT_FAIL: headers(GOOD.filter((l) => !l.startsWith("strict"))),
  });
  assert.equal(r.status, 1);
  assert.equal((r.output.match(/Strict-Transport-Security missing/g) ?? []).length, 8);
  assert.match(r.output, /FAIL after 4 round\(s\)/);
  assert.equal(readFileSync(counter, "utf8").trim(), "8");
});

test("m3: invalid URL or delays fail without retrying; default delays are 10 20 40", () => {
  const bad = run("verify-production.sh", "https://dokyeong-web..workers.dev", headers(GOOD));
  assert.equal(bad.status, 1);
  assert.doesNotMatch(bad.output, /round/);
  const delays = run("verify-production.sh", "https://dokyeong.example", headers(GOOD), 0, {
    VERIFY_RETRY_DELAYS: "10; rm -rf /",
  });
  assert.equal(delays.status, 1);
  assert.match(delays.output, /invalid VERIFY_RETRY_DELAYS/);
  const text = readFileSync(join(CI, "verify-production.sh"), "utf8");
  assert.match(text, /\$\{VERIFY_RETRY_DELAYS:-10 20 40\}/);
});
