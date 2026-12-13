import { createHash } from "node:crypto";

/**
 * Hash-based CSP for the static export (BASELINE SEC-05).
 *
 * A static export cannot carry a per-request nonce, so every inline <script>/<style> body found in
 * the exported HTML is allow-listed by its SHA-256 hash instead. Final mechanism (hash vs. edge
 * injection) is decided in HP-006 / HP-011; this is the prepared default.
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

export function buildCsp(htmlDocuments: readonly string[]): string {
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
  ].join("; ");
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

/**
 * Renders a Cloudflare `_headers` file applying all headers to every path.
 * Throws when the result would exceed Cloudflare's limits (fail-closed, see above).
 */
export function renderHeadersFile(htmlDocuments: readonly string[]): string {
  const headers: Record<string, string> = {
    "Content-Security-Policy": buildCsp(htmlDocuments),
    ...STATIC_SECURITY_HEADERS,
  };
  const lines = ["/*", ...Object.entries(headers).map(([k, v]) => `  ${k}: ${v}`)];
  const file = `${lines.join("\n")}\n`;
  const errors = validateHeadersFile(file);
  if (errors.length > 0) {
    throw new Error(
      `_headers exceeds Cloudflare limits (refusing to emit a file that may be served without CSP):\n- ${errors.join("\n- ")}`,
    );
  }
  return file;
}
