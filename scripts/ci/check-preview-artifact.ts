/**
 * `node scripts/ci/check-preview-artifact.ts <dir>` — preview export guard (ADR-0007 §3.4 G3,
 * HP-020 C-8). Passes only if `<dir>/_headers` has `X-Robots-Tag: noindex, nofollow` in its `/*`
 * block AND `<dir>/index.html` carries the PREVIEW band (`data-preview-band`). Anything else —
 * including a missing file — exits 1, so a production export can never be uploaded as a preview
 * and a preview export can never be served without noindex.
 */
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { isMain } from "./lib.ts";

export const PREVIEW_ROBOTS = "noindex, nofollow";

/** Header lines (name → values) of every `/*` block in a Cloudflare `_headers` file. */
export function catchAllHeaders(headersFile: string): Map<string, string[]> {
  const out = new Map<string, string[]>();
  let inCatchAll = false;
  for (const raw of headersFile.split(/\r?\n/)) {
    if (raw.trim() === "" || raw.trimStart().startsWith("#")) continue;
    if (!/^\s/.test(raw)) {
      inCatchAll = raw.trim() === "/*";
      continue;
    }
    if (!inCatchAll) continue;
    const line = raw.trim();
    if (line.startsWith("!")) continue; // detach rule, not a value
    const colon = line.indexOf(":");
    if (colon <= 0) continue;
    const name = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();
    out.set(name, [...(out.get(name) ?? []), value]);
  }
  return out;
}

const normalize = (v: string) =>
  v
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
    .join(", ");

export function checkPreviewArtifact(files: {
  headers: string | undefined;
  indexHtml: string | undefined;
}): string[] {
  const problems: string[] = [];
  if (files.headers === undefined) problems.push("_headers 없음");
  else {
    const robots = catchAllHeaders(files.headers).get("x-robots-tag") ?? [];
    if (!robots.some((v) => normalize(v) === PREVIEW_ROBOTS))
      problems.push(`_headers '/*'에 'X-Robots-Tag: ${PREVIEW_ROBOTS}' 없음 (G3)`);
  }
  if (files.indexHtml === undefined) problems.push("index.html 없음");
  else if (!files.indexHtml.includes("data-preview-band"))
    problems.push("index.html에 PREVIEW 띠(data-preview-band) 없음 — preview 빌드가 아님");
  return problems;
}

function main(argv: string[]): number {
  const dirArg = argv[0];
  if (!dirArg) {
    console.error("usage: check-preview-artifact.ts <export dir>");
    return 1;
  }
  const dir = resolve(dirArg);
  const read = (f: string) =>
    existsSync(join(dir, f)) ? readFileSync(join(dir, f), "utf8") : undefined;
  const problems = checkPreviewArtifact({
    headers: read("_headers"),
    indexHtml: read("index.html"),
  });
  if (problems.length > 0) {
    console.error(`[preview-artifact] FAIL ${dir}`);
    for (const p of problems) console.error(`  - ${p}`);
    return 1;
  }
  console.log(`[preview-artifact] ok ${dir}: noindex, nofollow + PREVIEW band`);
  return 0;
}

if (isMain(import.meta.url)) process.exit(main(process.argv.slice(2)));
