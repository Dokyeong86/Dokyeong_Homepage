import { OrgName } from "../../../components/QuestParts.tsx";
import { QuestShell } from "../../../components/QuestShell.tsx";
import { LangTxt, Txt } from "../../../components/Txt.tsx";
import { partySize, skillTree } from "../../../content/derive.ts";
import { getContent } from "../../../site/content.ts";
import { pageMetadata, plain } from "../../../site/metadata.ts";

export function generateMetadata() {
  const { profile } = getContent();
  return pageMetadata({
    title: `Character — ${profile.name}의 캐릭터 시트와 스킬 트리`,
    description: plain(
      `${profile.class} · 스킬은 공개된 사례(퀘스트)로만 해금됩니다. ${profile.summary}`,
    ).slice(0, 160),
    path: "/character",
  });
}

/**
 * Character sheet (SPEC-001 §4.5): profile as `dl` (AC-046), skill tree as heading + `ul` per
 * branch, state computed from published quests only (AC-040/042), evidence list that opens without
 * JS (`<details>`, AC-043), LOCKED nodes are plain text (AC-044), anchors `#skill-{id}` (AC-047).
 */
export default function CharacterPage() {
  const content = getContent();
  const { profile, party } = content;
  const tree = skillTree(content);
  return (
    <QuestShell quickViewHref="/cv#skills" current="character">
      <div className="q-page">
        <header className="q-page__head">
          <p className="q-eyebrow" lang="en">
            Character sheet
          </p>
          <h1 className="q-title" lang="en">
            Character
          </h1>
          <p>모든 스킬은 퀘스트(실제 사례)로 해금된다 — 근거 없는 스킬은 잠겨 있다.</p>
        </header>

        <div className="sheet">
          <section className="panel" aria-labelledby="profile-heading">
            <h2 id="profile-heading" className="panel__title" lang="en">
              Profile
            </h2>
            <dl className="q-dl">
              <div>
                <dt>이름</dt>
                <dd>
                  <LangTxt>{profile.name}</LangTxt>
                </dd>
              </div>
              <div>
                <dt lang="en">Class</dt>
                <dd>
                  <Txt>{profile.class}</Txt>
                </dd>
              </div>
              <div>
                <dt lang="en">Faction</dt>
                <dd>
                  <Txt>{profile.faction.label}</Txt>
                </dd>
              </div>
              {profile.level ? (
                <div>
                  <dt lang="en">Level</dt>
                  <dd>
                    <Txt>{profile.level.value}</Txt> (<Txt>{profile.level.basis}</Txt>)
                  </dd>
                </div>
              ) : null}
              {profile.base ? (
                <div>
                  <dt lang="en">Base</dt>
                  <dd>
                    <Txt>{profile.base}</Txt>
                  </dd>
                </div>
              ) : null}
              <div>
                <dt lang="en">Party</dt>
                <dd>
                  <span lang="en">Owner</span> + AI 에이전트 {party.length} (총{" "}
                  {partySize(party.length)})
                </dd>
              </div>
            </dl>
            <p className="panel__summary">
              <Txt>{profile.summary}</Txt>
            </p>
          </section>

          <section className="panel panel--wide" aria-labelledby="skills-heading">
            <h2 id="skills-heading" className="panel__title" lang="en">
              Skill tree
            </h2>
            <div className="skill-tree">
              {tree.map(({ branch, skills }) => (
                <section
                  key={branch.id}
                  className="skill-branch"
                  aria-labelledby={`branch-${branch.id}`}
                >
                  <h3 id={`branch-${branch.id}`} className="skill-branch__title">
                    <Txt>{branch.label}</Txt>
                  </h3>
                  <ul className="skill-list">
                    {skills.map(({ skill, unlocked, evidence }) => (
                      <li
                        key={skill.id}
                        id={`skill-${skill.id}`}
                        className={`skill skill--${unlocked ? "unlocked" : "locked"}`}
                      >
                        <span className="skill__node" aria-hidden="true" />
                        <span className="skill__label">
                          <Txt>{skill.label}</Txt>
                        </span>
                        <span
                          className="skill__state"
                          data-skill-state={unlocked ? "unlocked" : "locked"}
                        >
                          {unlocked ? (
                            <>
                              <span lang="en">Unlocked</span> · 근거 {evidence.length}
                            </>
                          ) : (
                            <>
                              <span lang="en">Locked</span> · 근거 대기
                            </>
                          )}
                        </span>
                        <span className="skill__desc">
                          <Txt>{skill.description}</Txt>
                        </span>
                        {unlocked ? (
                          <details className="skill__evidence">
                            <summary>근거 퀘스트 {evidence.length}건</summary>
                            <ul>
                              {evidence.map((quest) => (
                                <li key={quest.slug}>
                                  <a href={`/quests/${quest.slug}`}>
                                    <Txt>{quest.title}</Txt>
                                  </a>
                                </li>
                              ))}
                            </ul>
                          </details>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          </section>
        </div>

        <section className="q-section" aria-labelledby="career-heading">
          <h2 id="career-heading" className="q-heading" lang="en">
            Career
          </h2>
          <ol className="career">
            {profile.career.map((entry, i) => (
              <li key={i} className="career__item">
                <span className="tick">
                  {entry.start} – {entry.end ?? "현재"}
                </span>
                <span className="career__role">
                  <Txt>{entry.role}</Txt>
                </span>
                <span className="career__org">
                  <OrgName org={entry.org} />
                </span>
                {entry.summary ? (
                  <span className="career__summary">
                    <Txt>{entry.summary}</Txt>
                  </span>
                ) : null}
              </li>
            ))}
          </ol>
        </section>
      </div>
    </QuestShell>
  );
}
