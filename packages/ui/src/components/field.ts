"use client";
/**
 * TextField (COMPONENTS §3) and Select (§4, native only — combobox is a Known gap).
 * Label above, "(필수)" as text, help and error linked with `aria-describedby`, `aria-invalid`.
 */
import {
  type ChangeEvent,
  type FocusEvent,
  type ReactNode,
  createElement as h,
  useId,
  useState,
} from "react";
import { cx } from "../internal.ts";

interface FieldFrame {
  label: string;
  required?: boolean;
  help?: string;
  /** Error message: what is wrong and how to fix it. */
  error?: string;
  disabled?: boolean;
  name?: string;
  id?: string;
  className?: string;
}

function frame(
  base: string | undefined,
  props: FieldFrame,
  ids: { input: string; help: string; error: string },
  control: ReactNode,
) {
  return h(
    "div",
    { className: cx("dk-field", base, props.error ? "dk-field--invalid" : null, props.className) },
    h(
      "label",
      { className: "dk-field__label", htmlFor: ids.input },
      props.label,
      props.required ? h("span", { className: "dk-field__required" }, " (필수)") : null,
    ),
    control,
    props.help ? h("p", { id: ids.help, className: "dk-field__help" }, props.help) : null,
    props.error
      ? h(
          "p",
          { id: ids.error, className: "dk-field__error" },
          h("span", { className: "dk-field__error-icon", "aria-hidden": true }, "!"),
          " ",
          props.error,
        )
      : null,
  );
}

function useFieldIds(id: string | undefined) {
  const auto = useId();
  const input = id ?? `f${auto}`;
  return { input, help: `${input}-help`, error: `${input}-error` };
}

function describedBy(props: FieldFrame, ids: { help: string; error: string }): string | undefined {
  const list = [props.help ? ids.help : null, props.error ? ids.error : null].filter(Boolean);
  return list.length > 0 ? list.join(" ") : undefined;
}

export type TextFieldType = "text" | "email" | "password" | "search";

export interface TextFieldProps extends FieldFrame {
  type?: TextFieldType;
  /** Renders a `<textarea>` instead of `<input>`. */
  multiline?: boolean;
  readOnly?: boolean;
  value?: string;
  defaultValue?: string;
  autoComplete?: string;
  onChange?: (value: string, event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => void;
  /** Validation runs on blur or submit, never while typing. */
  onBlur?: (event: FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => void;
}

export function TextField(props: TextFieldProps) {
  const ids = useFieldIds(props.id);
  const [revealed, setRevealed] = useState(false);
  const isPassword = props.type === "password" && !props.multiline;
  const common = {
    id: ids.input,
    name: props.name,
    className: "dk-field__input",
    required: props.required,
    disabled: props.disabled,
    readOnly: props.readOnly,
    value: props.value,
    defaultValue: props.defaultValue,
    autoComplete: props.autoComplete,
    "aria-invalid": props.error ? true : undefined,
    "aria-describedby": describedBy(props, ids),
    onChange: (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      props.onChange?.(e.target.value, e),
    onBlur: props.onBlur,
  };
  const control = props.multiline
    ? h("textarea", { ...common, rows: 3 })
    : h(
        "div",
        { className: "dk-field__box" },
        h("input", {
          ...common,
          type: isPassword && revealed ? "text" : (props.type ?? "text"),
        }),
        isPassword
          ? h(
              "button",
              {
                type: "button",
                className: "dk-field__reveal",
                "aria-pressed": revealed,
                "aria-controls": ids.input,
                disabled: props.disabled,
                onClick: () => setRevealed((v) => !v),
              },
              revealed ? "비밀번호 숨기기" : "비밀번호 보기",
            )
          : null,
      );
  return frame(
    cx("dk-textfield", props.readOnly ? "dk-field--readonly" : null),
    props,
    ids,
    control,
  );
}

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectProps extends FieldFrame {
  options: readonly SelectOption[];
  /** Optional first option with an empty value (e.g. "선택하세요"). */
  placeholder?: string;
  value?: string;
  defaultValue?: string;
  onChange?: (value: string, event: ChangeEvent<HTMLSelectElement>) => void;
}

export function Select(props: SelectProps) {
  const ids = useFieldIds(props.id);
  const control = h(
    "div",
    { className: "dk-field__box dk-select__box" },
    h(
      "select",
      {
        id: ids.input,
        name: props.name,
        className: "dk-field__input dk-select__input",
        required: props.required,
        disabled: props.disabled,
        value: props.value,
        defaultValue: props.defaultValue,
        "aria-invalid": props.error ? true : undefined,
        "aria-describedby": describedBy(props, ids),
        onChange: (e: ChangeEvent<HTMLSelectElement>) => props.onChange?.(e.target.value, e),
      },
      props.placeholder !== undefined ? h("option", { value: "" }, props.placeholder) : null,
      ...props.options.map((o) =>
        h("option", { key: o.value, value: o.value, disabled: o.disabled }, o.label),
      ),
    ),
    h("span", { className: "dk-select__chevron", "aria-hidden": true }, "▾"),
  );
  return frame("dk-select", props, ids, control);
}
