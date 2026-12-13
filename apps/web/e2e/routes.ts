import { readdirSync } from "node:fs";
import { join } from "node:path";
import { routeForFile } from "../scripts/headers.ts";

const outDir = join(process.cwd(), "out");

/** Every public HTML route of the current export (preview builds include drafts). */
export const ROUTES: string[] = readdirSync(outDir, { recursive: true, encoding: "utf8" })
  .map((f) => f.replace(/\\/g, "/"))
  .filter((f) => f.endsWith(".html") && f !== "404.html" && f !== "_not-found.html")
  .map(routeForFile)
  .sort();

/** SPEC-001 §3.1 "빠른 보기 대응" (Quest → Instrument) and the reverse links (AC-001). */
export function expectedToggle(route: string): string {
  if (route === "/") return "/cv";
  if (route === "/character") return "/cv#skills";
  if (route === "/party") return "/cv#building";
  if (route === "/quests") return "/cv#work";
  const quest = /^\/quests\/(.+)$/.exec(route);
  if (quest) return `/cv/work/${quest[1]}`;
  const work = /^\/cv\/work\/(.+)$/.exec(route);
  if (work) return `/quests/${work[1]}`;
  return "/";
}

export const QUEST_ROUTES = ROUTES.filter(
  (r) => r === "/" || /^\/(character|party|quests)(\/|$)/.test(r),
);
export const INSTRUMENT_ROUTES = ROUTES.filter((r) => !QUEST_ROUTES.includes(r));
