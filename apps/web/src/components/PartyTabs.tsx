"use client";

import { type KeyboardEvent, type ReactNode, useEffect, useRef, useState } from "react";

export interface PartyTabItem {
  id: string;
  /** Tab face (phrasing content only: image + texts in spans). */
  card: ReactNode;
  /** Agent details (Class · 역할 · Abilities · Passive). */
  panel: ReactNode;
}

/**
 * Party select (SPEC-001 AC-050/051): without JS every agent card and its details are shown in
 * order. Once hydrated it becomes a WAI-ARIA APG Tabs widget — tablist/tab/tabpanel, roving
 * tabindex, ←/→ (wrapping), Home/End, automatic activation (panels are light).
 */
export function PartyTabs({ items, label }: { items: PartyTabItem[]; label: string }) {
  const [enhanced, setEnhanced] = useState(false);
  const [selected, setSelected] = useState(0);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);

  useEffect(() => setEnhanced(true), []);

  if (!enhanced) {
    return (
      <ul className="party party--static">
        {items.map((item) => (
          <li key={item.id} className="party__item">
            <div className="party-card">{item.card}</div>
            <div className="party__panel">{item.panel}</div>
          </li>
        ))}
      </ul>
    );
  }

  const select = (index: number) => {
    setSelected(index);
    tabs.current[index]?.focus();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const last = items.length - 1;
    const next =
      event.key === "ArrowRight"
        ? selected === last
          ? 0
          : selected + 1
        : event.key === "ArrowLeft"
          ? selected === 0
            ? last
            : selected - 1
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? last
              : -1;
    if (next < 0) return;
    event.preventDefault();
    select(next);
  };

  return (
    <div className="party party--tabs">
      <div className="party__tablist" role="tablist" aria-label={label} onKeyDown={onKeyDown}>
        {items.map((item, index) => {
          const isSelected = index === selected;
          return (
            <button
              key={item.id}
              ref={(el) => {
                tabs.current[index] = el;
              }}
              type="button"
              role="tab"
              id={`tab-${item.id}`}
              className="party-card"
              aria-selected={isSelected}
              aria-controls={`panel-${item.id}`}
              tabIndex={isSelected ? 0 : -1}
              onClick={() => setSelected(index)}
            >
              {item.card}
              <span className="party-card__selected" aria-hidden="true">
                {isSelected ? "◆ 선택됨" : "◇ 선택"}
              </span>
            </button>
          );
        })}
      </div>
      {items.map((item, index) => (
        <div
          key={item.id}
          role="tabpanel"
          id={`panel-${item.id}`}
          aria-labelledby={`tab-${item.id}`}
          tabIndex={0}
          hidden={index !== selected}
          className="party__panel"
        >
          {item.panel}
        </div>
      ))}
    </div>
  );
}
