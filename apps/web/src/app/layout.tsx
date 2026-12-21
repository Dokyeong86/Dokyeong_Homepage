import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "@dokyeong/design-tokens/tokens.css";
import "../fonts/pretendard/pretendardvariable-dynamic-subset.css";
import "../fonts/site/faces.css";
import "../fonts/site/stack.css";
import "../styles/base.css";
import { preloadFont } from "../fonts/site/preload.ts";
import { SITE_NAME, SITE_URL } from "../site/config.ts";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: SITE_NAME,
  applicationName: SITE_NAME,
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

/**
 * Root layout: tokens (single source, packages/design-tokens) + base styles. Themes are applied by
 * the (quest) and (instrument) route-group layouts via `data-theme` (design system README §4.2).
 * Fonts (HP-035, FONT-LOADING.md): the site subsets in public/fonts (faces.css, generated) come
 * first in the stacks (stack.css); F1 is preloaded on every page. The vendored Pretendard dynamic
 * subset stays declared only as a safety net for characters outside the site subset.
 */
export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  preloadFont("F1");
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  );
}
