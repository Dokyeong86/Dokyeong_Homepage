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
