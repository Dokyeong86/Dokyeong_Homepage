/**
 * Runs before `next build` / `next dev`:
 * 1. validates apps/web/content (fails the build on any error — AC-100/101), and
 * 2. copies exactly the manifest's image files from docs/design/assets/quest into
 *    public/assets/quest/ (generated, git-ignored — binaries are not duplicated in git).
 */
import { copyFileSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { APP_ROOT, REPO_ROOT, buildModeFromEnv, loadContent } from "../src/content/load.ts";
import { formatIssue } from "../src/content/validate.ts";

const mode = buildModeFromEnv();
// A failed build must never leave an older, deployable out/ behind (e.g. a preview export).
rmSync(join(APP_ROOT, "out"), { recursive: true, force: true });
const result = loadContent(mode);

const placeholders = result.warnings.filter((w) => w.rule === "AC-104").length;
const info = result.warnings.filter((w) => w.rule !== "AC-104");
for (const w of info) console.log(`[content] info ${formatIssue(w)}`);
if (mode === "preview" && placeholders > 0) {
  console.log(
    `[content] preview: ${placeholders} placeholder/clearance issue(s) allowed (production would fail)`,
  );
}

if (!result.content) {
  console.error(`[content] ${mode} validation failed with ${result.errors.length} error(s):`);
  for (const e of result.errors) console.error(`  ${formatIssue(e)}`);
  if (mode === "production" && result.errors.every((e) => e.rule === "AC-104")) {
    console.error(
      "[content] only placeholders/unapproved quests remain — use DK_CONTENT_MODE=preview for a preview build.",
    );
  }
  process.exit(1);
}

const target = join(APP_ROOT, "public", "assets", "quest");
rmSync(join(APP_ROOT, "public", "assets"), { recursive: true, force: true });
mkdirSync(target, { recursive: true });
let copied = 0;
for (const asset of result.content.assets.assets) {
  for (const file of asset.files) {
    copyFileSync(
      join(REPO_ROOT, result.content.assets.sourceDir, file.source),
      join(APP_ROOT, "public", file.url),
    );
    copied += 1;
  }
}
console.log(`[content] ${mode}: valid · copied ${copied} asset file(s) to public/assets/quest/`);
