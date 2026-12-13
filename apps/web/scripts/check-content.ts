/**
 * Validates apps/web/content without building (no file changes). Exit 1 on any error.
 * `DK_CONTENT_MODE=preview` relaxes placeholders/drafts exactly like the build does.
 */
import { buildModeFromEnv, loadContent } from "../src/content/load.ts";
import { formatIssue } from "../src/content/validate.ts";

const mode = buildModeFromEnv();
const result = loadContent(mode);
for (const w of result.warnings) console.log(`[content] warning ${formatIssue(w)}`);
for (const e of result.errors) console.error(`[content] error ${formatIssue(e)}`);
console.log(
  `[content] ${mode}: ${result.errors.length} error(s), ${result.warnings.length} warning(s)`,
);
process.exit(result.content ? 0 : 1);
