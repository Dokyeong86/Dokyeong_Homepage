import type { MetadataRoute } from "next";
import { visibleQuests, visibleWriting } from "../content/derive.ts";
import { SITE_URL } from "../site/config.ts";
import { getContent } from "../site/content.ts";

export const dynamic = "force-static";

/**
 * AC-131: indexable routes only — no /login, 404, /cv/work/* (canonical is /quests/*, AC-132) and,
 * with 0 published posts, no /writing (AC-080). Drafts never appear (AC-062).
 */
export default function sitemap(): MetadataRoute.Sitemap {
  const content = getContent();
  const published = visibleQuests(content.quests, "production");
  const hasWriting = visibleWriting(content.writing, "production").length > 0;
  const paths = [
    "/",
    "/character",
    "/party",
    "/quests",
    ...published.map((q) => `/quests/${q.slug}`),
    "/cv",
    ...(hasWriting ? ["/writing"] : []),
    "/contact",
    "/credits",
  ];
  return paths.map((path) => ({ url: `${SITE_URL}${path === "/" ? "" : path}` }));
}
