import { KeyArt, Picture } from "../../components/Picture.tsx";
import { JsonLd, personLd } from "../../components/JsonLd.tsx";
import { MotionControl } from "../../components/MotionControl.tsx";
import { QuestShell } from "../../components/QuestShell.tsx";
import { TitleMenu } from "../../components/TitleMenu.tsx";
import { LangTxt, Txt } from "../../components/Txt.tsx";
import {
  assetById,
  mainQuestProgress,
  partySize,
  questJournal,
  skillStates,
} from "../../content/derive.ts";
import { SITE_URL } from "../../site/config.ts";
import { BUILD_STAMP, getContent } from "../../site/content.ts";
import { pageMetadata, plain } from "../../site/metadata.ts";

export function generateMetadata() {
  const { profile } = getContent();
  return pageMetadata({
    title: `${profile.name} — 비즈니스 RPG 포트폴리오`,
    description: plain(`${profile.name} · ${profile.class} — ${profile.tagline}`),
    path: "/",
  });
}

const STARS = 7;
const DUST = 12;

export default function TitlePage() {
  const content = getContent();
  const { profile, party, mainQuest } = content;
  const progress = mainQuestProgress(mainQuest);
  const journal = questJournal(content.quests, content.mode);
  const states = skillStates(content.skills.skills, content.quests);
  const unlocked = states.filter((s) => s.unlocked).length;
  const firstChannel = profile.contact.channels[0];

  return (
    <QuestShell quickViewHref="/cv" variant="title">
      <JsonLd data={personLd(profile, SITE_URL)} />
      <section className="title-screen" aria-labelledby="title-name">
        <div className="title-screen__art">
          <KeyArt
            wide={assetById(content, "keyart-wide")}
            portrait={assetById(content, "keyart-portrait")}
            className="title-screen__keyart q-loop q-loop--swirl"
          />
          <div className="title-screen__stars" aria-hidden="true">
            {Array.from({ length: STARS }, (_, i) => (
              <span key={i} className="star q-loop" />
            ))}
          </div>
          <div className="title-screen__dust" aria-hidden="true">
            {Array.from({ length: DUST }, (_, i) => (
              <span key={i} className="dust q-loop" />
            ))}
          </div>
        </div>
        <div className="title-screen__scrim" aria-hidden="true" />
        <div className="title-screen__text q-once q-once--reveal">
          <p className="chapter">
            <span lang="en">Chapter 01</span> — 근거와 측정
          </p>
          <h1 id="title-name" className="title-name">
            <LangTxt>{profile.name}</LangTxt>
          </h1>
          <p className="title-meta">
            <span>
              <Txt>{profile.class}</Txt>
            </span>
            <span>
              <Txt>{profile.faction.label}</Txt>
            </span>
            <span>
              <span lang="en">Avatar</span> · 해달
            </span>
          </p>
          <p className="title-tagline">
            <Txt>{profile.tagline}</Txt>
          </p>
          <p className="title-contact">
            연락:{" "}
            {firstChannel ? (
              <>
                <a href={firstChannel.url}>
                  <Txt>{firstChannel.label}</Txt>
                </a>{" "}
                ·{" "}
              </>
            ) : null}
            <a href="/contact">연락 경로 전체</a>
          </p>
          <TitleMenu
            items={[
              { href: "/login", label: "New Game", hint: "가입하고 내 작업장 만들기 (준비 중)" },
              { href: "/login", label: "Continue", hint: "로그인 (준비 중)" },
              { href: "/character", label: "Character", hint: "포트폴리오" },
              { href: "/cv", label: "Options", hint: "게임 없이 보기" },
            ]}
          />
          <p className="press-enter" lang="en" aria-hidden="true">
            Press Enter<span className="caret q-caret">▌</span>
          </p>
        </div>
        <figure className="title-avatar">
          <Picture
            asset={assetById(content, profile.avatar)}
            sizes="(max-width: 1023px) 50vw, 420px"
            className="title-avatar__img q-loop q-loop--breathe"
            firstScreen
          />
          <figcaption>{assetById(content, profile.avatar).label}</figcaption>
        </figure>
        <aside className="hud" aria-label="플레이어 정보">
          <p className="hud__who">
            <LangTxt>{profile.name}</LangTxt> · <Txt>{profile.class}</Txt> ·{" "}
            <Txt>{profile.faction.label}</Txt>
          </p>
          <div className="hud__quest">
            <p className="hud__line">
              <span className="hud__label" lang="en">
                Main quest
              </span>{" "}
              <span className="hud__value" lang="en" data-hud-progress="">
                {progress.text}
              </span>
            </p>
            <ol className="hud__bar" aria-hidden="true">
              {mainQuest.phases.map((phase) => (
                <li
                  key={phase.id}
                  className={`hud__seg hud__seg--${phase.status} q-once q-once--fill`}
                />
              ))}
            </ol>
          </div>
          <p className="hud__stat" lang="en" data-hud-party="">
            Party {partySize(party.length)}
          </p>
          <p className="hud__stat">
            <span lang="en">Last save</span>{" "}
            <time dateTime={BUILD_STAMP.iso}>{BUILD_STAMP.text}</time>
          </p>
          <p className="hud__credit">
            배경: 반 고흐 「별이 빛나는 밤」(1889) 생성형 오마주 —{" "}
            <a href="/credits#keyart-wide">출처 표기</a>
          </p>
          <MotionControl />
        </aside>
      </section>

      <div className="q-sections">
        <section className="q-section" aria-labelledby="home-character">
          <div className="q-section__head">
            <h2 id="home-character" className="q-heading" lang="en">
              Character
            </h2>
            <p>모든 스킬은 퀘스트(실제 사례)로 해금된다 — 근거 없는 스킬은 잠겨 있다.</p>
          </div>
          <dl className="q-dl">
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
            <div>
              <dt lang="en">Skills</dt>
              <dd>
                해금 {unlocked} / 전체 {states.length}
              </dd>
            </div>
          </dl>
          <p>
            <a className="q-more" href="/character">
              캐릭터 시트와 스킬 트리 보기
            </a>
          </p>
        </section>

        <section className="q-section" aria-labelledby="home-party">
          <div className="q-section__head">
            <h2 id="home-party" className="q-heading" lang="en">
              Party
            </h2>
            <p>이 사이트를 함께 만드는 Owner와 AI 에이전트 {party.length}종.</p>
          </div>
          <ul className="q-roster">
            <li>
              <span className="q-roster__name">
                <LangTxt>{profile.name}</LangTxt>
              </span>{" "}
              <span>
                <span lang="en">Owner</span> · 해달 아바타
              </span>
            </li>
            {party.map((agent) => (
              <li key={agent.id}>
                <span className="q-roster__name" lang="en">
                  {agent.className}
                </span>{" "}
                <span>
                  <LangTxt>{agent.role}</LangTxt> · {agent.animal} · AI 에이전트 캐릭터
                </span>
              </li>
            ))}
          </ul>
          <p>
            <a className="q-more" href="/party">
              파티 선택 화면 보기
            </a>
          </p>
        </section>

        <section className="q-section" aria-labelledby="home-quests">
          <div className="q-section__head">
            <h2 id="home-quests" className="q-heading" lang="en">
              Quest Journal
            </h2>
            <p>목표 · 선택 · 보상(측정 결과).</p>
          </div>
          <p className="q-mainquest">
            <span className="q-eyebrow" lang="en">
              Main quest
            </span>{" "}
            <Txt>{mainQuest.title}</Txt> —{" "}
            <span className="hud__value" lang="en">
              {progress.text}
            </span>
          </p>
          <ul className="q-questlist">
            {journal.side.map((quest) => (
              <li key={quest.slug}>
                <a href={`/quests/${quest.slug}`}>
                  <Txt>{quest.title}</Txt>
                </a>{" "}
                — <Txt>{quest.summary}</Txt>
              </li>
            ))}
          </ul>
          <p>
            <a className="q-more" href="/quests">
              퀘스트 저널 전체 보기
            </a>
          </p>
        </section>

        <section className="q-section q-section--cta" aria-labelledby="home-ready">
          <p className="chapter" lang="en">
            Ready Player
          </p>
          <h2 id="home-ready" className="q-heading">
            당신의 작업장을 시작하세요
          </h2>
          <ul className="q-actions">
            <li>
              <a className="q-button q-button--primary" href="/login">
                <span lang="en">New Game</span> · 준비 중
              </a>
            </li>
            <li>
              <a className="q-button" href="/cv">
                게임 없이 포트폴리오 보기
              </a>
            </li>
          </ul>
          <p className="q-note">
            로그인하면 연출은 멈추고, 조용하고 정확한 업무 도구가 열립니다 · 모든 모션은 &apos;동작
            줄이기&apos; 설정을 따릅니다.
          </p>
        </section>
      </div>
    </QuestShell>
  );
}
