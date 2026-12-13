import { notFound } from "next/navigation";
import { InstrumentShell } from "../../../../../components/InstrumentShell.tsx";
import {
  DraftChip,
  MetricList,
  OrgName,
  periodText,
  progressLabel,
} from "../../../../../components/QuestParts.tsx";
import { Txt } from "../../../../../components/Txt.tsx";
import { visibleQuests } from "../../../../../content/derive.ts";
import { getContent } from "../../../../../site/content.ts";
import { pageMetadata, plain } from "../../../../../site/metadata.ts";

export const dynamicParams = false;

export function generateStaticParams() {
  const content = getContent();
  return visibleQuests(content.quests, content.mode).map((q) => ({ slug: q.slug }));
}

function findQuest(slug: string) {
  const content = getContent();
  return visibleQuests(content.quests, content.mode).find((q) => q.slug === slug);
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const quest = findQuest(slug);
  if (!quest) return {};
  // O-7 default: the Quest page is canonical for case pages (AC-132).
  return pageMetadata({
    title: plain(`${quest.title} — 사례(빠른 보기)`),
    description: plain(quest.summary),
    path: `/cv/work/${quest.slug}`,
    canonicalPath: `/quests/${quest.slug}`,
  });
}

/** Case page, Instrument form: 문제 → 판단 → 측정 (SPEC-001 §4.8). */
export default async function WorkPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const quest = findQuest(slug);
  if (!quest) notFound();
  const content = getContent();
  const skills = quest.skills
    .map((id) => content.skills.skills.find((s) => s.id === id))
    .filter((s) => s !== undefined);
  return (
    <InstrumentShell gameHref={`/quests/${quest.slug}`} current="work">
      <article className="i-section i-article">
        <p className="tick">
          <a href="/cv#work">사례</a> · {periodText(quest.period)} · {progressLabel(quest)}{" "}
          <DraftChip quest={quest} />
        </p>
        <h1 className="i-h1">
          <Txt>{quest.title}</Txt>
        </h1>
        <p className="i-lead">
          <Txt>{quest.summary}</Txt>
        </p>
        <dl className="i-meta">
          <div>
            <dt>역할</dt>
            <dd>
              <Txt>{quest.role}</Txt>
            </dd>
          </div>
          <div>
            <dt>조직</dt>
            <dd>
              <OrgName org={quest.org} />
            </dd>
          </div>
        </dl>
        <h2 className="i-h2">문제</h2>
        <p>
          <Txt>{quest.objective}</Txt>
        </p>
        <h2 className="i-h2">판단</h2>
        <p>
          <Txt>{quest.choice}</Txt>
        </p>
        <h2 className="i-h2">측정</h2>
        {quest.reward.metrics.length > 0 ? <MetricList metrics={quest.reward.metrics} /> : null}
        {quest.reward.outcome ? (
          <p>
            <Txt>{quest.reward.outcome}</Txt>
          </p>
        ) : null}
        <h2 className="i-h2">관련 스킬</h2>
        <ul className="i-list">
          {skills.map((skill) => (
            <li key={skill.id}>
              <a href="/cv#skills">
                <Txt>{skill.label}</Txt>
              </a>
            </li>
          ))}
        </ul>
        {quest.body.map((paragraph, i) => (
          <p key={i}>
            <Txt>{paragraph}</Txt>
          </p>
        ))}
      </article>
    </InstrumentShell>
  );
}
