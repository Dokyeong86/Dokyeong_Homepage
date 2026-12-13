import type { ReactNode } from "react";
import "@fontsource/barlow-condensed/latin-600.css";
import "@fontsource/barlow-condensed/latin-700.css";
import "../../styles/quest.css";

/** Quest world (always dark): title screen, Character, Party, Quest Journal (THEMES §2). */
export default function QuestLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <div className="theme-root" data-theme="quest">
      {children}
    </div>
  );
}
