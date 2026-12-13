import { InstrumentShell } from "../../../components/InstrumentShell.tsx";
import { mainQuestProgress } from "../../../content/derive.ts";
import { getContent } from "../../../site/content.ts";
import { pageMetadata } from "../../../site/metadata.ts";

export function generateMetadata() {
  return pageMetadata({
    title: "작업장 준비 중 — 로그인",
    description: "가입·로그인은 Phase 2에서 열립니다.",
    path: "/login",
    noindex: true,
  });
}

const PHASE_STATUS = { done: "완료", active: "진행 중", locked: "예정" } as const;

/**
 * Phase 1 /login (AC-095): a static "workshop in preparation" page — no inputs, no form, noindex.
 * Replaced by the app entry point in Phase 2 (ADR-0006 §5).
 */
export default function LoginPage() {
  const { mainQuest } = getContent();
  const progress = mainQuestProgress(mainQuest);
  return (
    <InstrumentShell gameHref="/">
      <section className="i-section i-article" aria-labelledby="login-title">
        <p className="tick">로그인</p>
        <h1 id="login-title" className="i-h1">
          작업장 준비 중
        </h1>
        <p className="i-lead">
          개인 비서 작업장(가입·로그인)은 아직 열리지 않았습니다. 지금은 계정을 만들 수 없고, 이
          페이지는 어떤 정보도 입력받지 않습니다.
        </p>
        <h2 className="i-h2">메인 퀘스트 진행</h2>
        <p>현재: {progress.text}. 가입은 Phase 2(Accounts &amp; Security)에서 열립니다.</p>
        <ol className="i-phases">
          {mainQuest.phases.map((phase) => (
            <li key={phase.id}>
              <span className="tick">{phase.id}</span> <span lang="en">{phase.label}</span> —{" "}
              {PHASE_STATUS[phase.status]}
            </li>
          ))}
        </ol>
        <ul className="i-actions">
          <li>
            <a className="i-button i-button--primary" href="/cv">
              포트폴리오 빠른 보기
            </a>
          </li>
          <li>
            <a className="i-button" href="/contact">
              연락하기
            </a>
          </li>
        </ul>
      </section>
    </InstrumentShell>
  );
}
