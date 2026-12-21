import type { Metadata } from "next";
import { assetById } from "../content/derive.ts";
import { SITE_NAME, SITE_URL } from "./config.ts";
import { getContent } from "./content.ts";

interface PageMeta {
  title: string;
  description: string;
  /** Route path, e.g. "/quests". */
  path: string;
  /** Canonical path when it differs from `path` (O-7: case pages → /quests/[slug]). */
  canonicalPath?: string;
  noindex?: boolean;
}

/**
 * Per-route metadata (AC-130/131/132): unique title + description, canonical, OG 1200×630 static
 * image, twitter card. Preview builds are noindex everywhere (AC-109).
 */
export function pageMetadata({
  title,
  description,
  path,
  canonicalPath,
  noindex = false,
}: PageMeta): Metadata {
  const content = getContent();
  const og = assetById(content, "og-default");
  const ogFile = og.files[0];
  const hidden = noindex || content.mode === "preview";
  const url = `${SITE_URL}${canonicalPath ?? path}`;
  return {
    title,
    description,
    alternates: { canonical: url },
    robots: hidden ? { index: false, follow: false } : { index: true, follow: true },
    openGraph: {
      type: "website",
      siteName: SITE_NAME,
      locale: "ko_KR",
      title,
      description,
      url,
      images: ogFile
        ? [{ url: `${SITE_URL}${ogFile.url}`, width: og.width, height: og.height, alt: og.alt }]
        : [],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: ogFile ? [`${SITE_URL}${ogFile.url}`] : [],
    },
  };
}

/** Plain text for meta descriptions: placeholders are reduced to their label. */
export function plain(text: string): string {
  return text.replace(/\{\{\s*TBD:\s*([^}]*)\}\}/g, "[$1]");
}
