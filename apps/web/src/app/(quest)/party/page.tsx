import { PartyTabs } from "../../../components/PartyTabs.tsx";
import { Picture } from "../../../components/Picture.tsx";
import { QuestShell } from "../../../components/QuestShell.tsx";
import { LangTxt, Txt } from "../../../components/Txt.tsx";
import { assetById } from "../../../content/derive.ts";
import { getContent } from "../../../site/content.ts";
import { pageMetadata } from "../../../site/metadata.ts";

export function generateMetadata() {
  return pageMetadata({
    title: "Party — 이 사이트를 만드는 AI 에이전트 파티",
    description:
      "Owner와 PM·Architect·Dev·Design AI 에이전트 4종. 각 에이전트의 역할·능력·불변 규칙.",
    path: "/party",
  });
}

/** Party select (SPEC-001 §4.6): APG Tabs when JS runs, full list without JS (AC-050/051). */
export default function PartyPage() {
  const content = getContent();
  const { party, profile } = content;
  const owner = assetById(content, profile.avatar);
  const items = party.map((agent) => {
    const asset = assetById(content, agent.asset);
    return {
      id: agent.id,
      card: (
        <span className="party-card__face">
          <span className="party-card__media">
            <Picture
              asset={asset}
              alt={`${agent.className} — 3D ${agent.animal} 캐릭터`}
              sizes="(max-width: 639px) 50vw, 300px"
            />
            <span className="party-card__label">{asset.label}</span>
          </span>
          <span className="party-card__name" lang="en">
            {agent.className}
          </span>
          <span className="party-card__role">
            <LangTxt>{agent.role}</LangTxt> · {agent.animal}
          </span>
        </span>
      ),
      panel: (
        <>
          <h3 className="agent__name">
            <span lang="en">{agent.className}</span>{" "}
            <span className="agent__role">
              <LangTxt>{agent.role}</LangTxt>
            </span>
          </h3>
          <dl className="agent">
            <div>
              <dt lang="en">Class</dt>
              <dd lang="en">
                {agent.className} — {agent.role}
              </dd>
            </div>
            <div>
              <dt>역할</dt>
              <dd>{agent.description}</dd>
            </div>
            <div>
              <dt lang="en">Abilities</dt>
              <dd>
                <ul className="agent__abilities">
                  {agent.abilities.map((ability) => (
                    <li key={ability}>{ability}</li>
                  ))}
                </ul>
              </dd>
            </div>
            <div>
              <dt>
                <span lang="en">Passive</span> · 불변 규칙
              </dt>
              <dd>{agent.passive}</dd>
            </div>
          </dl>
        </>
      ),
    };
  });

  return (
    <QuestShell quickViewHref="/cv#building" current="party">
      <div className="q-page">
        <header className="q-page__head">
          <p className="q-eyebrow" lang="en">
            Party select
          </p>
          <h1 className="q-title" lang="en">
            Party
          </h1>
          <p>
            이 사이트를 함께 만드는 AI 에이전트 — 선택해서 역할과 능력을 확인하세요. 캐릭터는 모두
            가상의 3D 캐릭터입니다.
          </p>
        </header>
        <section className="q-section" aria-labelledby="agents-heading">
          <h2 id="agents-heading" className="q-heading">
            AI 에이전트
          </h2>
          <PartyTabs items={items} label="AI 에이전트 선택" />
        </section>
        <section className="q-section" aria-labelledby="owner-heading">
          <h2 id="owner-heading" className="q-heading" lang="en">
            Owner
          </h2>
          <figure className="owner-card">
            <Picture asset={owner} sizes="200px" />
            <figcaption>
              <span className="party-card__label">{owner.label}</span>
              <span className="party-card__name">
                <LangTxt>{profile.name}</LangTxt>
              </span>
              <span className="party-card__role">
                <Txt>{profile.class}</Txt> · 방향 설정과 최종 결정
              </span>
            </figcaption>
          </figure>
        </section>
      </div>
    </QuestShell>
  );
}
