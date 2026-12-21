/**
 * Content model for the public home (SPEC-001 §5). Content lives in apps/web/content/*.yaml and is
 * validated at build time (src/content/validate.ts). There is deliberately no manual "skill state"
 * field anywhere: skill unlock state is derived from published quests (SPEC-001 §4.5).
 */

/** production = strict (deploy). preview = placeholders (`{{TBD: …}}`) and drafts allowed, noindex. */
export type BuildMode = "production" | "preview";

export type Display = "public" | "anonymized";

export interface Org {
  name: string;
  display: Display;
}

export interface CareerEntry {
  start: string;
  end: string | null;
  role: string;
  org: Org;
  summary?: string;
}

export type ChannelKind = "email" | "github" | "linkedin" | "form" | "other";

export interface ContactChannel {
  kind: ChannelKind;
  label: string;
  url: string;
}

export interface Profile {
  name: string;
  nameLatin?: string;
  class: string;
  faction: { label: string; display: Display };
  tagline: string;
  summary: string;
  level?: { value: string; basis: string };
  base?: string;
  avatar: string;
  career: CareerEntry[];
  contact: { channels: ContactChannel[] };
}

export interface Branch {
  id: string;
  label: string;
  order: number;
}

export interface Skill {
  id: string;
  branch: string;
  label: string;
  description: string;
  order: number;
}

export interface SkillsFile {
  branches: Branch[];
  skills: Skill[];
}

export type QuestStatus = "draft" | "published";

export interface Metric {
  label: string;
  value: string;
  unit?: string;
  period: string;
  source: string;
}

export interface Quest {
  slug: string;
  file: string;
  title: string;
  summary: string;
  type: "main" | "side";
  status: QuestStatus;
  progress: "in-progress" | "cleared";
  period: { start: string; end: string | null };
  role: string;
  org: Org;
  skills: string[];
  objective: string;
  choice: string;
  reward: { metrics: Metric[]; outcome?: string };
  cover?: string;
  featured: boolean;
  clearance: { status: "approved" | "pending"; by: "owner"; date: string };
  locale: "ko" | "en";
  body: string[];
}

export interface Writing {
  slug: string;
  file: string;
  title: string;
  summary: string;
  publishedAt: string;
  updatedAt?: string;
  tags: string[];
  status: QuestStatus;
  locale: "ko" | "en";
  canonicalUrl?: string;
  body: string[];
}

export interface Agent {
  id: string;
  className: string;
  role: string;
  animal: string;
  asset: string;
  description: string;
  abilities: string[];
  passive: string;
}

export type PhaseStatus = "done" | "active" | "locked";

export interface MainQuest {
  title: string;
  startedAt: string;
  phases: { id: string; label: string; status: PhaseStatus }[];
}

export type AssetKind = "self-generated" | "owner-provided" | "product-screenshot" | "licensed";

export interface ImageFile {
  /** Path relative to the manifest `sourceDir`. */
  source: string;
  /** Public URL under /assets/. */
  url: string;
  format: "avif" | "webp" | "jpg" | "png";
  width: number;
}

export interface Asset {
  id: string;
  kind: AssetKind;
  label: string;
  alt: string;
  decorative: boolean;
  method?: string;
  license?: string;
  sourceUrl?: string;
  clearance?: { status: "approved" | "pending"; by: "owner"; date: string };
  provenanceDoc?: string;
  /** Intrinsic size of the largest variant (used for width/height attributes, CLS). */
  width: number;
  height: number;
  files: ImageFile[];
}

export interface AssetManifest {
  sourceDir: string;
  publicPrefix: string;
  assets: Asset[];
}

export interface Content {
  mode: BuildMode;
  profile: Profile;
  skills: SkillsFile;
  party: Agent[];
  mainQuest: MainQuest;
  assets: AssetManifest;
  quests: Quest[];
  writing: Writing[];
}

/** One raw YAML document with the path it came from (relative, for error messages). */
export interface RawFile {
  file: string;
  data: unknown;
}

export interface RawContent {
  profile: RawFile;
  skills: RawFile;
  party: RawFile;
  mainQuest: RawFile;
  assets: RawFile;
  quests: RawFile[];
  writing: RawFile[];
}

/** AC-101: every error names file, field path, expected value and actual value. */
export interface ContentIssue {
  rule: string;
  file: string;
  path: string;
  expected: string;
  actual: string;
}
