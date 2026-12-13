/**
 * Site-wide settings. The production domain is undecided (D-003): canonical/OG URLs use this
 * placeholder origin until then (SPEC-001 AC-130). Override with DK_SITE_URL at build time.
 * `.invalid` is reserved (RFC 2606) and never resolves, so nothing can be fetched from it.
 */
export const SITE_URL = (process.env.DK_SITE_URL ?? "https://dokyeong.invalid").replace(/\/+$/, "");

export const SITE_NAME = "Dokyeong";

/** The one localStorage key the site may use (AC-153): the motion preference. */
export const MOTION_STORAGE_KEY = "dk-motion";
