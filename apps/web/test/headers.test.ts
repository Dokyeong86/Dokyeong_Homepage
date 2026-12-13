import { test } from "node:test";
import assert from "node:assert/strict";
import {
  HEADERS_MAX_LINE_LENGTH,
  HEADERS_MAX_RULES,
  buildCsp,
  renderHeadersFile,
  sha256Source,
  validateHeadersFile,
} from "../scripts/headers.ts";
import { DOC_LINKS, SITE_TITLE } from "../src/site.ts";

test("hashes inline scripts but not external ones", () => {
  const html = `<script src="/_next/a.js"></script><script>self.__next_f.push([1])</script>`;
  const csp = buildCsp([html]);
  assert.ok(csp.includes(sha256Source("self.__next_f.push([1])")));
  assert.equal(csp.match(/sha256-/g)?.length, 1);
  assert.doesNotMatch(csp, /unsafe-inline|unsafe-eval/);
});

test("matches the known SHA-256 CSP source format", () => {
  // printf 'alert(1)' | openssl dgst -sha256 -binary | base64
  assert.equal(sha256Source("alert(1)"), "'sha256-bhHHL3z2vDgxUt0W3dWQOrprscmda2Y5pLsLg4GF+pI='");
});

test("renders a _headers file with the SEC-05 header set", () => {
  const file = renderHeadersFile(["<p>no scripts</p>"]);
  assert.ok(file.startsWith("/*\n"));
  for (const name of [
    "Content-Security-Policy",
    "Strict-Transport-Security",
    "X-Content-Type-Options",
    "Referrer-Policy",
    "Permissions-Policy",
  ]) {
    assert.match(file, new RegExp(`^  ${name}: `, "m"));
  }
  assert.match(file, /frame-ancestors 'none'/);
  assert.match(file, /object-src 'none'/);
});

test("CSP matches the ADR-0007 §3.2 default policy directives (REVIEW-RUN03 m2)", () => {
  const directives = buildCsp(["<p>no scripts</p>"]).split("; ");
  for (const expected of [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self'",
    "img-src 'self'",
    "font-src 'self'",
    "media-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "upgrade-insecure-requests",
  ]) {
    assert.ok(directives.includes(expected), `missing directive: ${expected}`);
  }
  assert.doesNotMatch(directives.join("; "), /data:/);
});

/** One inline script per page; each adds one 54-char hash source to the CSP line. */
function pages(count: number): string[] {
  return Array.from({ length: count }, (_, i) => `<script>self.__next_f.push([${i}])</script>`);
}

/** Line of exactly `length` bytes, indented like a header line. */
function headerLine(length: number): string {
  const prefix = "  X-Test: ";
  return prefix + "a".repeat(length - prefix.length);
}

test("validateHeadersFile accepts a line at exactly the 2,000-char limit", () => {
  assert.deepEqual(validateHeadersFile(`/*\n${headerLine(HEADERS_MAX_LINE_LENGTH)}\n`), []);
});

test("validateHeadersFile rejects a line one char over the limit", () => {
  const errors = validateHeadersFile(`/*\n${headerLine(HEADERS_MAX_LINE_LENGTH + 1)}\n`);
  assert.equal(errors.length, 1);
  assert.match(errors[0] ?? "", /line 2 \(X-Test\) is 2001 chars/);
});

test("validateHeadersFile counts multi-byte characters conservatively (UTF-8 bytes)", () => {
  const line = `  X-Test: ${"é".repeat(1000)}`; // 1,010 chars, 2,010 bytes
  assert.equal(validateHeadersFile(`/*\n${line}\n`).length, 1);
});

test("validateHeadersFile enforces the 100-rule limit (comments and header lines excluded)", () => {
  const rules = (n: number) =>
    Array.from({ length: n }, (_, i) => `# rule ${i}\n/p${i}\n  X-Test: 1`).join("\n");
  assert.deepEqual(validateHeadersFile(rules(HEADERS_MAX_RULES)), []);
  assert.deepEqual(validateHeadersFile(rules(HEADERS_MAX_RULES + 1)), [
    `${HEADERS_MAX_RULES + 1} rules; Cloudflare limit is ${HEADERS_MAX_RULES}`,
  ]);
});

test("renderHeadersFile output for the current site size is within limits", () => {
  const file = renderHeadersFile(pages(11));
  assert.deepEqual(validateHeadersFile(file), []);
  assert.ok(file.split("\n").every((l) => l.length <= HEADERS_MAX_LINE_LENGTH));
});

test("renderHeadersFile fails closed when the CSP line would exceed 2,000 chars", () => {
  assert.throws(
    () => renderHeadersFile(pages(40)),
    /exceeds Cloudflare limits[\s\S]*Content-Security-Policy/,
  );
});

test("home page content is a Phase 0 placeholder with doc links", () => {
  assert.equal(SITE_TITLE, "Dokyeong — Phase 0");
  assert.ok(DOC_LINKS.length > 0);
  for (const link of DOC_LINKS) assert.match(link.href, /^https:\/\/github\.com\//);
});
