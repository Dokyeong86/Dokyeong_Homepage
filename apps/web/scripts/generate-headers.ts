import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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

// Never leave a stale _headers from an earlier build behind if this run fails.
rmSync(join(outDir, "_headers"), { force: true });

let headersFile: string;
try {
  headersFile = renderHeadersFile(htmlFiles);
} catch (error) {
  console.error(`[headers] ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}

writeFileSync(join(outDir, "_headers"), headersFile);
console.log(`[headers] wrote out/_headers from ${htmlFiles.length} HTML file(s)`);
