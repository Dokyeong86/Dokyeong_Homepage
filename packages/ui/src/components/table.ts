"use client";
/**
 * Data table — COMPONENTS §9. Native `<table>`, `<th scope>`, sort buttons inside headers with
 * `aria-sort` on the current column only, selection checkboxes, loading/empty/error states, and a
 * keyboard-scrollable region (`role="region"`, `tabIndex=0`) for wide tables.
 */
import { type ReactNode, createElement as h, useId } from "react";
import { cx } from "../internal.ts";
import { Button } from "./button.ts";
import { Checkbox } from "./checkbox.ts";

export interface Column {
  key: string;
  header: string;
  numeric?: boolean;
  sortable?: boolean;
}

export interface Row {
  id: string;
  /** Plain-text row name for the selection checkbox ("행 선택: {label}"). */
  label: string;
  cells: Readonly<Record<string, ReactNode>>;
}

export type SortDirection = "ascending" | "descending";

export interface DataTableProps {
  caption: string;
  /** Count shown as a Tick in the caption. */
  count?: number;
  columns: readonly Column[];
  rows: readonly Row[];
  density?: "compact" | "comfortable";
  sort?: { key: string; direction: SortDirection };
  onSortChange?: (key: string, direction: SortDirection) => void;
  selectable?: boolean;
  selected?: ReadonlySet<string>;
  onSelectionChange?: (selected: Set<string>) => void;
  state?: "ready" | "loading" | "empty" | "error";
  emptyMessage?: string;
  emptyAction?: ReactNode;
  errorMessage?: string;
  onRetry?: () => void;
}

export function DataTable(props: DataTableProps) {
  const auto = useId();
  const state = props.state ?? "ready";
  const selected = props.selected ?? new Set<string>();
  const cols = props.columns.length + (props.selectable ? 1 : 0);
  const allIds = props.rows.map((r) => r.id);
  const selectedCount = allIds.filter((id) => selected.has(id)).length;
  const setSelected = (next: Set<string>) => props.onSelectionChange?.(next);

  const header = h(
    "tr",
    null,
    props.selectable
      ? h(
          "th",
          { scope: "col", className: "dk-table__select" },
          h(Checkbox, {
            label: "모든 행 선택",
            hideLabel: true,
            id: `t${auto}-all`,
            checked: selectedCount > 0 && selectedCount === allIds.length,
            indeterminate: selectedCount > 0 && selectedCount < allIds.length,
            disabled: state !== "ready",
            onChange: (on: boolean) => setSelected(on ? new Set(allIds) : new Set()),
          }),
        )
      : null,
    ...props.columns.map((c) => {
      const current = props.sort?.key === c.key ? props.sort.direction : undefined;
      return h(
        "th",
        {
          key: c.key,
          scope: "col",
          className: cx(c.numeric ? "dk-table__num" : null),
          "aria-sort": current,
        },
        c.sortable
          ? h(
              "button",
              {
                type: "button",
                className: "dk-table__sort",
                onClick: () =>
                  props.onSortChange?.(c.key, current === "ascending" ? "descending" : "ascending"),
              },
              c.header,
              h(
                "span",
                { className: "dk-table__sort-icon", "aria-hidden": true },
                current === "ascending" ? " ↑" : current === "descending" ? " ↓" : " ↕",
              ),
            )
          : c.header,
      );
    }),
  );

  const message = (...content: ReactNode[]) =>
    h(
      "tr",
      { key: "message" },
      h("td", { colSpan: cols, className: "dk-table__message" }, ...content),
    );

  let body: ReactNode[];
  if (state === "loading") {
    body = [message(h("span", { "aria-hidden": true }, "···"))];
  } else if (state === "empty") {
    body = [
      message(
        props.emptyMessage ?? "연결된 소스가 없습니다",
        props.emptyAction ? h("span", { className: "dk-table__action" }, props.emptyAction) : null,
      ),
    ];
  } else if (state === "error") {
    body = [
      message(
        h("span", { className: "dk-table__error-icon", "aria-hidden": true }, "!"),
        " ",
        props.errorMessage ?? "불러오지 못했습니다.",
        " ",
        props.onRetry
          ? h(Button, {
              size: "sm",
              variant: "quiet",
              onClick: props.onRetry,
              children: "다시 시도",
            })
          : null,
      ),
    ];
  } else {
    body = props.rows.map((r) =>
      h(
        "tr",
        {
          key: r.id,
          className: cx(selected.has(r.id) ? "dk-table__row--selected" : null),
          "aria-selected": props.selectable ? selected.has(r.id) : undefined,
        },
        props.selectable
          ? h(
              "td",
              { className: "dk-table__select" },
              h(Checkbox, {
                label: `행 선택: ${r.label}`,
                hideLabel: true,
                id: `t${auto}-${r.id}`,
                checked: selected.has(r.id),
                onChange: (on: boolean) => {
                  const next = new Set(selected);
                  if (on) next.add(r.id);
                  else next.delete(r.id);
                  setSelected(next);
                },
              }),
            )
          : null,
        ...props.columns.map((c, i) =>
          h(
            i === 0 ? "th" : "td",
            {
              key: c.key,
              scope: i === 0 ? "row" : undefined,
              className: cx(c.numeric ? "dk-table__num" : null),
            },
            r.cells[c.key] ?? null,
          ),
        ),
      ),
    );
  }

  return h(
    "div",
    {
      className: cx("dk-table-scroll", `dk-table--${props.density ?? "compact"}`),
      role: "region",
      "aria-label": props.caption,
      tabIndex: 0,
    },
    h(
      "table",
      { className: "dk-table", "aria-busy": state === "loading" ? true : undefined },
      h(
        "caption",
        { className: "dk-table__caption" },
        props.caption,
        props.count !== undefined
          ? h("span", { className: "dk-table__count" }, ` │ ${props.count}건`)
          : null,
      ),
      h("thead", null, header),
      h("tbody", null, ...body),
    ),
  );
}
