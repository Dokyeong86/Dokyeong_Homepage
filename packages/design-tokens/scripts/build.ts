import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { tokensToCss } from "./to-css.ts";

const pkgRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const source = join(pkgRoot, "src", "tokens.json");
const target = join(pkgRoot, "dist", "tokens.css");

if (!existsSync(source)) {
  console.log(
    "[design-tokens] src/tokens.json not found - skipping CSS generation (owned by the Design agent, HP-012).",
  );
  process.exit(0);
}

const { css, skipped } = tokensToCss(JSON.parse(readFileSync(source, "utf8")));
mkdirSync(dirname(target), { recursive: true });
writeFileSync(target, css);
console.log(`[design-tokens] wrote dist/tokens.css`);
if (skipped.length > 0) {
  console.warn(
    `[design-tokens] skipped ${skipped.length} unsupported token(s): ${skipped.join(", ")}`,
  );
}
