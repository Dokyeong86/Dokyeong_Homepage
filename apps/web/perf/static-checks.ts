/**
 * Build-time budget checks (ADR-0010 §3.1 rows "키 아트", "캐릭터 초상", "키 아트 로딩"), run by
 * postbuild against out/. Numbers from perf-budget.json; any issue fails the build.
 */
import type { PerfBudget } from "./budget.ts";

export interface StaticIssue {
  rule: string;
  file: string;
  message: string;
}

const KIB = 1024;

/** File sizes of the served images (`assets/quest/<base>-<width>.<ext>` → bytes). */
export function checkAssetSizes(
  files: ReadonlyMap<string, number>,
  rule: PerfBudget["assets"],
): StaticIssue[] {
  const issues: StaticIssue[] = [];
  for (const [file, bytes] of files) {
    const m = /(?:^|\/)([\w-]+?)-(\d+)\.(avif|webp)$/.exec(file);
    if (!m) continue;
    const [, base, w, ext] = m as unknown as [string, string, string, string];
    const width = Number(w);
    if (base.startsWith("keyart-")) {
      if (width > rule.keyartMaxWidth)
        issues.push({
          rule: "PERF-keyart",
          file,
          message: `key art served at ${width}w > max ${rule.keyartMaxWidth}w (ADR-0010 §3.1 plan A)`,
        });
      const max = ext === "avif" ? rule.keyartAvifKiB : rule.keyartWebpKiB;
      if (bytes > max * KIB)
        issues.push({
          rule: "PERF-keyart",
          file,
          message: `${(bytes / KIB).toFixed(1)} KiB > ${max} KiB (${ext})`,
        });
    } else if (base.startsWith("char-") && ext === "webp" && bytes > rule.portraitWebpKiB * KIB) {
      issues.push({
        rule: "PERF-portrait",
        file,
        message: `${(bytes / KIB).toFixed(1)} KiB > ${rule.portraitWebpKiB} KiB`,
      });
    }
  }
  return issues;
}

/**
 * Title page `<head>`: one AVIF image preload per art-direction branch (media + imagesrcset +
 * high priority) and only the first-screen font subsets preloaded (FONT-LOADING §2: F1, F2).
 */
export function checkFirstScreenHead(html: string, file = "index.html"): StaticIssue[] {
  const head = html.slice(0, Math.max(0, html.indexOf("</head>")));
  const links = head.match(/<link\b[^>]*>/gi) ?? [];
  const attr = (tag: string, name: string) =>
    new RegExp(`\\s${name}="([^"]*)"`, "i").exec(tag)?.[1];
  const issues: StaticIssue[] = [];
  const images = links.filter((l) => attr(l, "rel") === "preload" && attr(l, "as") === "image");
  const media = images.map((l) => attr(l, "media"));
  if (images.length !== 2 || media.some((m) => !m) || new Set(media).size !== 2)
    issues.push({
      rule: "PERF-preload",
      file,
      message: `expected 2 key art image preloads with distinct media, found ${images.length}`,
    });
  for (const l of images) {
    if (!attr(l, "imageSrcSet") && !attr(l, "imagesrcset"))
      issues.push({ rule: "PERF-preload", file, message: "image preload without imagesrcset" });
    if ((attr(l, "fetchPriority") ?? attr(l, "fetchpriority")) !== "high")
      issues.push({
        rule: "PERF-preload",
        file,
        message: "image preload without fetchpriority=high",
      });
    if (attr(l, "type") !== "image/avif")
      issues.push({ rule: "PERF-preload", file, message: "image preload is not AVIF" });
  }
  const fonts = links.filter((l) => attr(l, "rel") === "preload" && attr(l, "as") === "font");
  if (fonts.length < 1 || fonts.length > 2)
    issues.push({
      rule: "PERF-preload",
      file,
      message: `expected 1-2 font preloads, found ${fonts.length}`,
    });
  for (const l of fonts) {
    const href = attr(l, "href") ?? "";
    if (!href.startsWith("/fonts/") || !/\scrossorigin\b/i.test(l))
      issues.push({
        rule: "PERF-preload",
        file,
        message: `font preload must be a /fonts/ subset with crossorigin: ${href}`,
      });
  }
  return issues;
}
