import { notFound } from "next/navigation";
import {
  DraftChip,
  MetricList,
  OrgName,
  periodText,
  progressLabel,
} from "../../../../components/QuestParts.tsx";
import { Picture } from "../../../../components/Picture.tsx";
import { QuestShell } from "../../../../components/QuestShell.tsx";
import { Txt } from "../../../../components/Txt.tsx";
import { assetById, visibleQuests } from "../../../../content/derive.ts";
import { getContent } from "../../../../site/content.ts";
import { pageMetadata, plain } from "../../../../site/metadata.ts";

export const dynamicParams = false;

/** One page per published quest; drafts only in preview builds (AC-062). */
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
  return pageMetadata({
    title: plain(`${quest.title} — Quest`),
    description: plain(quest.summary),
    path: `/quests/${quest.slug}`,
  });
}

export default async function QuestPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const content = getContent();
  const quest = findQuest(slug);
  if (!quest) notFound();
  const skills = quest.skills
    .map((id) => content.skills.skills.find((s) => s.id === id))
    .filter((s) => s !== undefined);
  const cover = quest.cover ? assetById(content, quest.cover) : undefined;
  return (
    <QuestShell quickViewHref={`/cv/work/${quest.slug}`} current="quests">
      <article className="q-page q-page--narrow quest-detail">
        <header className="q-page__head">
          <p className="q-eyebrow">
            <a href="/quests" lang="en">
              Quest journal
            </a>{" "}
            · <span lang="en">{quest.type === "main" ? "Main quest" : "Side quest"}</span> ·{" "}
            {progressLabel(quest)} <DraftChip quest={quest} />
          </p>
          <h1 className="q-title q-title--detail">
            <Txt>{quest.title}</Txt>
          </h1>
          <p className="quest-detail__summary">
            <Txt>{quest.summary}</Txt>
          </p>
          <dl className="q-dl q-dl--inline">
            <div>
              <dt>기간</dt>
              <dd>{periodText(quest.period)}</dd>
            </div>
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
        </header>
        {cover ? (
          <figure className="quest-detail__cover">
            <Picture asset={cover} sizes="(max-width: 1023px) 100vw, 800px" />
            <figcaption>{cover.label}</figcaption>
          </figure>
        ) : null}
        <section aria-labelledby="objective-heading" className="ocr-section">
          <h2 id="objective-heading">
            목표 <span lang="en">· Objective</span>
          </h2>
          <p>
            <Txt>{quest.objective}</Txt>
          </p>
        </section>
        <section aria-labelledby="choice-heading" className="ocr-section">
          <h2 id="choice-heading">
            선택 <span lang="en">· Choice</span>
          </h2>
          <p>
            <Txt>{quest.choice}</Txt>
          </p>
        </section>
        <section aria-labelledby="reward-heading" className="ocr-section">
          <h2 id="reward-heading">
            보상 <span lang="en">· Reward</span>
          </h2>
          {quest.reward.metrics.length > 0 ? <MetricList metrics={quest.reward.metrics} /> : null}
          {quest.reward.outcome ? (
            <p>
              <Txt>{quest.reward.outcome}</Txt>
            </p>
          ) : null}
        </section>
        <section aria-labelledby="skills-heading" className="ocr-section">
          <h2 id="skills-heading">이 퀘스트가 근거인 스킬</h2>
          <ul className="skill-links">
            {skills.map((skill) => (
              <li key={skill.id}>
                <a href={`/character#skill-${skill.id}`}>
                  <Txt>{skill.label}</Txt>
                </a>
              </li>
            ))}
          </ul>
          {quest.status === "draft" ? (
            <p className="q-note">draft 퀘스트는 스킬 해금 근거로 계산되지 않습니다.</p>
          ) : null}
        </section>
        {quest.body.length > 0 ? (
          <section aria-labelledby="log-heading" className="ocr-section">
            <h2 id="log-heading">기록</h2>
            {quest.body.map((paragraph, i) => (
              <p key={i}>
                <Txt>{paragraph}</Txt>
              </p>
            ))}
          </section>
        ) : null}
      </article>
    </QuestShell>
  );
}
