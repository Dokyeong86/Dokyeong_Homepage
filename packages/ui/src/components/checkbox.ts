"use client";
/**
 * Checkbox and Switch — COMPONENTS §5.
 * Checkbox: native `<input type="checkbox">` (Space toggles), indeterminate via the DOM property.
 * Switch: `<button role="switch" aria-checked>` (Space/Enter) + visible label + state text
 * "켜짐/꺼짐" so state is never conveyed by color alone.
 */
import {
  type ChangeEvent,
  type ReactNode,
  createElement as h,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { cx } from "../internal.ts";

export interface CheckboxProps {
  label: ReactNode;
  /** Visually hidden label (e.g. table row selection) — still the accessible name. */
  hideLabel?: boolean;
  checked?: boolean;
  defaultChecked?: boolean;
  indeterminate?: boolean;
  required?: boolean;
  disabled?: boolean;
  /** Error message (e.g. required consent not given). */
  error?: string;
  name?: string;
  value?: string;
  id?: string;
  className?: string;
  /** Extra description ids (e.g. a demo state label). */
  describedBy?: string;
  onChange?: (checked: boolean, event: ChangeEvent<HTMLInputElement>) => void;
}

export function Checkbox(props: CheckboxProps) {
  const auto = useId();
  const id = props.id ?? `c${auto}`;
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = props.indeterminate === true;
  }, [props.indeterminate]);
  const errorId = `${id}-error`;
  const described = [props.error ? errorId : null, props.describedBy ?? null]
    .filter(Boolean)
    .join(" ");
  return h(
    "div",
    { className: cx("dk-checkbox", props.error ? "dk-checkbox--invalid" : null, props.className) },
    h(
      "label",
      { className: "dk-checkbox__row", htmlFor: id },
      h("input", {
        ref,
        id,
        type: "checkbox",
        className: "dk-checkbox__input",
        name: props.name,
        value: props.value,
        checked: props.checked,
        defaultChecked: props.defaultChecked,
        required: props.required,
        disabled: props.disabled,
        "aria-invalid": props.error ? true : undefined,
        "aria-describedby": described.length > 0 ? described : undefined,
        "data-indeterminate": props.indeterminate ? "true" : undefined,
        onChange: (e: ChangeEvent<HTMLInputElement>) => props.onChange?.(e.target.checked, e),
      }),
      h("span", { className: "dk-checkbox__box", "aria-hidden": true }),
      h(
        "span",
        { className: cx("dk-checkbox__label", props.hideLabel ? "dk-visually-hidden" : null) },
        props.label,
      ),
    ),
    props.error ? h("p", { id: errorId, className: "dk-field__error" }, props.error) : null,
  );
}

export interface SwitchProps {
  label: string;
  checked?: boolean;
  defaultChecked?: boolean;
  /** Server update in flight: `aria-busy`, input ignored. */
  pending?: boolean;
  disabled?: boolean;
  id?: string;
  className?: string;
  describedBy?: string;
  onCheckedChange?: (checked: boolean) => void;
}

export function Switch(props: SwitchProps) {
  const auto = useId();
  const id = props.id ?? `s${auto}`;
  const [inner, setInner] = useState(props.defaultChecked ?? false);
  const on = props.checked ?? inner;
  const toggle = () => {
    if (props.pending || props.disabled) return;
    if (props.checked === undefined) setInner(!on);
    props.onCheckedChange?.(!on);
  };
  return h(
    "div",
    { className: cx("dk-switch", props.className) },
    h("label", { className: "dk-switch__label", htmlFor: id }, props.label),
    h(
      "button",
      {
        id,
        type: "button",
        role: "switch",
        className: "dk-switch__control",
        "aria-checked": on,
        "aria-busy": props.pending ? true : undefined,
        "aria-describedby": props.describedBy,
        disabled: props.disabled,
        onClick: toggle,
      },
      h(
        "span",
        { className: "dk-switch__track", "aria-hidden": true },
        h("span", { className: "dk-switch__knob" }),
      ),
    ),
    h("span", { className: "dk-switch__state", "aria-hidden": true }, on ? "켜짐" : "꺼짐"),
  );
}
