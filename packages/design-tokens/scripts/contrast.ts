// Runs the Design-owned WCAG contrast check (src/contrast-check.mjs) as part of `test`, so CI fails
// on contrast regressions. Skips with a clear message only if the Design files are absent.
import { existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("../src/contrast-check.mjs", import.meta.url));
if (!existsSync(script)) {
  console.log("[design-tokens] src/contrast-check.mjs not found - contrast check skipped.");
  process.exit(0);
}
const result = spawnSync(process.execPath, [script], { stdio: "inherit" });
process.exit(result.status ?? 1);
