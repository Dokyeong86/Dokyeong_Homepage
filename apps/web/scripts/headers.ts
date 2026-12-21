import { createHash } from "node:crypto";

/**
 * Hash-based CSP for the static export (BASELINE SEC-05, ADR-0007 §3.2 option 1).
 *
 * A static export cannot carry a per-request nonce, so every inline <script>/<style> body found in
 * the exported HTML is allow-listed by its SHA-256 hash instead.
 *
 * `_headers` layout (ADR-0007 §3.2 R1–R5, REVIEW-HP-103a M1/n1):
 * - `/*` (first rule): static security headers + **the 404 page's CSP** (default deny, R2). Any
 *   response that matches no route rule — unknown URLs served 404.html, case variants, non-HTML
 *   documents such as `/icon.svg` — still gets a header CSP.
 * - `/_next/static/*`: content-hashed build assets, cached for a year (immutable).
 * - One rule per HTML route (R1), after `/*` (R3): `! Content-Security-Policy` removes the value
 *   `/*` attached, then the route sets its own policy with only its own hashes. Cloudflare joins a
 *   header set by two matching rules with a comma (two policies, both enforced), so every path must
 *   end with exactly one CSP — checked at render time (fail-closed) and in unit tests.
 * The same policy is also injected as `<meta http-equiv>` into every page (R4, defense in depth —
 * header + meta, never meta alone; `frame-ancestors` only works as a header and stays there).
 */

const INLINE_SCRIPT = /<script\b(?![^>]*\bsrc\s*=)[^>]*>([\s\S]*?)<\/script>/gi;
const INLINE_STYLE = /<style\b[^>]*>([\s\S]*?)<\/style>/gi;

export function sha256Source(content: string): string {
  return `'sha256-${createHash("sha256").update(content, "utf8").digest("base64")}'`;
}

function collectHashes(htmlDocuments: readonly string[], pattern: RegExp): string[] {
  const hashes = new Set<string>();
  for (const html of htmlDocuments) {
    for (const match of html.matchAll(pattern)) {
      const body = match[1] ?? "";
      if (body.length > 0) hashes.add(sha256Source(body));
    }
  }
  return [...hashes].sort();
}

function directives(htmlDocuments: readonly string[]): string[] {
  const scriptHashes = collectHashes(htmlDocuments, INLINE_SCRIPT);
  const styleHashes = collectHashes(htmlDocuments, INLINE_STYLE);
  return [
    "default-src 'self'",
    ["script-src 'self'", ...scriptHashes].join(" "),
    ["style-src 'self'", ...styleHashes].join(" "),
    "img-src 'self'",
    "font-src 'self'",
    "media-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "upgrade-insecure-requests",
  ];
}

export function buildCsp(htmlDocuments: readonly string[]): string {
  return directives(htmlDocuments).join("; ");
}

/**
 * The `<meta>` variant: drops directives that are ignored (and reported as console errors) when
 * delivered via meta (`frame-ancestors`), and `upgrade-insecure-requests`, which stays header-only.
 */
export function buildMetaCsp(html: string): string {
  return directives([html])
    .filter((d) => !d.startsWith("frame-ancestors") && d !== "upgrade-insecure-requests")
    .join("; ");
}

const META_MARKER = 'http-equiv="Content-Security-Policy"';

/** Inserts the meta CSP as the first element of <head> (before any script). Idempotent. */
export function injectMetaCsp(html: string): string {
  if (html.includes(META_MARKER)) return html;
  const meta = `<meta ${META_MARKER} content="${buildMetaCsp(html).replace(/"/g, "&quot;")}"/>`;
  const head = /<head\b[^>]*>/i.exec(html);
  if (!head) throw new Error("HTML document without <head>");
  const at = head.index + head[0].length;
  // Keep <meta charset> first if it is the first child (must be within the first 1024 bytes).
  const charset = /^\s*<meta\s+charset=[^>]*>/i.exec(html.slice(at));
  const insertAt = charset ? at + charset[0].length : at;
  return html.slice(0, insertAt) + meta + html.slice(insertAt);
}

export const STATIC_SECURITY_HEADERS: Readonly<Record<string, string>> = Object.freeze({
  "Strict-Transport-Security": "max-age=63072000; includeSubDomains",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy":
    "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()",
  "Cross-Origin-Opener-Policy": "same-origin",
});

/**
 * Cloudflare `_headers` limits (REVIEW-RUN03 M2, ADR-0007 §3.2).
 * Source: developers.cloudflare.com/workers/static-assets/headers (retrieved 2026-12-13):
 * at most 100 rules, and each line at most 2,000 characters including the header name and
 * whitespace. What Cloudflare does with an over-long line (reject the deploy vs. silently drop the
 * line) is unconfirmed; dropping the CSP line would serve pages without CSP (fail-open), so the
 * generator fails the build instead (fail-closed). Length is measured in UTF-8 bytes, which is
 * never smaller than the character count, so the check stays conservative.
 */
export const HEADERS_MAX_LINE_LENGTH = 2000;
export const HEADERS_MAX_RULES = 100;

/**
 * Returns every limit violation in a `_headers` file (empty array = within limits).
 * A rule is a non-indented, non-comment line (a URL pattern); header lines are indented.
 */
export function validateHeadersFile(content: string): string[] {
  const errors: string[] = [];
  let rules = 0;
  content.split("\n").forEach((line, index) => {
    const length = Buffer.byteLength(line, "utf8");
    if (length > HEADERS_MAX_LINE_LENGTH) {
      const name = line.trim().split(":", 1)[0] ?? "";
      errors.push(
        `line ${index + 1} (${name}) is ${length} chars; Cloudflare limit is ${HEADERS_MAX_LINE_LENGTH}`,
      );
    }
    if (line.length > 0 && !/^\s/.test(line) && !line.startsWith("#")) rules += 1;
  });
  if (rules > HEADERS_MAX_RULES) {
    errors.push(`${rules} rules; Cloudflare limit is ${HEADERS_MAX_RULES}`);
  }
  return errors;
}

export interface HtmlPage {
  /** out/-relative file, e.g. "quests/abc.html". */
  file: string;
  html: string;
}

/**
 * URL path a file is served at (Workers static assets, html_handling auto-trailing-slash,
 * Next `trailingSlash: false`): index.html → "/", a/b.html → "/a/b", a/index.html → "/a/".
 */
export function routeForFile(file: string): string {
  const posix = file.replace(/\\/g, "/");
  if (posix === "index.html") return "/";
  if (posix.endsWith("/index.html")) return `/${posix.slice(0, -"index.html".length)}`;
  return `/${posix.replace(/\.html$/, "")}`;
}

/** Page whose policy `/*` carries (Next static export: not-found.tsx → 404.html). */
export const NOT_FOUND_FILE = "404.html";
/** Next's copy of the 404 page (identical to 404.html); removed in postbuild, never a route rule. */
const SKIPPED_ROUTE_FILES = new Set([NOT_FOUND_FILE, "_not-found.html"]);
/** n1: Next emits content-hashed file names under /_next/static/, so they never change. */
export const IMMUTABLE_CACHE_CONTROL = "public, max-age=31536000, immutable";
/** public/fonts: content-hashed woff2 subsets (+ their OFL license files, changed only with them). */
export const FONT_PATH_RULE = "/fonts/*";
/** ADR-0007 §3.4 G3: preview builds are never indexed, even if deployed by mistake. */
export const PREVIEW_ROBOTS_TAG = "noindex, nofollow";

export interface RenderHeadersOptions {
  /** Preview build (DK_CONTENT_MODE=preview): adds X-Robots-Tag noindex to `/*` (G3). */
  preview?: boolean;
}

const CSP = "Content-Security-Policy";

/** Paths that match no route rule — must resolve to exactly the `/*` (404) policy. */
const UNMATCHED_PROBES = ["/does-not-exist", "/icon.svg", "/_next/static/chunks/x.js"];

/**
 * Renders a Cloudflare `_headers` file (layout: see the top of this file). Throws when the result
 * would exceed Cloudflare's limits or when any path would not end with exactly one CSP
 * (fail-closed: never emit a file that may serve a page without, or with two, policies).
 */
export function renderHeadersFile(
  pages: readonly HtmlPage[],
  options: RenderHeadersOptions = {},
): string {
  const notFound = pages.find((p) => p.file === NOT_FOUND_FILE);
  if (!notFound) {
    throw new Error(
      `${NOT_FOUND_FILE} missing: the default-deny /* rule carries its CSP (ADR-0007 §3.2 R2)`,
    );
  }
  const defaultCsp = buildCsp([notFound.html]);
  const lines = [
    "/*",
    ...Object.entries(STATIC_SECURITY_HEADERS).map(([k, v]) => `  ${k}: ${v}`),
    `  ${CSP}: ${defaultCsp}`,
    ...(options.preview ? [`  X-Robots-Tag: ${PREVIEW_ROBOTS_TAG}`] : []),
    "/_next/static/*",
    `  Cache-Control: ${IMMUTABLE_CACHE_CONTROL}`,
    // HP-035: site font subsets carry a content hash in their name (scripts/fonts/subset.py).
    FONT_PATH_RULE,
    `  Cache-Control: ${IMMUTABLE_CACHE_CONTROL}`,
  ];
  const routes = new Map<string, string>();
  for (const page of [...pages].sort((a, b) => a.file.localeCompare(b.file))) {
    if (SKIPPED_ROUTE_FILES.has(page.file)) continue;
    const route = routeForFile(page.file);
    if (routes.has(route)) throw new Error(`two HTML files map to route ${route}`);
    if (route.includes("*")) throw new Error(`route ${route} would be read as a splat pattern`);
    routes.set(route, buildCsp([page.html]));
  }
  for (const [route, csp] of routes) lines.push(route, `  ! ${CSP}`, `  ${CSP}: ${csp}`);
  const file = `${lines.join("\n")}\n`;
  const errors = validateHeadersFile(file);
  const rules = parseHeadersFile(file);
  const expected = new Map<string, string>([
    ...UNMATCHED_PROBES.map((path): [string, string] => [path, defaultCsp]),
    ...routes,
  ]);
  for (const [path, csp] of expected) {
    const actual = headersForPath(rules, path)[CSP];
    if (actual !== csp) errors.push(`${path} does not end with exactly its own single CSP`);
  }
  if (errors.length > 0) {
    throw new Error(
      `_headers rejected (refusing to emit a file that may serve a page without its CSP):\n- ${errors.join("\n- ")}`,
    );
  }
  return file;
}

export interface HeaderRule {
  pattern: string;
  headers: [string, string][];
  detach: string[];
}

export function parseHeadersFile(content: string): HeaderRule[] {
  const rules: HeaderRule[] = [];
  for (const line of content.split("\n")) {
    if (line.trim() === "" || line.startsWith("#")) continue;
    if (!/^\s/.test(line)) {
      rules.push({ pattern: line.trim(), headers: [], detach: [] });
      continue;
    }
    const rule = rules.at(-1);
    if (!rule) continue;
    const text = line.trim();
    if (text.startsWith("!")) {
      rule.detach.push(text.slice(1).trim());
      continue;
    }
    const idx = text.indexOf(":");
    if (idx > 0) rule.headers.push([text.slice(0, idx).trim(), text.slice(idx + 1).trim()]);
  }
  return rules;
}

function matches(pattern: string, path: string): boolean {
  if (pattern.endsWith("/*"))
    return path.startsWith(pattern.slice(0, -1)) || path === pattern.slice(0, -2);
  if (pattern === "/*") return true;
  return pattern === path;
}

/**
 * Headers for a request path, applying rules in file order like Cloudflare: detach (`! Name`)
 * removes earlier values, a header set by several rules is joined with ", ".
 */
export function headersForPath(rules: readonly HeaderRule[], path: string): Record<string, string> {
  const out = new Map<string, { name: string; value: string }>();
  for (const rule of rules) {
    if (!matches(rule.pattern, path)) continue;
    for (const name of rule.detach) out.delete(name.toLowerCase());
    for (const [name, value] of rule.headers) {
      const key = name.toLowerCase();
      const prior = out.get(key);
      out.set(key, { name, value: prior ? `${prior.value}, ${value}` : value });
    }
  }
  return Object.fromEntries([...out.values()].map(({ name, value }) => [name, value]));
}
