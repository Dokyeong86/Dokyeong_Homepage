import { Fragment } from "react";

const MARKER = /(\{\{\s*TBD:[^}]*\}\})/g;

/**
 * Renders content text. In preview builds `{{TBD: …}}` placeholders are highlighted so they are
 * obvious on screen; production builds never contain them (AC-104). Text is always escaped by React.
 */
export function Txt({ children }: { children: string }) {
  const parts = children.split(MARKER);
  if (parts.length === 1) return <>{children}</>;
  return (
    <>
      {parts.map((part, i) =>
        i % 2 === 1 ? (
          <mark key={i} className="tbd">
            {part}
          </mark>
        ) : (
          <Fragment key={i}>{part}</Fragment>
        ),
      )}
    </>
  );
}

const HANGUL = /[ᄀ-ᇿ㄰-㆏가-힯]/;
const LATIN = /[A-Za-z]/;

/** True for Latin-only text such as "Dokyeong" or "PM Agent" (no Hangul). */
export function isLatin(text: string): boolean {
  return LATIN.test(text) && !HANGUL.test(text);
}

/**
 * Content text whose language is not known in advance (names, roles): Latin-only values are marked
 * `lang="en"` (WCAG 3.1.2; label tracking applies to Latin runs only — FOUNDATIONS §2.2).
 */
export function LangTxt({ children }: { children: string }) {
  return isLatin(children) ? (
    <span lang="en">
      <Txt>{children}</Txt>
    </span>
  ) : (
    <Txt>{children}</Txt>
  );
}
