/** Shared helpers for scripts/ci (HP-020). Node built-ins only. */
import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";

/** True when the module at `metaUrl` is the process entry point (`node scripts/ci/x.ts`). */
export function isMain(metaUrl: string): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    return realpathSync(entry) === realpathSync(fileURLToPath(metaUrl));
  } catch {
    return false;
  }
}

/** UTC calendar date `YYYY-MM-DD` of `d`. */
export const isoDate = (d: Date): string => d.toISOString().slice(0, 10);
