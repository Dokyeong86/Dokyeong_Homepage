/** Link — COMPONENTS §2. Native `<a href>`; no new-window option (spec: forbidden by default). */
import { type AnchorHTMLAttributes, type ReactNode, createElement as h } from "react";
import { cx, safeHref } from "../internal.ts";

export type LinkVariant = "inline" | "standalone" | "tick";

export interface LinkProps extends Omit<
  AnchorHTMLAttributes<HTMLAnchorElement>,
  "style" | "className" | "target" | "href"
> {
  href: string;
  variant?: LinkVariant;
  /** Appends ↗ and a screen-reader "(외부 사이트)". */
  external?: boolean;
  /** Current page (`aria-current="page"`). */
  current?: boolean;
  className?: string;
  children: ReactNode;
}

export function Link({
  href,
  variant = "inline",
  external = false,
  current = false,
  className,
  children,
  ...rest
}: LinkProps) {
  return h(
    "a",
    {
      ...rest,
      href: safeHref(href),
      rel: external ? "noopener noreferrer" : rest.rel,
      className: cx("dk-link", `dk-link--${variant}`, className),
      "aria-current": current ? "page" : undefined,
    },
    children,
    external
      ? h(
          "span",
          { className: "dk-link__external" },
          h("span", { "aria-hidden": true }, " ↗"),
          h("span", { className: "dk-visually-hidden" }, " (외부 사이트)"),
        )
      : null,
  );
}
