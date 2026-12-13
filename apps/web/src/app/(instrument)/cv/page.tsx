import { InstrumentShell } from "../../../components/InstrumentShell.tsx";
import { JsonLd, personLd } from "../../../components/JsonLd.tsx";
import {
  DraftChip,
  MetricList,
  OrgName,
  periodText,
  progressLabel,
} from "../../../components/QuestParts.tsx";
import { Txt } from "../../../components/Txt.tsx";
import {
  mainQuestProgress,
  questJournal,
  skillTree,
  visibleWriting,
} from "../../../content/derive.ts";
import { SITE_URL } from "../../../site/config.ts";
import { getContent } from "../../../site/content.ts";
import { pageMetadata, plain } from "../../../site/metadata.ts";

export function generateMetadata() {
  const { profile } = getContent();
  return pageMetadata({
    title: `${profile.name} — 빠른 보기(이력·사례·연락)`,
    description: plain(`${profile.class} — ${profile.tagline}`),
    path: "/cv",
  });
}

const PHASE_STATUS = { done: "완료", active: "진행 중", locked: "예정" } as const;

/**
 * Quick view (Instrument, SPEC-001 §4.8): the same content source as the Quest pages, no game
 * vocabulary or decoration. Anchors #skills #work #building #contact (AC-073).
 */
export default function QuickViewPage() {
  const content = getContent();
  const { profile, party, mainQuest } = content;
  const journal = questJournal(content.quests, content.mode);
  const work = journal.main ? [journal.main, ...journal.side] : journal.side;
  const tree = skillTree(content);
  const writing = visibleWriting(content.writing, content.mode);
  const progress = mainQuestProgress(mainQuest);
  return (
    <InstrumentShell gameHref="/" current="work">
      <JsonLd data={personLd(profile, `${SITE_URL}/cv`)} />
      <section id="intro" className="i-section i-intro" aria-labelledby="cv-name">
        <p className="tick">01 · 소개</p>
        <h1 id="cv-name" className="i-display">
          <Txt>{profile.name}</Txt>
        </h1>
        <p className="i-role">
          <Txt>{profile.class}</Txt> · <Txt>{profile.faction.label}</Txt>
        </p>
        <p className="i-lead">
          <Txt>{profile.tagline}</Txt>
        </p>
        <p className="i-body">
          <Txt>{profile.summary}</Txt>
        </p>
        <ul className="i-actions">
          <li>
            <a className="i-button i-button--primary" href="#work">
              사례 보기
            </a>
          </li>
          <li>
            <a className="i-button" href="#contact">
              연락하기
            </a>
          </li>
          {profile.contact.channels.map((channel) => (
            <li key={channel.url}>
              <a className="i-link" href={channel.url}>
                <Txt>{channel.label}</Txt>
              </a>
            </li>
          ))}
        </ul>
      </section>

      <section id="career" className="i-section" aria-labelledby="career-heading">
        <p className="tick">02 · 경력</p>
        <h2 id="career-heading" className="i-h2">
          경력
        </h2>
        <ol className="ruler">
          {profile.career.map((entry, i) => (
            <li key={i} className="ruler__item">
              <span className="tick">
                {entry.start} – {entry.end ?? "현재"}
              </span>
              <span className="ruler__role">
                <Txt>{entry.role}</Txt>
              </span>
              <span className="ruler__org">
                <OrgName org={entry.org} />
              </span>
            </li>
          ))}
        </ol>
      </section>

      <section id="skills" className="i-section" aria-labelledby="skills-heading">
        <p className="tick">03 · 스킬과 근거</p>
        <h2 id="skills-heading" className="i-h2">
          스킬
        </h2>
        <p className="i-note">
          스킬마다 근거가 되는 공개 사례 수를 적습니다. 근거가 없는 스킬은 &ldquo;근거
          대기&rdquo;입니다.
        </p>
        <div className="i-columns">
          {tree.map(({ branch, skills }) => (
            <section key={branch.id} aria-labelledby={`cv-branch-${branch.id}`}>
              <h3 id={`cv-branch-${branch.id}`} className="i-h3">
                <Txt>{branch.label}</Txt>
              </h3>
              <ul className="i-skills">
                {skills.map(({ skill, unlocked, evidence }) => (
                  <li key={skill.id}>
                    <span className="i-skills__label">
                      <Txt>{skill.label}</Txt>
                    </span>{" "}
                    —{" "}
                    {unlocked ? (
                      <span>
                        근거 {evidence.length}건:{" "}
                        {evidence.map((quest, i) => (
                          <span key={quest.slug}>
                            {i > 0 ? ", " : ""}
                            <a href={`/cv/work/${quest.slug}`}>
                              <Txt>{quest.title}</Txt>
                            </a>
                          </span>
                        ))}
                      </span>
                    ) : (
                      <span className="i-muted">근거 대기</span>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </section>

      <section id="work" className="i-section" aria-labelledby="work-heading">
        <p className="tick">04 · 사례</p>
        <h2 id="work-heading" className="i-h2">
          사례
        </h2>
        {work.map((quest) => (
          <article key={quest.slug} className="specimen" aria-labelledby={`work-${quest.slug}`}>
            <div className="specimen__head">
              <p className="tick">
                {periodText(quest.period)} · {progressLabel(quest)} · <OrgName org={quest.org} />{" "}
                <DraftChip quest={quest} />
              </p>
              <h3 id={`work-${quest.slug}`} className="i-h3">
                <a href={`/cv/work/${quest.slug}`}>
                  <Txt>{quest.title}</Txt>
                </a>
              </h3>
            </div>
            <dl className="specimen__grid">
              <div>
                <dt className="tick">문제</dt>
                <dd>
                  <Txt>{quest.objective}</Txt>
                </dd>
              </div>
              <div>
                <dt className="tick">판단</dt>
                <dd>
                  <Txt>{quest.choice}</Txt>
                </dd>
              </div>
              <div>
                <dt className="tick">측정</dt>
                <dd>
                  {quest.reward.metrics.length > 0 ? (
                    <MetricList metrics={quest.reward.metrics} />
                  ) : null}
                  {quest.reward.outcome ? <Txt>{quest.reward.outcome}</Txt> : null}
                </dd>
              </div>
            </dl>
          </article>
        ))}
      </section>

      <section id="building" className="i-section" aria-labelledby="building-heading">
        <p className="tick">05 · 지금 만드는 것</p>
        <h2 id="building-heading" className="i-h2">
          <Txt>{mainQuest.title}</Txt>
        </h2>
        <p className="i-note">
          진행 단계: {progress.text} · 시작 {mainQuest.startedAt}. 사람 한 명과 AI 에이전트{" "}
          {party.length}종이 함께 만듭니다.
        </p>
        <ol className="i-phases">
          {mainQuest.phases.map((phase) => (
            <li key={phase.id}>
              <span className="tick">{phase.id}</span> <span lang="en">{phase.label}</span> —{" "}
              {PHASE_STATUS[phase.status]}
            </li>
          ))}
        </ol>
        <h3 className="i-h3">만드는 사람들</h3>
        <ul className="i-list">
          <li>
            <Txt>{profile.name}</Txt> — Owner(방향 설정과 최종 결정)
          </li>
          {party.map((agent) => (
            <li key={agent.id}>
              {agent.role}: {agent.description}
            </li>
          ))}
        </ul>
      </section>

      {writing.length > 0 ? (
        <section id="writing" className="i-section" aria-labelledby="writing-heading">
          <p className="tick">06 · 최근 글</p>
          <h2 id="writing-heading" className="i-h2">
            최근 글
          </h2>
          <ul className="i-list">
            {writing.slice(0, 3).map((post) => (
              <li key={post.slug}>
                <a href="/writing">
                  <Txt>{post.title}</Txt>
                </a>{" "}
                <time dateTime={post.publishedAt}>{post.publishedAt}</time>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section id="contact" className="i-section" aria-labelledby="contact-heading">
        <p className="tick">연락</p>
        <h2 id="contact-heading" className="i-h2">
          연락
        </h2>
        <ul className="i-list">
          {profile.contact.channels.map((channel) => (
            <li key={channel.url}>
              <a href={channel.url}>
                <Txt>{channel.label}</Txt>
              </a>
            </li>
          ))}
        </ul>
      </section>
    </InstrumentShell>
  );
}
