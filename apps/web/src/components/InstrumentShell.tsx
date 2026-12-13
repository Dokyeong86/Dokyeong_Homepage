import type { ReactNode } from "react";
import { visibleWriting } from "../content/derive.ts";
import { BUILD_STAMP, getContent } from "../site/content.ts";
import { PreviewBand } from "./PreviewBand.tsx";

interface InstrumentShellProps {
  /** Reverse link to the Quest page with the same content (AC-001). */
  gameHref: string;
  current?: "work" | "writing" | "contact";
  children: ReactNode;
}

/**
 * Instrument (quick view) frame: no key art, no character images, no Barlow, no motion scripts
 * (AC-072). Tab order: skip link → logo (/cv) → "게임 화면으로" (AC-002).
 */
export function InstrumentShell({ gameHref, current, children }: InstrumentShellProps) {
  const content = getContent();
  const hasWriting = visibleWriting(content.writing, content.mode).length > 0;
  const nav = [
    { href: "/cv#work", label: "Work", key: "work" },
    ...(hasWriting ? [{ href: "/writing", label: "Writing", key: "writing" }] : []),
    { href: "/contact", label: "Contact", key: "contact" },
  ];
  return (
    <div className="i-shell">
      <a className="skip-link" href="#main">
        본문 바로가기
      </a>
      <PreviewBand />
      <header className="i-header">
        <div className="i-header__inner">
          <a className="i-logo" href="/cv">
            <span className="i-logo__node" aria-hidden="true" />
            <span className="i-logo__tick" aria-hidden="true" />
            <span lang="en">dokyeong</span>
            <span className="visually-hidden"> 빠른 보기</span>
          </a>
          <a className="i-gamelink" href={gameHref} data-quickview="">
            게임 화면으로
          </a>
          <nav aria-label="사이트">
            <ul className="i-nav">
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
        </div>
      </header>
      <main id="main" tabIndex={-1} className="i-main">
        {children}
      </main>
      <footer className="i-footer">
        <nav aria-label="푸터">
          <ul>
            <li>
              <a href="/contact" lang="en">
                Contact
              </a>
            </li>
            <li>
              <a href="/credits" lang="en">
                Credits
              </a>
            </li>
          </ul>
        </nav>
        <p className="tick">
          <span lang="en">Last deploy</span> ·{" "}
          <time dateTime={BUILD_STAMP.iso}>{BUILD_STAMP.text}</time>
        </p>
      </footer>
    </div>
  );
}
