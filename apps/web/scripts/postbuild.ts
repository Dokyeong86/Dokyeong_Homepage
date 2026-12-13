/**
 * Runs after `next build` (before header generation):
 * 1. AC-080: with 0 visible writing posts, removes the /writing route from out/.
 * 2. Removes Next's `_not-found` copy of the 404 page (byte-identical to 404.html, never linked;
 *    unknown paths are served 404.html — REVIEW-HP-103a n1).
 * 3. Verifies the export against the rules in output-checks.ts (incl. image metadata, SEC-40);
 *    any issue fails the build.
 * 4. Prints a size report (AC-122: CSS per page is a hard budget; images/JS are reported).
 */
import { existsSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { anonymizedNames, visibleWriting } from "../src/content/derive.ts";
import { APP_ROOT, buildModeFromEnv, loadContentOrThrow } from "../src/content/load.ts";
import { SITE_URL } from "../src/site/config.ts";
import { checkAssetMetadata, checkOutput } from "./output-checks.ts";

const outDir = join(APP_ROOT, "out");
const mode = buildModeFromEnv();
const content = loadContentOrThrow(mode);

if (visibleWriting(content.writing, mode).length === 0) {
  for (const p of ["writing.html", "writing.txt", "writing"])
    rmSync(join(outDir, p), { recursive: true, force: true });
  console.log("[postbuild] 0 visible writing posts: /writing route removed (AC-080)");
}

for (const p of ["_not-found.html", "_not-found.txt", "_not-found"])
  rmSync(join(outDir, p), { recursive: true, force: true });

const all = readdirSync(outDir, { recursive: true, encoding: "utf8" })
  .map((f) => f.replace(/\\/g, "/"))
  .filter((f) => statSync(join(outDir, f)).isFile());
const existing = new Set(all);
const text = new Map(
  all
    .filter((f) => /\.(html|txt|xml|json)$/.test(f))
    .map((f) => [f, readFileSync(join(outDir, f), "utf8")]),
);

const assets = new Map(
  all
    .filter((f) => f.startsWith("assets/") && /\.(avif|webp|jpe?g|png|gif|svg|heic|heif)$/i.test(f))
    .map((f) => [f, readFileSync(join(outDir, f))]),
);

const issues = checkOutput(text, existing, {
  mode,
  anonymizedNames: anonymizedNames(content),
  draftPaths:
    mode === "production"
      ? [
          ...content.quests
            .filter((q) => q.status === "draft")
            .flatMap((q) => [`/quests/${q.slug}`, `/cv/work/${q.slug}`]),
          ...content.writing.filter((w) => w.status === "draft").map((w) => `/writing/${w.slug}`),
        ]
      : [],
  manifestUrls: new Set(content.assets.assets.flatMap((a) => a.files.map((f) => f.url))),
  siteUrl: SITE_URL,
});
issues.push(...checkAssetMetadata(assets));

if (issues.length > 0) {
  console.error(`[postbuild] ${issues.length} output issue(s):`);
  for (const i of issues) console.error(`  [${i.rule}] ${i.file}: ${i.message}`);
  process.exit(1);
}

// AC-122 size report (gzip). CSS per page is enforced; JS and images are reported for HP-108.
const CSS_BUDGET = 30 * 1024;
const gz = (file: string) => gzipSync(readFileSync(join(outDir, file))).length;
const kb = (n: number) => `${(n / 1024).toFixed(1)} KB`;
let overBudget = false;
for (const [file, html] of text) {
  if (!file.endsWith(".html")) continue;
  const refs = (pattern: RegExp) =>
    [...new Set([...html.matchAll(pattern)].map((m) => (m[1] ?? "").replace(/^\//, "")))].filter(
      (f) => existsSync(join(outDir, f)),
    );
  const css = refs(/<link[^>]+rel="stylesheet"[^>]+href="([^"]+)"/g).reduce((n, f) => n + gz(f), 0);
  const js = refs(/<script[^>]+src="([^"]+)"/g).reduce((n, f) => n + gz(f), 0);
  if (css > CSS_BUDGET) overBudget = true;
  console.log(
    `[size] ${file.padEnd(34)} css ${kb(css).padStart(9)}${css > CSS_BUDGET ? " OVER 30 KB" : ""}  js ${kb(js).padStart(9)}`,
  );
}
if (overBudget) {
  console.error("[postbuild] CSS budget (30 KB gzip per page, SPEC-001 §6.1) exceeded");
  process.exit(1);
}
console.log(
  `[postbuild] ${mode}: output checks passed for ${[...text.keys()].filter((f) => f.endsWith(".html")).length} HTML file(s)`,
);
