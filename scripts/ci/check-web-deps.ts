/**
 * `node scripts/ci/check-web-deps.ts [pnpm-list.json]` — ADR-0006 E2 gate (REVIEW-RUN03 m4,
 * HP-034 ①, BASELINE SEC-42). `apps/web` must not depend on a DB driver, ORM, KMS SDK or OAuth
 * token library: the web app talks to the Gateway only (ADR-0006 §3).
 *
 * Checks two sources and fails on any match:
 *  - `apps/web/package.json`: dependencies, devDependencies, optionalDependencies,
 *    peerDependencies (catches a declaration even before install);
 *  - the installed tree of `@dokyeong/web` from `pnpm list --json --depth Infinity` (or a saved
 *    copy), production and dev, transitive included — a forbidden package pulled in through
 *    another dependency is reported with its path.
 *
 * Rules marked `adr` are the ADR-0006 E2 examples verbatim; `extension` rules are the same four
 * categories spelled out (reviewed in REVIEW-HP-034). ADR-0006 E2 names FORBIDDEN as the source
 * of the forbidden list; changing it needs an Architect-reviewed MR.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { isMain } from "./lib.ts";

export type Category = "db-driver" | "orm" | "kms-sdk" | "oauth-token" | "worker-package";

export interface Rule {
  /** Exact package name, or `@scope/*` for a whole scope. */
  pattern: string;
  category: Category;
  source: "adr" | "extension";
}

const rules = (category: Category, source: Rule["source"], patterns: string[]): Rule[] =>
  patterns.map((pattern) => ({ pattern, category, source }));

export const FORBIDDEN: readonly Rule[] = [
  // ADR-0006 E2 examples.
  ...rules("db-driver", "adr", ["pg", "postgres"]),
  ...rules("orm", "adr", ["@prisma/*", "drizzle-orm"]),
  ...rules("kms-sdk", "adr", ["@aws-sdk/client-kms"]),
  // Same categories, spelled out.
  ...rules("db-driver", "extension", [
    "pg-native",
    "pg-promise",
    "@neondatabase/serverless",
    "@vercel/postgres",
    "@electric-sql/pglite",
    "mysql",
    "mysql2",
    "mariadb",
    "sqlite3",
    "better-sqlite3",
    "@libsql/client",
    "@planetscale/database",
    "mongodb",
    "redis",
    "ioredis",
    "@upstash/redis",
    "tedious",
    "mssql",
    "oracledb",
    // Whole scope (client, postgrest-js, auth-js, …) — REVIEW-HP-034 m1.
    "@supabase/*",
  ]),
  ...rules("orm", "extension", [
    "prisma",
    "drizzle-kit",
    "typeorm",
    "sequelize",
    "knex",
    "kysely",
    "@mikro-orm/*",
    "objection",
    "mongoose",
  ]),
  ...rules("kms-sdk", "extension", [
    "aws-sdk",
    "@google-cloud/kms",
    "@azure/keyvault-keys",
    "@azure/keyvault-secrets",
    "node-vault",
  ]),
  // DEV-POC-LOCAL-02 L0-8: Worker shells (DB/IdP access) are a separate boundary; apps/web must not
  // depend on them.
  ...rules("worker-package", "extension", ["@dokyeong/worker-*"]),
  ...rules("oauth-token", "extension", [
    "simple-oauth2",
    "openid-client",
    "oauth4webapi",
    "oauth",
    "next-auth",
    "@auth/*",
    "passport-oauth2",
    "google-auth-library",
    "@octokit/oauth-app",
    "@octokit/oauth-methods",
    "@octokit/auth-oauth-app",
    "@octokit/auth-oauth-user",
    "arctic",
    "grant",
    // REVIEW-HP-034 m1.
    "better-auth",
    "@better-auth/*",
    "@cloudflare/workers-oauth-provider",
  ]),
];

export function matchRule(name: string, rulesList: readonly Rule[] = FORBIDDEN): Rule | undefined {
  return rulesList.find((r) =>
    r.pattern.endsWith("/*") || r.pattern.endsWith("-*")
      ? name.startsWith(r.pattern.slice(0, -1))
      : name === r.pattern,
  );
}

export interface Finding {
  name: string;
  version?: string | undefined;
  /** From the web package to the offending package, e.g. ["@dokyeong/web", "x", "pg"]. */
  path: string[];
  rule: Rule;
  via: "manifest" | "tree";
}

const DEP_FIELDS = [
  "dependencies",
  "devDependencies",
  "optionalDependencies",
  "peerDependencies",
] as const;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => v !== null && typeof v === "object" && !Array.isArray(v);

/** Declared dependencies of `apps/web/package.json`. */
export function checkManifest(manifest: unknown): Finding[] {
  if (!isObj(manifest)) throw new TypeError("package.json must be a JSON object");
  const self = typeof manifest.name === "string" ? manifest.name : "apps/web";
  const out: Finding[] = [];
  for (const field of DEP_FIELDS) {
    const deps = manifest[field];
    if (!isObj(deps)) continue;
    for (const [name, range] of Object.entries(deps)) {
      const rule = matchRule(name);
      if (rule)
        out.push({ name, version: String(range), path: [self, name], rule, via: "manifest" });
    }
  }
  return out;
}

/** Installed tree from `pnpm list --json --depth Infinity` (array with one entry per project). */
export function checkTree(list: unknown, project = "@dokyeong/web"): Finding[] {
  if (!Array.isArray(list)) throw new TypeError("pnpm list output must be a JSON array");
  const root = list.find((p) => isObj(p) && p.name === project);
  if (!isObj(root)) throw new Error(`${project} not found in pnpm list output`);
  const out: Finding[] = [];
  const seen = new Set<string>();
  const walk = (deps: unknown, path: string[]) => {
    if (!isObj(deps)) return;
    for (const [name, node] of Object.entries(deps)) {
      const version = isObj(node) && typeof node.version === "string" ? node.version : undefined;
      const here = [...path, name];
      const rule = matchRule(name);
      const key = `${name}@${version ?? "?"}`;
      if (rule && !seen.has(key)) {
        seen.add(key);
        out.push({ name, version, path: here, rule, via: "tree" });
      }
      // Cycles are not possible in pnpm list output, but bound the depth anyway.
      if (isObj(node) && here.length < 64) walk(node.dependencies, here);
    }
  };
  for (const field of ["dependencies", "devDependencies", "optionalDependencies"])
    walk(root[field], [project]);
  return out;
}

export function format(f: Finding): string {
  return `${f.name}${f.version ? `@${f.version}` : ""} [${f.rule.category}, rule ${f.rule.pattern} (${f.rule.source})] via ${f.via}: ${f.path.join(" > ")}`;
}

function main(argv: string[]): number {
  const repo = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
  try {
    const manifest = JSON.parse(readFileSync(join(repo, "apps", "web", "package.json"), "utf8"));
    const listText = argv[0]
      ? readFileSync(argv[0], "utf8")
      : execFileSync(
          "pnpm",
          ["list", "--filter", "@dokyeong/web", "--json", "--depth", "Infinity"],
          { cwd: repo, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
        );
    const findings = [...checkManifest(manifest), ...checkTree(JSON.parse(listText))];
    if (findings.length > 0) {
      console.error(
        `[web-deps] FAIL: ${findings.length} forbidden dependency(ies) in apps/web (ADR-0006 E2)`,
      );
      for (const f of findings) console.error(`  - ${format(f)}`);
      return 1;
    }
    console.log(`[web-deps] ok: no DB driver / ORM / KMS SDK / OAuth token library in apps/web`);
    return 0;
  } catch (err) {
    console.error(`[web-deps] FAIL: ${(err as Error).message}`);
    return 1;
  }
}

if (isMain(import.meta.url)) process.exit(main(process.argv.slice(2)));
