"use client";

import { useEffect, useState } from "react";
import { MOTION_STORAGE_KEY } from "../site/config.ts";

type Motion = "on" | "off";

function apply(motion: Motion) {
  document.documentElement.setAttribute("data-motion", motion);
}

/**
 * "배경 모션 끄기" toggle (WCAG 2.2.2, SPEC-001 AC-031, COMPONENTS §15): pauses every Quest loop
 * (CSS reads `html[data-motion="off"]`). The choice is remembered in exactly one localStorage key
 * (AC-153); without a stored choice the OS reduced-motion setting decides. Loops also pause while
 * the tab is hidden. Rendered hidden until hydrated: without JS the button could not work, and
 * `prefers-reduced-motion` still stops all motion through CSS alone.
 */
export function MotionControl() {
  const [motion, setMotion] = useState<Motion | null>(null);

  useEffect(() => {
    let stored: string | null;
    try {
      stored = window.localStorage.getItem(MOTION_STORAGE_KEY);
    } catch {
      stored = null;
    }
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const initial: Motion = stored === "off" || stored === "on" ? stored : reduced ? "off" : "on";
    apply(initial);
    setMotion(initial);
    const onVisibility = () =>
      document.documentElement.toggleAttribute("data-page-hidden", document.hidden);
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  const toggle = () => {
    const next: Motion = motion === "off" ? "on" : "off";
    apply(next);
    setMotion(next);
    try {
      window.localStorage.setItem(MOTION_STORAGE_KEY, next);
    } catch {
      // Storage unavailable (private mode): the toggle still works for this page view.
    }
  };

  return (
    <button
      type="button"
      className="motion-toggle"
      aria-pressed={motion === "off"}
      onClick={toggle}
      hidden={motion === null}
      data-motion-toggle=""
    >
      {/* Label and icon stay fixed ("turn motion off" + pause glyph); the pressed state — motion is
          off — is aria-pressed plus the gold border (COMPONENTS §15, design review F-12). */}
      <span className="motion-toggle__icon" aria-hidden="true">
        ❚❚
      </span>
      배경 모션 끄기
    </button>
  );
}
