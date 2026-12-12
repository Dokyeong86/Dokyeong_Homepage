import { test } from "node:test";
import assert from "node:assert/strict";
import { buildCsp, renderHeadersFile, sha256Source } from "../scripts/headers.ts";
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

test("home page content is a Phase 0 placeholder with doc links", () => {
  assert.equal(SITE_TITLE, "Dokyeong — Phase 0");
  assert.ok(DOC_LINKS.length > 0);
  for (const link of DOC_LINKS) assert.match(link.href, /^https:\/\/github\.com\//);
});
