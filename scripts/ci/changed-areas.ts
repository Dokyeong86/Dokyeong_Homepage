/**
 * `node scripts/ci/changed-areas.ts` — which CI areas a change touches (HP-036 constraints §4,
 * ADR-0014 §2). The `changes` job of ci.yml writes the result to `$GITHUB_OUTPUT`; every gate job
 * has `if: needs.changes.outputs.<area> == 'true'` and the `ci-ok` job aggregates (skipped = pass).
 *
 * Inputs (environment, never interpolated into a shell command):
 *   EVENT_NAME  github.event_name
 *   BASE_SHA    pull_request.base.sha (PR) or `before` (push); empty / all-zero → every area
 *   HEAD_SHA    the checked-out commit (default HEAD)
 * `workflow_dispatch` (and any other event) → every area. The base commit is fetched with depth 1
 * when it is not in the shallow checkout; if that fails, every area runs (fail open = more checks).
 *
 * The path table below is the single source (successor of the GitLab C-4 `.paths` anchors).
 */
import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { isMain } from "./lib.ts";

export const AREAS = ["ts", "rust", "web", "npm", "sast", "pgdiff", "wasm"] as const;
export type Area = (typeof AREAS)[number];

const WORKFLOWS = ".github/**/*";

/** Globs per area. `**` = any path segments, `*` = within a segment, `{a,b}` = alternatives. */
export const AREA_PATHS: Readonly<Record<Area, readonly string[]>> = {
  ts: [
    "apps/**/*",
    "packages/**/*",
    "tools/**/*",
    "scripts/**/*",
    "package.json",
    "pnpm-lock.yaml",
    "pnpm-workspace.yaml",
    ".npmrc",
    ".node-version",
    "tsconfig.base.json",
    "eslint.config.js",
    ".prettierrc.json",
    ".prettierignore",
    WORKFLOWS,
  ],
  rust: [
    "crates/**/*",
    "services/**/*",
    "Cargo.toml",
    "Cargo.lock",
    "rust-toolchain.toml",
    "rustfmt.toml",
    "clippy.toml",
    "deny.toml",
    "scripts/check-domain-deps.sh",
    WORKFLOWS,
  ],
  web: [
    "apps/web/**/*",
    "packages/**/*",
    "docs/design/assets/quest/web/**/*",
    "scripts/ci/**/*",
    "package.json",
    "pnpm-lock.yaml",
    "pnpm-workspace.yaml",
    ".npmrc",
    ".node-version",
    "tsconfig.base.json",
    WORKFLOWS,
  ],
  npm: [
    "package.json",
    "apps/*/package.json",
    "packages/*/package.json",
    "workers/*/package.json",
    "tools/**/package.json",
    "pnpm-lock.yaml",
    "pnpm-workspace.yaml",
    ".npmrc",
    "scripts/ci/check-npm-licenses.ts",
    WORKFLOWS,
  ],
  sast: ["**/*.{ts,tsx,js,jsx,mjs,cjs}", WORKFLOWS],
  pgdiff: [
    "crates/ontology-core/**/*",
    "crates/ontology-pgdiff/**/*",
    "crates/domain-core/**/*",
    "Cargo.lock",
    WORKFLOWS,
  ],
  // wasm-ontology + workers (DEV-POC-LOCAL-02 L0-7): one area, so both jobs share their `if`.
  wasm: [
    "workers/**/*",
    "crates/ontology-core/**/*",
    "crates/ontology-wasm/**/*",
    "crates/domain-core/**/*",
    "scripts/wasm/**/*",
    "Cargo.toml",
    "Cargo.lock",
    "rust-toolchain.toml",
    "pnpm-lock.yaml",
    "package.json",
    "pnpm-workspace.yaml",
    "tsconfig.base.json",
    "packages/**/*",
    WORKFLOWS,
  ],
};

/** Glob → anchored RegExp (`**` crosses `/`, `*` does not, `{a,b}` alternation, rest literal). */
export function globToRegExp(glob: string): RegExp {
  let re = "";
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i] as string;
    if (c === "*" && glob[i + 1] === "*") {
      // `**/` = zero or more directories; a trailing `**` = anything.
      if (glob[i + 2] === "/") {
        re += "(?:.*/)?";
        i += 2;
      } else {
        re += ".*";
        i += 1;
      }
    } else if (c === "*") re += "[^/]*";
    else if (c === "{") {
      const end = glob.indexOf("}", i);
      const alts = glob.slice(i + 1, end).split(",");
      re += `(?:${alts.map((a) => a.replace(/[.+^$()|[\]\\]/g, "\\$&")).join("|")})`;
      i = end;
    } else re += c.replace(/[.+?^$()|[\]\\]/g, "\\$&");
  }
  return new RegExp(`^${re}$`);
}

const COMPILED = Object.fromEntries(
  AREAS.map((a) => [a, AREA_PATHS[a].map(globToRegExp)]),
) as Record<Area, RegExp[]>;

export type AreaFlags = Record<Area, boolean>;

export const allAreas = (value: boolean): AreaFlags =>
  Object.fromEntries(AREAS.map((a) => [a, value])) as AreaFlags;

/** Areas touched by a list of changed paths. */
export function areasFor(files: readonly string[]): AreaFlags {
  const out = allAreas(false);
  for (const f of files)
    for (const a of AREAS) if (COMPILED[a].some((r) => r.test(f))) out[a] = true;
  return out;
}

const ZERO = /^0+$/;

/** Whether a diff can be used (PR/push with a real base); otherwise every area runs. */
export function needsDiff(eventName: string, baseSha: string | undefined): boolean {
  return (
    (eventName === "pull_request" || eventName === "push") &&
    !!baseSha &&
    /^[0-9a-f]{40}$/.test(baseSha) &&
    !ZERO.test(baseSha)
  );
}

function git(args: string[]): string {
  return execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
}

function changedFiles(base: string, head: string): string[] | undefined {
  try {
    try {
      git(["cat-file", "-e", `${base}^{commit}`]);
    } catch {
      git(["fetch", "--no-tags", "--depth=1", "origin", base]);
    }
    return git(["diff", "--name-only", base, head]).split("\n").filter(Boolean);
  } catch (err) {
    console.error(
      `[changes] diff unavailable (${(err as Error).message.split("\n")[0]}) — all areas`,
    );
    return undefined;
  }
}

export function formatOutput(flags: AreaFlags): string {
  return AREAS.map((a) => `${a}=${flags[a]}`).join("\n") + "\n";
}

function main(env: NodeJS.ProcessEnv): number {
  const event = env.EVENT_NAME ?? "";
  const base = env.BASE_SHA?.trim();
  const head = env.HEAD_SHA?.trim() || "HEAD";
  let flags = allAreas(true);
  if (needsDiff(event, base)) {
    const files = changedFiles(base as string, head);
    if (files) {
      flags = areasFor(files);
      console.log(`[changes] ${files.length} file(s) changed vs ${base}`);
    }
  } else console.log(`[changes] event ${event || "?"} without a usable base — all areas`);
  const out = formatOutput(flags);
  process.stdout.write(out);
  if (env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, out);
  return 0;
}

if (isMain(import.meta.url)) process.exit(main(process.env));
