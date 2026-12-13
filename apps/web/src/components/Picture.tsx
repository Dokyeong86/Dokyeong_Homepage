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
   * …unless it is visible in the first screen but is not the LCP (e.g. the title-screen otter on
   * desktop): eager so it does not wait for layout, fetchpriority=low so the key art stays first.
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
  const fetchPriority = priority ? "high" : firstScreen ? "low" : undefined;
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
  const media = "(orientation: portrait) and (max-width: 1023px)";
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
