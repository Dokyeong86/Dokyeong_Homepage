/**
 * Checks on the static export (out/) — the rules that can only be verified on the rendered HTML
 * (SPEC-001 AC-015, 062, 080, 106, 107, 109, 110, 114, 125, 134, 152, 154; BASELINE SEC-05/40 —
 * REVIEW-HP-103a m3). Pure functions over an in-memory file map so each rule has unit tests
 * (test/output-checks.test.ts).
 */
import { findImageMetadata } from "./image-metadata.ts";

/** Relative path (posix, e.g. "quests/abc.html") → file content (text files only). */
export type OutFiles = ReadonlyMap<string, string>;

export interface OutputExpectations {
  mode: "production" | "preview";
  /** AC-106 */
  anonymizedNames: readonly string[];
  /** AC-062: "/quests/<slug>" etc. that must not exist in production output. */
  draftPaths: readonly string[];
  /** AC-110: public image URLs that come from the manifest. */
  manifestUrls: ReadonlySet<string>;
  /** Origin used in absolute OG/canonical URLs. */
  siteUrl: string;
}

export interface OutputIssue {
  rule: string;
  file: string;
  message: string;
}

/**
 * Removes <script>…</script> and <style>…</style> bodies (RSC payload strings are not markup).
 * Start tags are kept so their attributes (`src`, `type`, …) can still be checked.
 */
export function stripScripts(html: string): string {
  return html
    .replace(/(<script\b[^>]*>)[\s\S]*?<\/script>/gi, "$1</script>")
    .replace(/(<style\b[^>]*>)[\s\S]*?<\/style>/gi, "$1</style>");
}

function decode(value: string): string {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

function attr(tag: string, name: string): string | undefined {
  const m = new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, "i").exec(tag);
  if (!m) return undefined;
  return decode(m[2] ?? m[3] ?? m[4] ?? "");
}

function tags(html: string, name: string): string[] {
  return [...stripScripts(html).matchAll(new RegExp(`<${name}\\b[^>]*>`, "gi"))].map((m) => m[0]);
}

/** Every attribute of a start tag as [lowercased name, decoded value] ("" for boolean ones). */
export function attributes(tag: string): [string, string][] {
  const body = tag.replace(/^<[^\s/>]+/, "").replace(/\/?>$/, "");
  const out: [string, string][] = [];
  const pattern = /([^\s"'=<>/`]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  for (const m of body.matchAll(pattern)) {
    out.push([(m[1] ?? "").toLowerCase(), decode(m[2] ?? m[3] ?? m[4] ?? "")]);
  }
  return out;
}

export function htmlFiles(files: OutFiles): [string, string][] {
  return [...files].filter(([path]) => path.endsWith(".html"));
}

/** URL path → out/ file that serves it (mirrors Cloudflare's html_handling for trailingSlash: false). */
export function resolveOutPath(
  files: OutFiles,
  existing: ReadonlySet<string>,
  urlPath: string,
): string | undefined {
  const clean = urlPath.replace(/^\/+/, "").replace(/\/+$/, "");
  const candidates =
    clean === "" ? ["index.html"] : [clean, `${clean}.html`, `${clean}/index.html`];
  return candidates.find((c) => files.has(c) || existing.has(c));
}

export function checkMarkup(files: OutFiles): OutputIssue[] {
  const issues: OutputIssue[] = [];
  for (const [file, html] of htmlFiles(files)) {
    const body = stripScripts(html);
    // AC-152: no inline style attributes (CSP style-src 'self').
    for (const m of body.matchAll(/<[a-zA-Z][^>]*\sstyle\s*=[^>]*>/g)) {
      issues.push({ rule: "AC-152", file, message: `인라인 style 속성: ${m[0].slice(0, 80)}` });
    }
    // AC-015 / AC-090: no forms or inputs in Phase 1.
    for (const m of body.matchAll(/<(form|input|textarea|select)\b/gi)) {
      issues.push({ rule: "AC-015", file, message: `입력 요소 <${m[1]}> 금지(Phase 1)` });
    }
    // AC-125: no video / canvas runtime.
    for (const m of body.matchAll(/<(video|canvas)\b/gi)) {
      issues.push({ rule: "AC-125", file, message: `<${m[1]}> 금지(Phase 1, ADR-0010)` });
    }
    // AC-114: every <img> has an alt attribute.
    for (const tag of tags(html, "img")) {
      if (attr(tag, "alt") === undefined)
        issues.push({ rule: "AC-114", file, message: `alt 없는 <img>: ${tag.slice(0, 80)}` });
    }
    // AC-154: target=_blank needs rel="noopener noreferrer".
    for (const tag of tags(html, "a")) {
      if (attr(tag, "target") === "_blank") {
        const rel = (attr(tag, "rel") ?? "").split(/\s+/);
        if (!rel.includes("noopener") || !rel.includes("noreferrer")) {
          issues.push({
            rule: "AC-154",
            file,
            message: `target=_blank 링크에 rel="noopener noreferrer" 필요: ${tag.slice(0, 80)}`,
          });
        }
      }
    }
    // AC-134: exactly one h1, no skipped heading levels.
    const levels = [...body.matchAll(/<h([1-6])\b/gi)].map((m) => Number(m[1]));
    const h1 = levels.filter((l) => l === 1).length;
    if (h1 !== 1) issues.push({ rule: "AC-134", file, message: `h1 ${h1}개 (정확히 1개 필요)` });
    levels.forEach((level, i) => {
      const prev = i === 0 ? 0 : (levels[i - 1] ?? 0);
      if (level > prev + 1)
        issues.push({ rule: "AC-134", file, message: `heading 레벨 건너뜀: h${prev} → h${level}` });
    });
  }
  return issues;
}

/** Attributes whose value the browser treats as a URL (navigation or fetch). */
const URL_ATTRIBUTES = new Set([
  "href",
  "src",
  "srcset",
  "action",
  "formaction",
  "xlink:href",
  "poster",
  "data",
  "cite",
  "background",
]);
const ABSOLUTE_URL = /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i;

/**
 * SEC-05 / SEC-40 static checks (REVIEW-HP-103a m3):
 * (a) no `on*=` event-handler attributes and no `javascript:` / `vbscript:` URLs — the hash CSP
 *     blocks them, so they would only break silently in the browser;
 * (b) no absolute URLs in `script[src]`, `link[href]` (except rel=canonical/alternate, which are
 *     not fetched), `img`/`source` `src`/`srcset` — every subresource is same-origin.
 */
export function checkSecurityMarkup(files: OutFiles): OutputIssue[] {
  const issues: OutputIssue[] = [];
  for (const [file, html] of htmlFiles(files)) {
    for (const match of stripScripts(html).matchAll(/<([a-zA-Z][a-zA-Z0-9:-]*)\b[^>]*>/g)) {
      const tag = match[0];
      const name = (match[1] ?? "").toLowerCase();
      const attrs = attributes(tag);
      for (const [attrName, value] of attrs) {
        if (/^on[a-z]+$/.test(attrName)) {
          issues.push({
            rule: "SEC-05",
            file,
            message: `이벤트 핸들러 속성 ${attrName}: <${name}>`,
          });
        }
        // Browsers ignore ASCII whitespace/control characters inside the scheme.
        const scheme = [...value]
          .filter((c) => c.charCodeAt(0) > 0x20)
          .join("")
          .toLowerCase();
        if (URL_ATTRIBUTES.has(attrName) && /^(javascript|vbscript):/.test(scheme)) {
          issues.push({ rule: "SEC-05", file, message: `${attrName}에 스크립트 URL: <${name}>` });
        }
      }
      const get = (n: string) => attrs.find(([k]) => k === n)?.[1];
      const urls: string[] = [];
      if (name === "script") urls.push(get("src") ?? "");
      if (name === "link") {
        const rel = (get("rel") ?? "").toLowerCase().split(/\s+/);
        if (!rel.includes("canonical") && !rel.includes("alternate")) urls.push(get("href") ?? "");
      }
      if (name === "img" || name === "source") {
        urls.push(get("src") ?? "");
        for (const part of (get("srcset") ?? "").split(",")) {
          urls.push(part.trim().split(/\s+/)[0] ?? "");
        }
      }
      for (const url of urls) {
        if (ABSOLUTE_URL.test(url.trim())) {
          issues.push({ rule: "SEC-40", file, message: `<${name}>의 절대 URL ${url}` });
        }
      }
    }
  }
  return issues;
}

/** SEC-40: images under out/assets/ carry no EXIF / XMP / GPS metadata (see image-metadata.ts). */
export function checkAssetMetadata(assets: ReadonlyMap<string, Uint8Array>): OutputIssue[] {
  const issues: OutputIssue[] = [];
  for (const [file, bytes] of assets) {
    for (const found of findImageMetadata(file, bytes)) {
      issues.push({ rule: "SEC-40", file, message: `이미지 메타데이터: ${found}` });
    }
  }
  return issues;
}

/** AC-107: every internal link (/quests/…, /character#…, /cv#…, #…) points to an existing target. */
export function checkInternalLinks(files: OutFiles, existing: ReadonlySet<string>): OutputIssue[] {
  const issues: OutputIssue[] = [];
  const idsCache = new Map<string, Set<string>>();
  const idsOf = (file: string): Set<string> => {
    let ids = idsCache.get(file);
    if (!ids) {
      ids = new Set(
        [...stripScripts(files.get(file) ?? "").matchAll(/\sid\s*=\s*"([^"]+)"/g)].map((m) =>
          decode(m[1] ?? ""),
        ),
      );
      idsCache.set(file, ids);
    }
    return ids;
  };
  for (const [file, html] of htmlFiles(files)) {
    for (const tag of tags(html, "a")) {
      const href = attr(tag, "href");
      if (!href || href.startsWith("//") || !(href.startsWith("/") || href.startsWith("#")))
        continue;
      const [rawPath, fragment] = href.split("#", 2) as [string, string | undefined];
      const path = rawPath.split("?")[0] ?? "";
      const target = path === "" ? file : resolveOutPath(files, existing, path);
      if (!target) {
        issues.push({ rule: "AC-107", file, message: `깨진 내부 링크 ${href} (대상 파일 없음)` });
        continue;
      }
      if (fragment && target.endsWith(".html") && !idsOf(target).has(fragment)) {
        issues.push({
          rule: "AC-107",
          file,
          message: `깨진 앵커 ${href} (${target}에 id="${fragment}" 없음)`,
        });
      }
    }
  }
  return issues;
}

function urlPath(value: string, siteUrl: string): string {
  if (value.startsWith(siteUrl)) return value.slice(siteUrl.length) || "/";
  return value;
}

/** AC-110: every image the pages reference comes from the asset manifest. */
export function checkImages(files: OutFiles, expect: OutputExpectations): OutputIssue[] {
  const issues: OutputIssue[] = [];
  const allowedOther = new Set(["/icon.svg"]);
  for (const [file, html] of htmlFiles(files)) {
    const urls: string[] = [];
    for (const tag of [...tags(html, "img"), ...tags(html, "source")]) {
      const src = attr(tag, "src");
      if (src) urls.push(src);
      const srcset = attr(tag, "srcset");
      if (srcset)
        for (const part of srcset.split(",")) urls.push(part.trim().split(/\s+/)[0] ?? "");
    }
    for (const tag of tags(html, "meta")) {
      const prop = attr(tag, "property") ?? attr(tag, "name") ?? "";
      if (/^(og:image|twitter:image)$/.test(prop))
        urls.push(urlPath(attr(tag, "content") ?? "", expect.siteUrl));
    }
    for (const url of urls) {
      const path = url.split("?")[0] ?? "";
      if (path && !expect.manifestUrls.has(path) && !allowedOther.has(path)) {
        issues.push({ rule: "AC-110", file, message: `매니페스트에 없는 이미지 ${url}` });
      }
    }
  }
  return issues;
}

/** AC-106 (anonymized names) and AC-062 (drafts) across every text file of the export. */
export function checkLeaks(files: OutFiles, expect: OutputExpectations): OutputIssue[] {
  const issues: OutputIssue[] = [];
  for (const [file, text] of files) {
    for (const name of expect.anonymizedNames) {
      if (text.includes(name))
        issues.push({
          rule: "AC-106",
          file,
          message: `익명화 대상 조직명이 산출물에 있음: ${JSON.stringify(name)}`,
        });
    }
    if (expect.mode === "production") {
      for (const draft of expect.draftPaths) {
        if (
          file === `${draft.slice(1)}.html` ||
          text.includes(`${draft}"`) ||
          text.includes(`${draft}#`) ||
          text.includes(`${draft}<`)
        ) {
          issues.push({
            rule: "AC-062",
            file,
            message: `draft 콘텐츠가 production 산출물에 있음: ${draft}`,
          });
        }
      }
    }
  }
  return issues;
}

/** AC-109 / AC-131: preview → every page noindex + PREVIEW band; production → no band. */
export function checkPreview(files: OutFiles, mode: "production" | "preview"): OutputIssue[] {
  const issues: OutputIssue[] = [];
  for (const [file, html] of htmlFiles(files)) {
    const noindex = /<meta\s+name="robots"\s+content="[^"]*noindex/i.test(html);
    const band = html.includes("data-preview-band");
    if (mode === "preview" && (!noindex || !band)) {
      issues.push({
        rule: "AC-109",
        file,
        message: `preview 산출물은 noindex(${noindex})와 PREVIEW 띠(${band})가 모두 필요`,
      });
    }
    if (mode === "production" && band)
      issues.push({ rule: "AC-109", file, message: "production 산출물에 PREVIEW 띠" });
  }
  return issues;
}

export function checkOutput(
  files: OutFiles,
  existing: ReadonlySet<string>,
  expect: OutputExpectations,
): OutputIssue[] {
  return [
    ...checkMarkup(files),
    ...checkSecurityMarkup(files),
    ...checkInternalLinks(files, existing),
    ...checkImages(files, expect),
    ...checkLeaks(files, expect),
    ...checkPreview(files, expect.mode),
  ];
}
