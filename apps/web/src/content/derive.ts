/**
 * Values computed from validated content at build time — never entered by hand (SPEC-001 AC-020,
 * AC-021, AC-040, AC-042, AC-060).
 */
import type {
  Asset,
  Branch,
  BuildMode,
  Content,
  MainQuest,
  Quest,
  Skill,
  Writing,
} from "./types.ts";

/** Quests that appear in the output: published only, plus drafts in preview mode. */
export function visibleQuests(quests: readonly Quest[], mode: BuildMode): Quest[] {
  return quests.filter((q) => q.status === "published" || mode === "preview");
}

export function visibleWriting(writing: readonly Writing[], mode: BuildMode): Writing[] {
  return writing
    .filter((w) => w.status === "published" || mode === "preview")
    .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt) || a.slug.localeCompare(b.slug));
}

export interface SkillState {
  skill: Skill;
  unlocked: boolean;
  /** Published quests that reference the skill (the evidence). Drafts never count (AC-042). */
  evidence: Quest[];
}

export interface BranchState {
  branch: Branch;
  skills: SkillState[];
}

/** AC-040: UNLOCKED iff at least one *published* quest references the skill. */
export function skillStates(skills: readonly Skill[], quests: readonly Quest[]): SkillState[] {
  const published = sortSideQuests(quests.filter((q) => q.status === "published"));
  return [...skills]
    .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id))
    .map((skill) => {
      const evidence = published.filter((q) => q.skills.includes(skill.id));
      return { skill, unlocked: evidence.length > 0, evidence };
    });
}

export function skillTree(content: Pick<Content, "skills" | "quests">): BranchState[] {
  const states = skillStates(content.skills.skills, content.quests);
  return [...content.skills.branches]
    .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id))
    .map((branch) => ({ branch, skills: states.filter((s) => s.skill.branch === branch.id) }));
}

/**
 * AC-060: featured first → in progress (`period.end: null`) → `period.end` descending.
 * Ties: later start first, then slug (stable output).
 */
export function sortSideQuests<T extends Pick<Quest, "featured" | "period" | "slug">>(
  quests: readonly T[],
): T[] {
  return [...quests].sort((a, b) => {
    if (a.featured !== b.featured) return a.featured ? -1 : 1;
    const aOpen = a.period.end === null;
    const bOpen = b.period.end === null;
    if (aOpen !== bOpen) return aOpen ? -1 : 1;
    const byEnd = (b.period.end ?? "").localeCompare(a.period.end ?? "");
    if (byEnd !== 0) return byEnd;
    return b.period.start.localeCompare(a.period.start) || a.slug.localeCompare(b.slug);
  });
}

export interface QuestJournal {
  main: Quest | undefined;
  side: Quest[];
}

export function questJournal(quests: readonly Quest[], mode: BuildMode): QuestJournal {
  const visible = visibleQuests(quests, mode);
  const mains = visible.filter((q) => q.type === "main");
  return {
    main: mains.find((q) => q.status === "published") ?? mains[0],
    side: sortSideQuests(visible.filter((q) => q.type === "side")),
  };
}

export interface Progress {
  current: number;
  max: number;
  label: string;
  /** Text shown to users (AC-020) — no percentage. Rendered uppercase by CSS (AC-005). */
  text: string;
  /** "메인 퀘스트 6단계 중 1단계: Foundation" — screen reader friendly. */
  spoken: string;
}

/** AC-020: progress comes only from main-quest.yaml phase states. */
export function mainQuestProgress(mainQuest: MainQuest): Progress {
  const phases = mainQuest.phases;
  const activeIndex = phases.findIndex((p) => p.status === "active");
  const lastDone = phases.reduce((acc, p, i) => (p.status === "done" ? i : acc), -1);
  const current = activeIndex >= 0 ? activeIndex : Math.max(lastDone, 0);
  const max = Math.max(phases.length - 1, 0);
  const label = phases[current]?.label ?? "";
  return {
    current,
    max,
    label,
    text: `Phase ${current} / ${max} · ${label}`,
    spoken: `메인 퀘스트 ${phases.length}단계 중 ${current + 1}번째 단계 진행 중: Phase ${current} ${label}`,
  };
}

/** AC-021: PARTY n = agents + Owner. */
export function partySize(agentCount: number): number {
  return agentCount + 1;
}

export interface Stamp {
  iso: string;
  text: string;
}

/** AC-021: build time in KST (UTC+9, no DST) for LAST SAVE / LAST DEPLOY. */
export function kstStamp(date: Date): Stamp {
  const kst = new Date(date.getTime() + 9 * 60 * 60 * 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  const text = `${kst.getUTCFullYear()}-${pad(kst.getUTCMonth() + 1)}-${pad(kst.getUTCDate())} ${pad(kst.getUTCHours())}:${pad(kst.getUTCMinutes())} KST`;
  const iso = `${kst.getUTCFullYear()}-${pad(kst.getUTCMonth() + 1)}-${pad(kst.getUTCDate())}T${pad(kst.getUTCHours())}:${pad(kst.getUTCMinutes())}+09:00`;
  return { iso, text };
}

export function assetById(content: Pick<Content, "assets">, id: string): Asset {
  const asset = content.assets.assets.find((a) => a.id === id);
  if (!asset) throw new Error(`asset not in manifest: ${id}`);
  return asset;
}

/** srcset for one format, widths ascending. */
export function srcSet(asset: Asset, format: string): string {
  return asset.files
    .filter((f) => f.format === format)
    .sort((a, b) => a.width - b.width)
    .map((f) => `${f.url} ${f.width}w`)
    .join(", ");
}

/** Smallest file of the last listed format — the `<img src>` fallback. */
export function fallbackSrc(asset: Asset, format: string): string {
  const files = asset.files.filter((f) => f.format === format).sort((a, b) => a.width - b.width);
  const file = files[Math.min(1, files.length - 1)] ?? asset.files[0];
  if (!file) throw new Error(`asset has no files: ${asset.id}`);
  return file.url;
}

/** Display text for an organisation: anonymized names never reach the output (AC-106). */
export function orgLabel(org: { name: string; display: "public" | "anonymized" }): string {
  return org.display === "public" ? org.name : "조직명 비공개";
}

/** Names that must not appear anywhere in out/ (AC-106). */
export function anonymizedNames(content: Pick<Content, "profile" | "quests">): string[] {
  const names = new Set<string>();
  for (const c of content.profile.career) if (c.org.display === "anonymized") names.add(c.org.name);
  for (const q of content.quests) if (q.org.display === "anonymized") names.add(q.org.name);
  return [...names].filter((n) => n.trim().length > 0);
}
