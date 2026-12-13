import type { ReactNode } from "react";
import { visibleWriting } from "../content/derive.ts";
import { getContent } from "../site/content.ts";
import { PreviewBand } from "./PreviewBand.tsx";

type QuestSection = "character" | "party" | "quests" | undefined;

interface QuestShellProps {
  /** §3.1 "빠른 보기 대응" target for this page (AC-001). */
  quickViewHref: string;
  current?: QuestSection;
  children: ReactNode;
  /** Title screen: no top-of-page band space for the hero. */
  variant?: "title" | "page";
}

/**
 * Quest page frame: skip link → logo → "빠른 보기 · 게임 없이" are the first three tab stops
 * (AC-002, COMPONENTS §14), sticky header (AC-003), footer with Contact first (AC-091).
 */
export function QuestShell({
  quickViewHref,
  current,
  children,
  variant = "page",
}: QuestShellProps) {
  const content = getContent();
  const hasWriting = visibleWriting(content.writing, content.mode).length > 0;
  const nav: { href: string; label: string; key: QuestSection }[] = [
    { href: "/character", label: "Character", key: "character" },
    { href: "/party", label: "Party", key: "party" },
    { href: "/quests", label: "Quests", key: "quests" },
  ];
  return (
    <div className={`quest-shell quest-shell--${variant}`}>
      <a className="skip-link" href="#main">
        본문 바로가기
      </a>
      <PreviewBand />
      <header className="q-header">
        <div className="q-header__inner">
          <a className="q-logo" href="/" lang="en">
            Dokyeong
          </a>
          <a className="quickview-toggle" href={quickViewHref} data-quickview="">
            빠른 보기 · 게임 없이
          </a>
          <nav className="q-nav" aria-label="사이트">
            <ul>
              {nav.map((item) => (
                <li key={item.href}>
                  <a
                    href={item.href}
                    lang="en"
                    {...(current === item.key ? { "aria-current": "page" as const } : {})}
                  >
                    {item.label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
          <a className="q-login" href="/login">
            로그인
          </a>
        </div>
      </header>
      <main id="main" tabIndex={-1}>
        {children}
      </main>
      <footer className="q-footer">
        <nav aria-label="푸터">
          <ul>
            <li>
              <a href="/contact" lang="en">
                Contact
              </a>
            </li>
            {hasWriting ? (
              <li>
                <a href="/writing" lang="en">
                  Writing
                </a>
              </li>
            ) : null}
            <li>
              <a href="/credits" lang="en">
                Credits
              </a>
            </li>
          </ul>
        </nav>
        <p className="q-footer__credit">
          배경: 반 고흐 「별이 빛나는 밤」(1889) 생성형 오마주 — 코드로 생성한 이미지 ·{" "}
          <a href="/credits#keyart-wide">출처 기록</a>
        </p>
      </footer>
    </div>
  );
}
