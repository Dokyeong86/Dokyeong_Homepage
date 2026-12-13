import type { Metadata } from "next";
import "@fontsource/barlow-condensed/latin-700.css";
import "../styles/quest.css";
import { QuestShell } from "../components/QuestShell.tsx";

export const metadata: Metadata = {
  title: "길을 잃었습니다 · Dokyeong",
  robots: { index: false, follow: false },
};

/** 404 — light Quest page without key art (SPEC-001 §3.1). No inline style attributes (CSP). */
export default function NotFound() {
  return (
    <div className="theme-root" data-theme="quest">
      <QuestShell quickViewHref="/cv">
        <div className="q-page q-page--narrow">
          <p className="q-eyebrow" lang="en">
            404 · Lost
          </p>
          <h1 className="q-title">길을 잃었습니다</h1>
          <p>요청한 페이지를 찾을 수 없습니다. 타이틀 화면이나 빠른 보기로 돌아가세요.</p>
          <ul className="q-actions">
            <li>
              <a className="q-button q-button--primary" href="/">
                타이틀 화면으로
              </a>
            </li>
            <li>
              <a className="q-button" href="/cv">
                빠른 보기 · 게임 없이
              </a>
            </li>
          </ul>
        </div>
      </QuestShell>
    </div>
  );
}
