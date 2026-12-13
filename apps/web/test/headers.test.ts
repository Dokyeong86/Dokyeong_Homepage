import { test } from "node:test";
import assert from "node:assert/strict";
import {
  HEADERS_MAX_LINE_LENGTH,
  HEADERS_MAX_RULES,
  type HtmlPage,
  buildCsp,
  buildMetaCsp,
  headersForPath,
  injectMetaCsp,
  parseHeadersFile,
  renderHeadersFile,
  routeForFile,
  sha256Source,
  validateHeadersFile,
} from "../scripts/headers.ts";

const page = (file: string, html: string): HtmlPage => ({ file, html });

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
  const file = renderHeadersFile([page("index.html", "<p>no scripts</p>")]);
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

/** One page per index; page i carries `scripts` inline scripts (54-char hash source each). */
function pages(count: number, scripts = 1): HtmlPage[] {
  return Array.from({ length: count }, (_, i) =>
    page(
      `p${i}.html`,
      Array.from(
        { length: scripts },
        (_, j) => `<script>self.__next_f.push([${i},${j}])</script>`,
      ).join(""),
    ),
  );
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
  // HP-103a: ~20 HTML routes in a preview build, ~8 inline scripts each.
  const file = renderHeadersFile(pages(20, 8));
  assert.deepEqual(validateHeadersFile(file), []);
  assert.ok(file.split("\n").every((l) => l.length <= HEADERS_MAX_LINE_LENGTH));
});

test("renderHeadersFile emits one CSP rule per route and none on /*", () => {
  const file = renderHeadersFile([
    page("index.html", "<script>a()</script>"),
    page("quests/x.html", "<script>b()</script>"),
  ]);
  const rules = parseHeadersFile(file);
  assert.deepEqual(
    rules.map((r) => r.pattern),
    ["/*", "/", "/quests/x"],
  );
  assert.ok(!rules[0]?.headers.some(([name]) => name === "Content-Security-Policy"));
  const home = headersForPath(rules, "/")["Content-Security-Policy"] ?? "";
  const quest = headersForPath(rules, "/quests/x")["Content-Security-Policy"] ?? "";
  assert.ok(home.includes(sha256Source("a()")) && !home.includes(sha256Source("b()")));
  assert.ok(quest.includes(sha256Source("b()")) && !quest.includes(sha256Source("a()")));
  // Exactly one policy per route (Cloudflare would comma-join a second one).
  assert.equal(home.split("default-src").length, 2);
  assert.equal(headersForPath(rules, "/quests/x")["X-Content-Type-Options"], "nosniff");
});

test("renderHeadersFile fails closed when one route's CSP line would exceed 2,000 chars", () => {
  assert.throws(
    () => renderHeadersFile(pages(1, 40)),
    /exceeds Cloudflare limits[\s\S]*Content-Security-Policy/,
  );
});

test("renderHeadersFile fails closed above 100 rules", () => {
  assert.throws(() => renderHeadersFile(pages(HEADERS_MAX_RULES)), /101 rules/);
});

test("routeForFile maps export files to served paths", () => {
  assert.equal(routeForFile("index.html"), "/");
  assert.equal(routeForFile("cv.html"), "/cv");
  assert.equal(routeForFile("quests/side-a.html"), "/quests/side-a");
  assert.equal(routeForFile("docs/index.html"), "/docs/");
});

test("meta CSP drops header-only directives and is injected before any script", () => {
  const html = `<!DOCTYPE html><html><head><meta charSet="utf-8"/><script src="/a.js"></script></head><body><script>x()</script></body></html>`;
  const meta = buildMetaCsp(html);
  assert.ok(meta.includes(sha256Source("x()")));
  assert.doesNotMatch(meta, /frame-ancestors|upgrade-insecure-requests/);
  const out = injectMetaCsp(html);
  assert.ok(out.indexOf('http-equiv="Content-Security-Policy"') < out.indexOf("<script"));
  assert.ok(out.indexOf('<meta charSet="utf-8"/>') < out.indexOf("http-equiv"));
  assert.equal(injectMetaCsp(out), out, "idempotent");
});

test("headersForPath joins duplicates and honours detach like Cloudflare", () => {
  const rules = parseHeadersFile("/*\n  X-A: 1\n/p\n  X-A: 2\n/q\n  ! X-A\n  X-A: 3\n");
  assert.equal(headersForPath(rules, "/p")["X-A"], "1, 2");
  assert.equal(headersForPath(rules, "/q")["X-A"], "3");
  assert.equal(headersForPath(rules, "/other")["X-A"], "1");
});
