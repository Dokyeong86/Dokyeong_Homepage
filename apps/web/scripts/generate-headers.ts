import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { renderHeadersFile } from "./headers.ts";

const outDir = join(dirname(fileURLToPath(import.meta.url)), "..", "out");

if (!existsSync(outDir)) {
  console.error("[headers] out/ not found - run `next build` (output: export) first.");
  process.exit(1);
}

const htmlFiles = readdirSync(outDir, { recursive: true, encoding: "utf8" })
  .filter((file) => file.endsWith(".html"))
  .map((file) => readFileSync(join(outDir, file), "utf8"));

writeFileSync(join(outDir, "_headers"), renderHeadersFile(htmlFiles));
console.log(`[headers] wrote out/_headers from ${htmlFiles.length} HTML file(s)`);
