/**
 * Tag · Status chip — COMPONENTS §6. Static text; the dot never carries meaning alone.
 * Quest `rarity` is out of HP-017 scope (REVIEW-HP-014 m2: shared components use no quest token).
 */
import { type ReactNode, createElement as h } from "react";
import { cx } from "../internal.ts";

export type StatusTone = "success" | "warning" | "danger" | "neutral";

export function StatusChip({ tone, children }: { tone: StatusTone; children: ReactNode }) {
  return h(
    "span",
    { className: cx("dk-chip", "dk-chip--status", `dk-chip--${tone}`) },
    h("span", { className: "dk-chip__dot", "aria-hidden": true }),
    h("span", { className: "dk-chip__label" }, children),
  );
}

export type TagVariant = "tag" | "location" | "count";

export interface TagProps {
  variant?: TagVariant;
  children: ReactNode;
  /** Renders a quiet remove button "태그 제거: {label}" inside the tag. */
  onRemove?: () => void;
  /** Plain-text label used in the remove button name. */
  removeLabel?: string;
}

export function Tag({ variant = "tag", children, onRemove, removeLabel }: TagProps) {
  return h(
    "span",
    { className: cx("dk-chip", `dk-chip--${variant}`) },
    variant === "location"
      ? h("span", { className: "dk-chip__tick", "aria-hidden": true }, "│")
      : null,
    h("span", { className: "dk-chip__label" }, children),
    onRemove
      ? h(
          "button",
          {
            type: "button",
            className: "dk-chip__remove",
            "aria-label": `태그 제거: ${removeLabel ?? ""}`,
            onClick: onRemove,
          },
          h("span", { "aria-hidden": true }, "×"),
        )
      : null,
  );
}
