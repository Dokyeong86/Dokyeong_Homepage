import { DraftChip, QuestCard } from "../../../components/QuestParts.tsx";
import { QuestShell } from "../../../components/QuestShell.tsx";
import { Txt } from "../../../components/Txt.tsx";
import { mainQuestProgress, questJournal } from "../../../content/derive.ts";
import { getContent } from "../../../site/content.ts";
import { pageMetadata } from "../../../site/metadata.ts";

export function generateMetadata() {
  return pageMetadata({
    title: "Quest Journal — 메인 퀘스트와 사례",
    description:
      "지금 만드는 플랫폼(메인 퀘스트)의 진행 단계와 사례(사이드 퀘스트)의 목표 · 선택 · 보상.",
    path: "/quests",
  });
}

const PHASE_STATUS = { done: "완료", active: "진행 중", locked: "잠김" } as const;

/** Quest Journal (SPEC-001 §4.7): main quest + side quests sorted by AC-060. */
export default function QuestsPage() {
  const content = getContent();
  const journal = questJournal(content.quests, content.mode);
  const progress = mainQuestProgress(content.mainQuest);
  return (
    <QuestShell quickViewHref="/cv#work" current="quests">
      <div className="q-page">
        <header className="q-page__head">
          <p className="q-eyebrow" lang="en">
            Quest journal
          </p>
          <h1 className="q-title" lang="en">
            Quests
          </h1>
          <p>목표 · 선택 · 보상(측정 결과). 수치에는 기간과 출처를 함께 적습니다.</p>
        </header>

        <section className="q-section" aria-labelledby="main-quest-heading">
          <h2 id="main-quest-heading" className="q-heading" lang="en">
            Main quest
          </h2>
          <article className="quest-main">
            <p className="q-eyebrow">
              <span lang="en">Main quest</span> · {progress.text} · 시작{" "}
              {content.mainQuest.startedAt}
            </p>
            <h3 className="quest-main__title">
              {journal.main ? (
                <a href={`/quests/${journal.main.slug}`}>
                  <Txt>{content.mainQuest.title}</Txt>
                </a>
              ) : (
                <Txt>{content.mainQuest.title}</Txt>
              )}{" "}
              {journal.main ? <DraftChip quest={journal.main} /> : null}
            </h3>
            <ol className="phases">
              {content.mainQuest.phases.map((phase) => (
                <li key={phase.id} className={`phase phase--${phase.status}`}>
                  <span className="phase__bar" aria-hidden="true" />
                  <span className="phase__id">{phase.id}</span> <span lang="en">{phase.label}</span>{" "}
                  · {PHASE_STATUS[phase.status]}
                </li>
              ))}
            </ol>
          </article>
        </section>

        <section className="q-section" aria-labelledby="side-quest-heading">
          <h2 id="side-quest-heading" className="q-heading" lang="en">
            Side quests
          </h2>
          {journal.side.length > 0 ? (
            <ul className="quest-grid">
              {journal.side.map((quest) => (
                <li key={quest.slug}>
                  <QuestCard quest={quest} content={content} />
                </li>
              ))}
            </ul>
          ) : (
            <p>공개된 사이드 퀘스트가 아직 없습니다.</p>
          )}
        </section>
      </div>
    </QuestShell>
  );
}
