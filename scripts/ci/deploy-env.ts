/**
 * `node scripts/ci/deploy-env.ts <wrangler-output.json> [deploy|version-upload]` — prints
 * `CF_VERSION_ID=<id>` and appends it to `$GITHUB_OUTPUT` when set (step output of the deploy job;
 * HP-020 C-7 / HP-036: deployment ↔ commit ↔ Cloudflare version correlation). Input is wrangler's WRANGLER_OUTPUT_FILE_PATH file (one JSON object per
 * line). The deploy has already happened when this runs, so a missing ID only warns (stderr) and
 * prints `CF_VERSION_ID=unknown`.
 */
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { isMain } from "./lib.ts";

const VERSION_ID = /^[A-Za-z0-9-]{1,64}$/;

export function versionIdFrom(ndjson: string, type = "deploy"): string | undefined {
  let found: string | undefined;
  for (const line of ndjson.split(/\r?\n/)) {
    if (line.trim() === "") continue;
    try {
      const entry = JSON.parse(line) as { type?: unknown; version_id?: unknown };
      if (
        entry.type === type &&
        typeof entry.version_id === "string" &&
        VERSION_ID.test(entry.version_id)
      )
        found = entry.version_id;
    } catch {
      // Ignore non-JSON lines; wrangler writes one JSON object per line.
    }
  }
  return found;
}

function main(argv: string[]): number {
  const [file, type = "deploy"] = argv;
  const id = file && existsSync(file) ? versionIdFrom(readFileSync(file, "utf8"), type) : undefined;
  if (!id) console.error(`[deploy-env] WARN no ${type} version_id in ${file ?? "<none>"}`);
  const line = `CF_VERSION_ID=${id ?? "unknown"}`;
  console.log(line);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `${line}\n`);
  return 0;
}

if (isMain(import.meta.url)) process.exit(main(process.argv.slice(2)));
