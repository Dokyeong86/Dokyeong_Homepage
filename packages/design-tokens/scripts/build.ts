import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { missingSource } from "./source.ts";
import { tokensToCss } from "./to-css.ts";
import { tokensToTs } from "./to-ts.ts";

const pkgRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const source = join(pkgRoot, "src", "tokens.json");
const target = join(pkgRoot, "dist", "tokens.css");
const targetTs = join(pkgRoot, "dist", "tokens.ts");

if (!existsSync(source)) {
  const missing = missingSource(process.env);
  console[missing.level](missing.message);
  process.exit(missing.exitCode);
}

const document = JSON.parse(readFileSync(source, "utf8"));
const { css, skipped } = tokensToCss(document);
mkdirSync(dirname(target), { recursive: true });
writeFileSync(target, css);
console.log(`[design-tokens] wrote dist/tokens.css`);
// HP-014: typed token names and values. Same skip rules as the CSS (reported once, below).
const { ts } = tokensToTs(document);
writeFileSync(targetTs, ts);
console.log(`[design-tokens] wrote dist/tokens.ts`);
if (skipped.length > 0) {
  console.warn(
    `[design-tokens] skipped ${skipped.length} unsupported token(s): ${skipped.join(", ")}`,
  );
}
