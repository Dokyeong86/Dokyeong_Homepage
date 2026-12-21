/**
 * `node scripts/ci/check-npm-licenses.ts [licenses.json]` — npm license allowlist (HP-020 C-11,
 * BASELINE SEC-02). Reads `pnpm licenses list --json` (run after `pnpm install`) or a saved copy of
 * its output, and fails on any package whose license is neither allowed nor a named exception.
 * Changing ALLOWED or EXCEPTIONS needs an Architect-reviewed MR.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { isMain } from "./lib.ts";

export const ALLOWED: ReadonlySet<string> = new Set([
  "MIT",
  "Apache-2.0",
  "ISC",
  "BSD-2-Clause",
  "BSD-3-Clause",
  "0BSD",
  "BlueOak-1.0.0",
  "CC0-1.0",
  "Unicode-3.0",
  "Zlib",
]);

/** Package-specific exceptions: license → exact package names (or `prefix*`), each with a reason. */
export const EXCEPTIONS: Readonly<Record<string, readonly { name: string; reason: string }[]>> = {
  "MPL-2.0": [
    { name: "axe-core", reason: "accessibility test engine, e2e tests only (not shipped)" },
    { name: "@axe-core/playwright", reason: "accessibility test adapter, e2e tests only" },
  ],
  "OFL-1.1": [
    { name: "@fontsource-variable/jetbrains-mono", reason: "self-hosted web font (OFL allows)" },
    { name: "@fontsource/barlow-condensed", reason: "self-hosted web font (OFL allows)" },
  ],
  "CC-BY-4.0": [{ name: "caniuse-lite", reason: "browser data used at build time only" }],
  "LGPL-3.0-or-later": [
    {
      name: "@img/sharp-libvips-*",
      reason:
        "optional native dependency of Next.js image tooling; not part of the static export output (legal assessment: 확인 필요)",
    },
  ],
};

export interface PackageLicense {
  name: string;
  version: string;
  license: string;
}

/** Flattens `pnpm licenses list --json` ({ [license]: [{ name, versions, license }] }). */
export function flattenPnpmLicenses(json: unknown): PackageLicense[] {
  if (json === null || typeof json !== "object" || Array.isArray(json))
    throw new Error("unexpected `pnpm licenses list --json` output (not an object)");
  const out: PackageLicense[] = [];
  for (const [group, pkgs] of Object.entries(json as Record<string, unknown>)) {
    if (!Array.isArray(pkgs)) throw new Error(`unexpected entry for license group ${group}`);
    for (const p of pkgs as { name?: unknown; versions?: unknown; license?: unknown }[]) {
      const name = typeof p.name === "string" ? p.name : "<unknown>";
      const license = typeof p.license === "string" && p.license !== "" ? p.license : group;
      const versions = Array.isArray(p.versions) ? (p.versions as string[]) : ["?"];
      for (const version of versions) out.push({ name, version, license });
    }
  }
  return out;
}

const nameMatches = (pattern: string, name: string) =>
  pattern.endsWith("*") ? name.startsWith(pattern.slice(0, -1)) : pattern === name;

/** One SPDX id (no operators) for one package. */
function idAllowed(id: string, name: string): boolean {
  if (ALLOWED.has(id)) return true;
  return (EXCEPTIONS[id] ?? []).some((e) => nameMatches(e.name, name));
}

/**
 * Minimal SPDX expression check: `A OR B` passes if any side passes, `A AND B` if all do.
 * Parentheses are only stripped at the edges; nested mixed expressions fail closed.
 */
export function licenseAllowed(expression: string, name: string): boolean {
  const expr = expression
    .trim()
    .replace(/^\((.*)\)$/, "$1")
    .trim();
  if (expr === "" || /^(unknown|unlicensed|see license in)/i.test(expr)) return false;
  if (/[()]/.test(expr)) return false;
  if (/\sOR\s/.test(expr)) return expr.split(/\s+OR\s+/).some((p) => licenseAllowed(p, name));
  if (/\sAND\s/.test(expr)) return expr.split(/\s+AND\s+/).every((p) => licenseAllowed(p, name));
  return idAllowed(expr, name);
}

export function checkLicenses(pkgs: readonly PackageLicense[]): PackageLicense[] {
  return pkgs.filter((p) => !licenseAllowed(p.license, p.name));
}

function main(argv: string[]): number {
  let raw: string;
  try {
    raw = argv[0]
      ? readFileSync(argv[0], "utf8")
      : execFileSync("pnpm", ["licenses", "list", "--json"], {
          encoding: "utf8",
          maxBuffer: 64 * 1024 * 1024,
        });
  } catch (err) {
    console.error(`[licenses] FAIL: could not read license list: ${(err as Error).message}`);
    return 1;
  }
  let pkgs: PackageLicense[];
  try {
    pkgs = flattenPnpmLicenses(JSON.parse(raw));
  } catch (err) {
    console.error(`[licenses] FAIL: ${(err as Error).message}`);
    return 1;
  }
  const denied = checkLicenses(pkgs);
  const byLicense = new Map<string, number>();
  for (const p of pkgs) byLicense.set(p.license, (byLicense.get(p.license) ?? 0) + 1);
  console.log(
    `[licenses] ${pkgs.length} package versions: ${[...byLicense]
      .sort((a, b) => b[1] - a[1])
      .map(([l, n]) => `${l} ${n}`)
      .join(", ")}`,
  );
  if (denied.length > 0) {
    console.error(`[licenses] FAIL: ${denied.length} package(s) with a license not allowed:`);
    for (const p of denied) console.error(`  - ${p.name}@${p.version}: ${p.license}`);
    return 1;
  }
  console.log("[licenses] ok");
  return 0;
}

if (isMain(import.meta.url)) process.exit(main(process.argv.slice(2)));
