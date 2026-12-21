/**
 * Release guard for out/ (ADR-0007 §3.4 G2, REVIEW-HP-103a M2): decides whether an export may be
 * deployed to production **without** looking at DK_CONTENT_MODE. The build's own postbuild checks
 * take the mode from the same variable that selects the build, so a build made in preview mode by
 * mistake would pass them; these rules look only at the files, so they catch that mistake.
 *
 * Fails when out/ contains:
 * - the PREVIEW band marker `data-preview-band` (any text file),
 * - a content placeholder `{{TBD` (any text file, incl. RSC payloads and JS),
 * - `noindex` on an indexable page (robots meta) — only {@link NOINDEX_ALLOWED} may carry it,
 * - an `X-Robots-Tag` noindex header in `_headers` (preview builds add one to `/*`, G3),
 * - `Disallow: /` (whole site) in robots.txt,
 * - no `_headers`, or a `/*` rule without a CSP (default deny, ADR-0007 §3.2 R2).
 * Pure function over an in-memory file map; the CLI is scripts/check-release-output.ts.
 */
import { parseHeadersFile } from "./headers.ts";

export interface ReleaseIssue {
  file: string;
  message: string;
}

/** Pages that are noindex in production by design: 404 (Next) and /login (AC-095). */
export const NOINDEX_ALLOWED: ReadonlySet<string> = new Set([
  "404.html",
  "_not-found.html",
  "login.html",
]);

/** Files read as text (everything else in out/ is binary: images, fonts). */
export const RELEASE_TEXT_FILE =
  /(^|\/)(_headers|_redirects)$|\.(html|txt|xml|json|js|mjs|css|svg)$/i;

/** `<meta name="robots">` and crawler-specific variants (`googlebot`, `bingbot`, …). */
const isRobotsMeta = (tag: string) => /^(robots|[a-z-]*bot)$/i.test(attrValue(tag, "name"));

/** robots directives ("noindex, nofollow", "googlebot: none", …) that block indexing. */
export function blocksIndexing(directives: string): boolean {
  return directives
    .split(",")
    .map((d) =>
      d
        .replace(/^[^:]*bot\s*:/i, "")
        .trim()
        .toLowerCase(),
    )
    .some((d) => d === "noindex" || d === "none");
}

function attrValue(tag: string, name: string): string {
  const m = new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, "i").exec(tag);
  return m?.[2] ?? m?.[3] ?? m?.[4] ?? "";
}

export function checkReleaseOutput(files: ReadonlyMap<string, string>): ReleaseIssue[] {
  const issues: ReleaseIssue[] = [];
  for (const [file, text] of files) {
    if (text.includes("data-preview-band")) {
      issues.push({ file, message: "PREVIEW 띠(data-preview-band)가 있음 — preview 빌드" });
    }
    if (/\{\{\s*TBD/.test(text)) {
      issues.push({ file, message: "콘텐츠 자리표시 {{TBD …}}가 있음" });
    }
    if (file.endsWith(".html") && !NOINDEX_ALLOWED.has(file)) {
      for (const meta of (text.match(/<meta\b[^>]*>/gi) ?? []).filter(isRobotsMeta)) {
        if (blocksIndexing(attrValue(meta, "content"))) {
          issues.push({ file, message: `색인 대상 페이지에 noindex: ${meta.slice(0, 80)}` });
        }
      }
    }
  }

  const robots = files.get("robots.txt");
  if (robots !== undefined && /^\s*disallow\s*:\s*\/\s*(#.*)?$/im.test(robots)) {
    issues.push({
      file: "robots.txt",
      message: "Disallow: / (사이트 전체 색인 차단) — preview 빌드",
    });
  }

  const headers = files.get("_headers");
  if (headers === undefined) {
    issues.push({ file: "_headers", message: "_headers 없음 — 헤더 CSP 없이 배포됨" });
  } else {
    const rules = parseHeadersFile(headers);
    for (const rule of rules) {
      for (const [name, value] of rule.headers) {
        if (name.toLowerCase() === "x-robots-tag" && blocksIndexing(value)) {
          issues.push({ file: "_headers", message: `${rule.pattern}에 X-Robots-Tag: ${value}` });
        }
      }
    }
    const splat = rules.find((r) => r.pattern === "/*");
    if (!splat?.headers.some(([name]) => name.toLowerCase() === "content-security-policy")) {
      issues.push({ file: "_headers", message: "/* 규칙에 CSP 없음(기본 거부, ADR-0007 §3.2 R2)" });
    }
  }
  return issues;
}
