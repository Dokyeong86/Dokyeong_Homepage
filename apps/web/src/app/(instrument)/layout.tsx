import type { ReactNode } from "react";
import "../../styles/instrument.css";

/**
 * Instrument world (quick view and utility pages): follows the OS light/dark setting (no
 * `data-mode`), no Quest assets, fonts or motion scripts (AC-072, AC-145).
 */
export default function InstrumentLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <div className="theme-root" data-theme="instrument">
      {children}
    </div>
  );
}
