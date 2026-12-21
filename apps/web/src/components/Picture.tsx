import { preload } from "react-dom";
import { fallbackSrc, srcSet } from "../content/derive.ts";
import type { Asset } from "../content/types.ts";

interface PictureProps {
  asset: Asset;
  /** Overrides the manifest alt (e.g. AC-052 agent format). Decorative assets always get alt="". */
  alt?: string;
  sizes: string;
  className?: string;
  /** LCP image: eager + fetchpriority=high. Everything else is lazy (AC-123)… */
  priority?: boolean;
  /**
   * …unless it is visible in the first screen (the title-screen otter): eager, and also
   * fetchpriority=high. HP-035 P4: Chromium reports the otter, not the full-viewport key art, as
   * the LCP element (PERF-HP-108 §3.1), and at low priority it finished behind fonts and JS
   * (slow4g 390: LCP 3.5 s low vs 2.3 s high; the key art is preloaded separately). Supersedes
   * the `low` of REVIEW-HP-103a F-10 — Design confirmation requested in the HP-035 handoff.
   */
  firstScreen?: boolean;
}

/** `<picture>` AVIF → WebP with explicit width/height (no CLS). Same-origin files only. */
export function Picture({
  asset,
  alt,
  sizes,
  className,
  priority = false,
  firstScreen = false,
}: PictureProps) {
  const fetchPriority = priority || firstScreen ? "high" : undefined;
  return (
    <picture className={className}>
      <source type="image/avif" srcSet={srcSet(asset, "avif")} sizes={sizes} />
      <source type="image/webp" srcSet={srcSet(asset, "webp")} sizes={sizes} />
      <img
        src={fallbackSrc(asset, "webp")}
        alt={asset.decorative ? "" : (alt ?? asset.alt)}
        width={asset.width}
        height={asset.height}
        loading={priority || firstScreen ? "eager" : "lazy"}
        decoding="async"
        {...(fetchPriority ? { fetchPriority } : {})}
      />
    </picture>
  );
}

/** Art direction of the key art: the portrait composition on narrow portrait viewports. */
export const PORTRAIT_MEDIA = "(orientation: portrait) and (max-width: 1023px)";
/** Exact complement of PORTRAIT_MEDIA (media queries level 3 `not` applies to the whole query). */
export const WIDE_MEDIA = "not all and (orientation: portrait) and (max-width: 1023px)";

/**
 * Title-screen key art with art direction: the portrait composition on portrait viewports
 * narrower than the expanded breakpoint, the wide one otherwise (both native renders, HP-018).
 */
export function KeyArt({
  wide,
  portrait,
  className,
}: {
  wide: Asset;
  portrait: Asset;
  className?: string;
}) {
  const media = PORTRAIT_MEDIA;
  // P3 (HP-035, ADR-0010 §3): one AVIF preload per art-direction branch, so the LCP image request
  // starts while the HTML is parsed instead of after CSS/layout. The media queries are mutually
  // exclusive, so each viewport fetches exactly one file (the one the <picture> selects).
  for (const [asset, mq] of [
    [portrait, PORTRAIT_MEDIA],
    [wide, WIDE_MEDIA],
  ] as const) {
    preload(fallbackSrc(asset, "avif"), {
      as: "image",
      type: "image/avif",
      imageSrcSet: srcSet(asset, "avif"),
      imageSizes: "100vw",
      media: mq,
      fetchPriority: "high",
    });
  }
  return (
    <picture className={className}>
      <source
        media={media}
        type="image/avif"
        srcSet={srcSet(portrait, "avif")}
        sizes="100vw"
        width={portrait.width}
        height={portrait.height}
      />
      <source
        media={media}
        type="image/webp"
        srcSet={srcSet(portrait, "webp")}
        sizes="100vw"
        width={portrait.width}
        height={portrait.height}
      />
      <source type="image/avif" srcSet={srcSet(wide, "avif")} sizes="100vw" />
      <source type="image/webp" srcSet={srcSet(wide, "webp")} sizes="100vw" />
      <img
        src={fallbackSrc(wide, "webp")}
        alt={wide.alt}
        width={wide.width}
        height={wide.height}
        loading="eager"
        decoding="async"
        fetchPriority="high"
      />
    </picture>
  );
}
