/** Hydrates the statically rendered gallery page (same props as the build: theme + hash). */
import { createElement as h } from "react";
import { hydrateRoot } from "react-dom/client";
import { GalleryPage, type GalleryTheme } from "./page.ts";

const root = document.getElementById("root");
if (root) {
  const theme = (root.dataset.gallery ?? "instrument-light") as GalleryTheme;
  hydrateRoot(root, h(GalleryPage, { theme, tokensHash: root.dataset.hash ?? "" }));
}
