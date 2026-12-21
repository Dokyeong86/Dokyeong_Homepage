import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildModeFromEnv } from "../src/content/load.ts";
import { injectMetaCsp, renderHeadersFile } from "./headers.ts";

const outDir = join(dirname(fileURLToPath(import.meta.url)), "..", "out");

if (!existsSync(outDir)) {
  console.error("[headers] out/ not found - run `next build` (output: export) first.");
  process.exit(1);
}

const files = readdirSync(outDir, { recursive: true, encoding: "utf8" })
  .map((file) => file.replace(/\\/g, "/"))
  .filter((file) => file.endsWith(".html"));

// Never leave a stale _headers from an earlier build behind if this run fails.
rmSync(join(outDir, "_headers"), { force: true });

const pages = files.map((file) => {
  const path = join(outDir, file);
  // Same policy as the route's header, as <meta> (covers 404s and unmatched paths — see headers.ts).
  const html = injectMetaCsp(readFileSync(path, "utf8"));
  writeFileSync(path, html);
  return { file, html };
});

let headersFile: string;
try {
  headersFile = renderHeadersFile(pages, { preview: buildModeFromEnv() === "preview" });
} catch (error) {
  console.error(`[headers] ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}

writeFileSync(join(outDir, "_headers"), headersFile);
const longest = Math.max(...headersFile.split("\n").map((l) => Buffer.byteLength(l, "utf8")));
const rules = headersFile.split("\n").filter((l) => l.length > 0 && !/^\s/.test(l)).length;
console.log(
  `[headers] wrote out/_headers: ${rules} rule(s) for ${pages.length} HTML file(s), longest line ${longest} chars`,
);
