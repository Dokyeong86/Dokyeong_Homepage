import type { MetadataRoute } from "next";
import { SITE_URL } from "../site/config.ts";
import { getContent } from "../site/content.ts";

export const dynamic = "force-static";

/** AC-131: robots points at the sitemap; preview builds disallow everything (AC-109). */
export default function robots(): MetadataRoute.Robots {
  const preview = getContent().mode === "preview";
  return {
    rules: preview
      ? { userAgent: "*", disallow: "/" }
      : { userAgent: "*", allow: "/", disallow: ["/login"] },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
