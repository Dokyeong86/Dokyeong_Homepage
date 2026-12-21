"use client";

import { type KeyboardEvent, useEffect, useRef } from "react";

export interface TitleMenuItem {
  href: string;
  label: string;
  hint: string;
}

/**
 * Title menu (SPEC-001 AC-011~016): a plain `nav > ul > li > a` list (no role="menu"), so it works
 * without JS. JS only adds: ↑/↓ (wrapping) and Home/End while focus is inside the list, and Enter on
 * an unfocused page (activeElement = body) moves focus to the first item. Tab/Shift+Tab and keys
 * outside the menu are never intercepted.
 */
export function TitleMenu({ items }: { items: TitleMenuItem[] }) {
  const listRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Enter" || event.defaultPrevented) return;
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const active = document.activeElement;
      if (active && active !== document.body && active !== document.documentElement) return;
      const first = listRef.current?.querySelector<HTMLAnchorElement>("a[href]");
      if (!first) return;
      event.preventDefault();
      first.focus();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  const onListKeyDown = (event: KeyboardEvent<HTMLUListElement>) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const links = [...(listRef.current?.querySelectorAll<HTMLAnchorElement>("a[href]") ?? [])];
    const index = links.findIndex((link) => link === document.activeElement);
    if (index < 0 || links.length === 0) return;
    const last = links.length - 1;
    const next =
      event.key === "ArrowDown"
        ? (index + 1) % links.length
        : event.key === "ArrowUp"
          ? (index - 1 + links.length) % links.length
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? last
              : -1;
    if (next < 0) return;
    event.preventDefault();
    links[next]?.focus();
  };

  return (
    <nav className="title-menu" aria-label="메인 메뉴">
      <ul ref={listRef} onKeyDown={onListKeyDown}>
        {items.map((item) => (
          <li key={item.label}>
            <a href={item.href}>
              <span className="title-menu__label" lang="en">
                {item.label}
              </span>
              <span className="title-menu__hint">{item.hint}</span>
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
