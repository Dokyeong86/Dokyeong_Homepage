/** Button — COMPONENTS §1. Native `<button>`; no `style` prop (CSP `style-src 'self'`). */
import {
  type ButtonHTMLAttributes,
  type MouseEvent,
  type ReactNode,
  type Ref,
  createElement as h,
} from "react";
import { cx } from "../internal.ts";

export type ButtonVariant = "primary" | "secondary" | "quiet" | "danger";
export type ButtonSize = "sm" | "md" | "lg";

type NativeProps = Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  "style" | "className" | "children" | "type" | "aria-pressed" | "aria-busy"
>;

interface CommonProps extends NativeProps {
  variant?: ButtonVariant;
  size?: ButtonSize;
  type?: "button" | "submit" | "reset";
  /** Keeps the label, adds `···` and `aria-busy`; clicks are ignored while loading. */
  loading?: boolean;
  /** Toggle buttons only (`aria-pressed`). */
  pressed?: boolean;
  /** Icon before the label (decorative, hidden from assistive technology). */
  icon?: ReactNode;
  className?: string;
  ref?: Ref<HTMLButtonElement>;
}

/** A button with a visible label, or an icon-only button that must have `aria-label`. */
export type ButtonProps =
  | (CommonProps & { children: ReactNode })
  | (CommonProps & { children?: undefined; icon: ReactNode; "aria-label": string });

export function Button(props: ButtonProps) {
  const {
    variant = "secondary",
    size = "md",
    type = "button",
    loading = false,
    pressed,
    icon,
    className,
    children,
    onClick,
    ...rest
  } = props;
  const handleClick = (e: MouseEvent<HTMLButtonElement>) => {
    if (loading) {
      e.preventDefault();
      return;
    }
    onClick?.(e);
  };
  return h(
    "button",
    {
      ...rest,
      type,
      className: cx("dk-button", `dk-button--${variant}`, `dk-button--${size}`, className),
      "aria-busy": loading ? true : undefined,
      "aria-pressed": pressed,
      onClick: handleClick,
    },
    icon === undefined
      ? null
      : h("span", { className: "dk-button__icon", "aria-hidden": true }, icon),
    children === undefined ? null : h("span", { className: "dk-button__label" }, children),
    loading ? h("span", { className: "dk-button__busy", "aria-hidden": true }, "···") : null,
  );
}
