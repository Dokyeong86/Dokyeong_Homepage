/**
 * Reads apps/web/content/ (YAML) from disk. Build-time only (server components, scripts, tests).
 * YAML is parsed with the `yaml` package in its safe default schema: no custom tags, no code
 * execution; documents are plain data validated by validate.ts.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { parse } from "yaml";
import type { BuildMode, RawContent, RawFile } from "./types.ts";
import { type ValidationResult, formatIssue, validateContent } from "./validate.ts";

/**
 * apps/web. Every entry point (next build, scripts, tests) runs with the package directory as cwd
 * (`pnpm --filter @dokyeong/web …`). `import.meta.url` is not used because Next bundles this module.
 */
export const APP_ROOT = resolve(process.cwd());
export const REPO_ROOT = resolve(APP_ROOT, "..", "..");
export const CONTENT_DIR = join(APP_ROOT, "content");

/**
 * `DK_CONTENT_MODE=preview` allows `{{TBD: …}}` placeholders and drafts (noindex + PREVIEW band).
 * Anything else — including unset — is production (fail-closed, SPEC-001 §5.1).
 */
export function buildModeFromEnv(
  env: Readonly<Record<string, string | undefined>> = process.env,
): BuildMode {
  return env.DK_CONTENT_MODE === "preview" ? "preview" : "production";
}

function readYaml(dir: string, file: string): RawFile {
  const path = join(dir, file);
  const name = relative(APP_ROOT, path) || file;
  try {
    return {
      file: name,
      data: parse(readFileSync(path, "utf8"), { prettyErrors: true }) as unknown,
    };
  } catch (error) {
    // Parse errors are reported as a validation issue on the file itself.
    return {
      file: name,
      data: { __parseError: error instanceof Error ? error.message : String(error) },
    };
  }
}

function readDir(dir: string, sub: string): RawFile[] {
  const path = join(dir, sub);
  if (!existsSync(path) || !statSync(path).isDirectory()) return [];
  return readdirSync(path)
    .filter((f) => /\.ya?ml$/.test(f))
    .sort()
    .map((f) => readYaml(dir, join(sub, f)));
}

export function readRawContent(dir: string = CONTENT_DIR): RawContent {
  return {
    profile: readYaml(dir, "profile.yaml"),
    skills: readYaml(dir, "skills.yaml"),
    party: readYaml(dir, "party.yaml"),
    mainQuest: readYaml(dir, "main-quest.yaml"),
    assets: readYaml(dir, "assets.yaml"),
    quests: readDir(dir, "quests"),
    writing: readDir(dir, "writing"),
  };
}

export function loadContent(
  mode: BuildMode,
  dir: string = CONTENT_DIR,
  repoRoot: string = REPO_ROOT,
): ValidationResult {
  const raw = readRawContent(dir);
  const parseErrors = [
    raw.profile,
    raw.skills,
    raw.party,
    raw.mainQuest,
    raw.assets,
    ...raw.quests,
    ...raw.writing,
  ]
    .filter((f) => typeof f.data === "object" && f.data !== null && "__parseError" in f.data)
    .map((f) => ({
      rule: "yaml",
      file: f.file,
      path: "(파일)",
      expected: "올바른 YAML",
      actual: String((f.data as { __parseError: string }).__parseError).split("\n")[0] ?? "",
    }));
  const result = validateContent(raw, {
    mode,
    fileExists: (p) => {
      const abs = resolve(repoRoot, p);
      return abs.startsWith(repoRoot) && existsSync(abs) && statSync(abs).isFile();
    },
  });
  if (parseErrors.length > 0)
    return { content: null, errors: [...parseErrors, ...result.errors], warnings: result.warnings };
  return result;
}

/** Throws a readable multi-line error when content is invalid (used by pages at build time). */
export function loadContentOrThrow(mode: BuildMode, dir?: string) {
  const result = loadContent(mode, dir);
  if (!result.content) {
    throw new Error(
      `content validation failed (${mode}, ${result.errors.length} error(s)):\n${result.errors.map(formatIssue).join("\n")}`,
    );
  }
  return result.content;
}
