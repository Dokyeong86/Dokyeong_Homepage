/**
 * Build-time content access for pages (server components only — never import from a client
 * component: the loader reads the file system).
 */
import { kstStamp } from "../content/derive.ts";
import { buildModeFromEnv, loadContentOrThrow } from "../content/load.ts";
import type { Content } from "../content/types.ts";

let cached: Content | undefined;

export function getContent(): Content {
  cached ??= loadContentOrThrow(buildModeFromEnv());
  return cached;
}

/** Build time, computed once per build worker (AC-021: no manual LAST SAVE field). */
export const BUILD_STAMP = kstStamp(new Date());
