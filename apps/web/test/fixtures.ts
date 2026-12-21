/**
 * In-memory content fixtures (AC-102). `validRaw()` is a complete, production-valid content set;
 * each failing test mutates one rule.
 */
import type { RawContent } from "../src/content/types.ts";

export const KNOWN_FILES = new Set([
  "docs/assets/web/char-owl-600.avif",
  "docs/assets/web/char-owl-600.webp",
  "docs/assets/web/char-otter-600.avif",
  "docs/assets/web/char-otter-600.webp",
  "docs/assets/og.jpg",
]);

export const fileExists = (path: string) => KNOWN_FILES.has(path);

function quest(slug: string, data: Record<string, unknown>) {
  return {
    file: `content/quests/${slug}.yaml`,
    data: {
      title: `퀘스트 ${slug}`,
      summary: "한 줄 요약",
      type: "side",
      status: "published",
      progress: "cleared",
      period: { start: "2023-01", end: "2023-12" },
      role: "PM",
      org: { name: "Acme Dental", display: "anonymized" },
      skills: ["sales"],
      objective: "문제",
      choice: "판단",
      reward: {
        metrics: [{ label: "수주", value: 3, unit: "건", period: "2023", source: "사내 보고서" }],
      },
      clearance: { status: "approved", by: "owner", date: "2026-12-13" },
      ...data,
    },
  };
}

export function validRaw(): RawContent {
  return {
    profile: {
      file: "content/profile.yaml",
      data: {
        name: "Dokyeong",
        class: "Product Strategist",
        faction: { label: "Dental AI Software", display: "anonymized" },
        tagline: "근거로 설계하고 측정으로 증명한다",
        summary: "요약",
        avatar: "char-otter",
        career: [
          {
            start: "2020-01",
            end: null,
            role: "PM",
            org: { name: "Secret Corp", display: "anonymized" },
          },
        ],
        contact: { channels: [{ kind: "email", label: "메일", url: "mailto:a@example.com" }] },
      },
    },
    skills: {
      file: "content/skills.yaml",
      data: {
        branches: [
          { id: "business", label: "Business", order: 1 },
          { id: "strategy", label: "Strategy", order: 2 },
        ],
        skills: [
          { id: "sales", branch: "business", label: "기술 영업", description: "설명", order: 1 },
          { id: "roadmap", branch: "strategy", label: "로드맵", description: "설명", order: 1 },
          { id: "research", branch: "strategy", label: "리서치", description: "설명", order: 2 },
        ],
      },
    },
    party: {
      file: "content/party.yaml",
      data: {
        agents: [
          {
            id: "pm",
            className: "Scribe",
            role: "PM Agent",
            animal: "부엉이",
            asset: "char-owl",
            description: "설명",
            abilities: ["a", "b", "c"],
            passive: "규칙",
          },
        ],
      },
    },
    mainQuest: {
      file: "content/main-quest.yaml",
      data: {
        title: "플랫폼",
        startedAt: "2026-12-12",
        phases: [
          { id: "P0", label: "Foundation", status: "done" },
          { id: "P1", label: "Portfolio", status: "active" },
          { id: "P2", label: "Accounts", status: "locked" },
        ],
      },
    },
    assets: {
      file: "content/assets.yaml",
      data: {
        sourceDir: "docs/assets",
        assets: [
          {
            id: "char-otter",
            kind: "self-generated",
            label: "Owner 아바타 · 가상 캐릭터",
            alt: "해달",
            width: 600,
            height: 750,
            responsive: { base: "web/char-otter", formats: ["avif", "webp"], widths: [600] },
          },
          {
            id: "char-owl",
            kind: "self-generated",
            label: "AI 에이전트 캐릭터",
            alt: "부엉이",
            width: 600,
            height: 750,
            responsive: { base: "web/char-owl", formats: ["avif", "webp"], widths: [600] },
          },
          {
            id: "og-default",
            kind: "self-generated",
            label: "OG",
            alt: "OG",
            width: 1200,
            height: 630,
            file: "og.jpg",
          },
        ],
      },
    },
    quests: [
      quest("main", {
        type: "main",
        progress: "in-progress",
        period: { start: "2026-12", end: null },
        skills: ["roadmap"],
      }),
      quest("side-a", {}),
    ],
    writing: [],
  };
}

export { quest };
