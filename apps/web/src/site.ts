export const SITE_TITLE = "Dokyeong — Phase 0";

const REPO = "https://github.com/Dokyeong86/Dokyeong_Homepage/blob/main";

export interface DocLink {
  label: string;
  href: string;
}

export const DOC_LINKS: readonly DocLink[] = [
  { label: "Vision", href: `${REPO}/docs/pm/VISION.md` },
  { label: "Roadmap", href: `${REPO}/docs/pm/ROADMAP.md` },
  { label: "Architecture decisions (ADR)", href: `${REPO}/docs/adr` },
  { label: "Security baseline", href: `${REPO}/docs/security/BASELINE.md` },
];
