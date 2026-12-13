import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "@dokyeong/design-tokens/tokens.css";
import "../fonts/pretendard/pretendardvariable-dynamic-subset.css";
import "@fontsource-variable/jetbrains-mono/wght.css";
import "../styles/base.css";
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
 * Pretendard Variable (token font stack, first family) is self-hosted from the vendored dynamic
 * subset: the browser fetches only the woff2 files whose unicode-range covers the page's text
 * (src/fonts/pretendard, docs/dev/HP-103a.md Round 2).
 */
export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  );
}
