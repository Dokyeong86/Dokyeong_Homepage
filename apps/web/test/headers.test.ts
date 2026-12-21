import { test } from "node:test";
import assert from "node:assert/strict";
import {
  HEADERS_MAX_LINE_LENGTH,
  HEADERS_MAX_RULES,
  IMMUTABLE_CACHE_CONTROL,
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
/** Every export has a 404 page; its policy is the `/*` default (ADR-0007 §3.2 R2). */
const notFound = page("404.html", "<script>nf()</script>");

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
  const file = renderHeadersFile([notFound, page("index.html", "<p>no scripts</p>")]);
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
  return [notFound, ...routePages(count, scripts)];
}

function routePages(count: number, scripts: number): HtmlPage[] {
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

test("renderHeadersFile: /* first with the 404 policy, then /_next/static/* and /fonts/*, then detach + own CSP per route", () => {
  const file = renderHeadersFile([
    notFound,
    page("index.html", "<script>a()</script>"),
    page("quests/x.html", "<script>b()</script>"),
    page("_not-found.html", "<script>nf()</script>"),
  ]);
  const rules = parseHeadersFile(file);
  assert.deepEqual(
    rules.map((r) => r.pattern),
    ["/*", "/_next/static/*", "/fonts/*", "/", "/quests/x"],
    "404.html is covered by /* and _not-found.html gets no rule (n1)",
  );
  assert.deepEqual(rules[0]?.detach, []);
  assert.deepEqual(
    rules[0]?.headers.filter(([name]) => name === "Content-Security-Policy").map(([, v]) => v),
    [buildCsp([notFound.html])],
  );
  // HP-035: hashed font subsets are cached like /_next/static.
  assert.deepEqual(rules[2]?.headers, [["Cache-Control", "public, max-age=31536000, immutable"]]);
  for (const rule of rules.slice(3)) {
    assert.deepEqual(rule.detach, ["Content-Security-Policy"], `${rule.pattern} detaches first`);
    assert.equal(rule.headers.length, 1);
  }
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
    /_headers rejected[\s\S]*Content-Security-Policy\) is \d+ chars/,
  );
});

test("renderHeadersFile fails closed above 100 rules", () => {
  // /* + /_next/static/* + /fonts/* + 97 routes = 100 rules; one more route = 101.
  assert.doesNotThrow(() => renderHeadersFile(pages(HEADERS_MAX_RULES - 3)));
  assert.throws(() => renderHeadersFile(pages(HEADERS_MAX_RULES - 2)), /101 rules/);
});

test("renderHeadersFile fails closed without a 404 page (no default-deny policy)", () => {
  assert.throws(() => renderHeadersFile(routePages(2, 1)), /404\.html missing/);
});

/**
 * Cloudflare merge semantics as documented in ADR-0007 §3.2 (rules in file order, a header set by
 * several matching rules is comma-joined, `! Name` removes only values attached by earlier rules):
 * every path — route, unknown, case variant, asset, non-HTML document — ends with exactly one CSP.
 */
test("exactly one effective CSP per path; unmatched paths get the 404 policy (M1)", () => {
  const site = [
    notFound,
    page("index.html", "<script>home()</script>"),
    page("party.html", "<script>party()</script>"),
    page("quests.html", "<script>quests()</script>"),
    page("quests/side-a.html", "<script>side()</script>"),
    page("cv/work/side-a.html", "<script>work()</script>"),
  ];
  for (const preview of [false, true]) {
    const rules = parseHeadersFile(renderHeadersFile(site, { preview }));
    const expectations: [string, string][] = [
      ["/", "home()"],
      ["/party", "party()"],
      ["/quests", "quests()"],
      ["/quests/side-a", "side()"],
      ["/cv/work/side-a", "work()"],
      ["/does-not-exist", "nf()"],
      ["/PARTY", "nf()"],
      ["/quests/unknown", "nf()"],
      ["/404", "nf()"],
      ["/icon.svg", "nf()"],
      ["/assets/quest/keyart.avif", "nf()"],
      ["/_next/static/chunks/a.js", "nf()"],
    ];
    for (const [path, script] of expectations) {
      const headers = headersForPath(rules, path);
      const csp = headers["Content-Security-Policy"] ?? "";
      assert.equal(csp.split("default-src").length, 2, `${path}: exactly one policy`);
      assert.ok(csp.includes(sha256Source(script)), `${path}: allows ${script}`);
      assert.equal(csp.match(/sha256-/g)?.length, 1, `${path}: no other page's hashes`);
      assert.equal(headers["X-Content-Type-Options"], "nosniff");
      assert.equal(headers["X-Robots-Tag"], preview ? "noindex, nofollow" : undefined, path);
      assert.equal(
        headers["Cache-Control"],
        path.startsWith("/_next/static/") ? IMMUTABLE_CACHE_CONTROL : undefined,
        path,
      );
    }
  }
});

test("without the detach line a route would carry two comma-joined policies (why R3 exists)", () => {
  const file = renderHeadersFile([notFound, page("index.html", "<script>a()</script>")]);
  const withoutDetach = file.replace(/^ {2}! Content-Security-Policy\n/gm, "");
  const csp = headersForPath(parseHeadersFile(withoutDetach), "/")["Content-Security-Policy"] ?? "";
  assert.equal(csp.split("default-src").length, 3);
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
