/**
 * `pnpm --filter @dokyeong/web check:release [dir]` — release guard for a built export
 * (ADR-0007 §3.4 G2). Independent of DK_CONTENT_MODE by design: run it in the deploy job after the
 * build and before any upload; a non-zero exit must stop the deploy. Rules: scripts/release-checks.ts.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { RELEASE_TEXT_FILE, checkReleaseOutput } from "./release-checks.ts";

const dir = resolve(process.argv[2] ?? join(dirname(fileURLToPath(import.meta.url)), "..", "out"));

if (!existsSync(dir) || !statSync(dir).isDirectory()) {
  console.error(`[release] ${dir} not found — build the web app first.`);
  process.exit(1);
}

const files = new Map(
  readdirSync(dir, { recursive: true, encoding: "utf8" })
    .map((f) => f.replace(/\\/g, "/"))
    .filter((f) => RELEASE_TEXT_FILE.test(f) && statSync(join(dir, f)).isFile())
    .map((f) => [f, readFileSync(join(dir, f), "utf8")]),
);

if (!files.has("index.html")) {
  console.error(`[release] ${dir} has no index.html — not a web export.`);
  process.exit(1);
}

const issues = checkReleaseOutput(files);
if (issues.length > 0) {
  console.error(`[release] NOT releasable: ${issues.length} issue(s) in ${dir}`);
  // Grouped by rule so every kind of problem is visible even in a fully preview export.
  const byMessage = new Map<string, string[]>();
  for (const { file, message } of issues)
    byMessage.set(message, [...(byMessage.get(message) ?? []), file]);
  for (const [message, where] of byMessage) {
    const more = where.length > 3 ? ` … +${where.length - 3}` : "";
    console.error(`  ${message} — ${where.slice(0, 3).join(", ")}${more}`);
  }
  process.exit(1);
}
console.log(`[release] ${dir}: ${files.size} text file(s) checked — releasable`);
