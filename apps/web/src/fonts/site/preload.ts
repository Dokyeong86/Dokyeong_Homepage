import { preload } from "react-dom";
import manifest from "./manifest.json" with { type: "json" };

/** URL of a site font file (public/fonts, content-hashed name from manifest.json). */
export const fontUrl = (key: "F1" | "F2" | "F3" | "F4"): string =>
  `/fonts/${manifest.files[key].file}`;

/**
 * Preload a first-screen font (FONT-LOADING §2: F1 body everywhere, F2 title in the quest world).
 * Fonts are fetched in CORS mode even same-origin, so the preload must be `crossorigin` to be reused.
 */
export function preloadFont(key: "F1" | "F2"): void {
  preload(fontUrl(key), { as: "font", type: "font/woff2", crossOrigin: "anonymous" });
}
