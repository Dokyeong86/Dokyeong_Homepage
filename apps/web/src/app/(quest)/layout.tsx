import type { ReactNode } from "react";
import "../../styles/quest.css";
import { preloadFont } from "../../fonts/site/preload.ts";

/** Quest world (always dark): title screen, Character, Party, Quest Journal (THEMES §2). */
export default function QuestLayout({ children }: Readonly<{ children: ReactNode }>) {
  // F2 (Barlow 700): the title face of the quest world, swap + preload (FONT-LOADING §3).
  preloadFont("F2");
  return (
    <div className="theme-root" data-theme="quest">
      {children}
    </div>
  );
}
