"use client";
/**
 * Provenance Tick — COMPONENTS §12. Marker `[n]` (baseline, not superscript) → Enter moves focus
 * to the matching source item; Esc or "답변으로 돌아가기" returns to the marker that opened it.
 * Display values come only from Ontology provenance (source, source_id, fetched_at).
 */
import { type KeyboardEvent, type MouseEvent, createElement as h, useId } from "react";
import { cx, formatSpoken, formatTick, safeHref } from "../internal.ts";
import { Link } from "./link.ts";
import { StatusChip } from "./chip.ts";

const RETURN_ATTR = "data-dk-return-to";

/** Id of the source list item for source number `index` within a list `scope`. */
export const sourceItemId = (scope: string, index: number): string => `${scope}-src-${index}`;

export interface ProvenanceMarkerProps {
  /** Same `scope` as the `ProvenanceList`. */
  scope: string;
  index: number;
  source: string;
  fetchedAt: Date;
  timeZone: string;
  className?: string;
}

export function ProvenanceMarker({
  scope,
  index,
  source,
  fetchedAt,
  timeZone,
  className,
}: ProvenanceMarkerProps) {
  const id = `m${useId()}`;
  const target = sourceItemId(scope, index);
  const go = (e: MouseEvent<HTMLAnchorElement>) => {
    const item = document.getElementById(target);
    if (!item) return; // no JS target → plain anchor navigation
    e.preventDefault();
    item.setAttribute(RETURN_ATTR, id);
    item.focus();
  };
  return h(
    "a",
    {
      id,
      href: `#${target}`,
      className: cx("dk-tick-marker", className),
      "aria-label": `출처 ${index}: ${source}, ${formatSpoken(fetchedAt, timeZone)}`,
      onClick: go,
    },
    `[${index}]`,
  );
}

/** A sentence without a source: neutral "미확인" chip instead of a marker. */
export function ProvenanceUnverified() {
  return h(StatusChip, { tone: "neutral", children: "미확인" });
}

export interface ProvenanceItem {
  index: number;
  source: string;
  fetchedAt: Date;
  excerpt: string;
  /** Original record URL (opens the source; external). */
  href?: string;
  /** The source may have changed since the last sync. */
  staleSince?: Date;
}

export interface ProvenanceListProps {
  scope: string;
  items: readonly ProvenanceItem[];
  timeZone: string;
  /** Source number currently selected (active state: `aria-current`). */
  activeIndex?: number;
  label?: string;
}

export function ProvenanceList({
  scope,
  items,
  timeZone,
  activeIndex,
  label = "근거",
}: ProvenanceListProps) {
  const back = (item: HTMLElement | null) => {
    const marker = item?.getAttribute(RETURN_ATTR);
    if (marker) document.getElementById(marker)?.focus();
  };
  return h(
    "aside",
    { className: "dk-provenance", "aria-label": label },
    h(
      "ol",
      { className: "dk-provenance__list" },
      ...items.map((item) =>
        h(
          "li",
          {
            key: item.index,
            id: sourceItemId(scope, item.index),
            tabIndex: -1,
            className: cx(
              "dk-provenance__item",
              activeIndex === item.index ? "dk-provenance__item--active" : null,
            ),
            "aria-current": activeIndex === item.index ? "true" : undefined,
            onKeyDown: (e: KeyboardEvent<HTMLLIElement>) => {
              if (e.key === "Escape") {
                e.preventDefault();
                back(e.currentTarget);
              }
            },
          },
          h(
            "p",
            { className: "dk-provenance__meta" },
            h("span", { className: "dk-provenance__tick", "aria-hidden": true }, "│ "),
            `SRC · ${item.source} · `,
            h(
              "time",
              { dateTime: item.fetchedAt.toISOString() },
              formatTick(item.fetchedAt, timeZone),
            ),
          ),
          item.staleSince
            ? h(StatusChip, {
                tone: "warning",
                children: `원문 변경 가능 · ${formatTick(item.staleSince, timeZone)}`,
              })
            : null,
          h("p", { className: "dk-provenance__excerpt" }, item.excerpt),
          h(
            "p",
            { className: "dk-provenance__actions" },
            item.href
              ? h(Link, {
                  href: safeHref(item.href),
                  variant: "standalone",
                  external: true,
                  children: `출처 ${item.index} 원문 열기`,
                })
              : null,
            h(
              "a",
              {
                href: "#",
                className: "dk-link dk-link--standalone",
                onClick: (e: MouseEvent<HTMLAnchorElement>) => {
                  e.preventDefault();
                  back(e.currentTarget.closest("li"));
                },
              },
              "답변으로 돌아가기",
            ),
          ),
        ),
      ),
    ),
  );
}
