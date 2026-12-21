"use client";
/**
 * Dialog and Sheet — COMPONENTS §10. Native `<dialog>` + `showModal()`; initial focus (alert →
 * the cancel button), Tab trap, Esc closes (the native `cancel` event is routed to `onClose`),
 * focus returns to the element that opened it. Non-modal Sheet = `<aside aria-label>` without
 * a trap. No inline styles: motion lives in CSS and stops under reduced motion.
 */
import {
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
  createElement as h,
  useEffect,
  useId,
  useRef,
} from "react";
import { cx } from "../internal.ts";

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function focusables(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE));
}

function trapTab(e: KeyboardEvent<HTMLElement>) {
  if (e.key !== "Tab") return;
  const list = focusables(e.currentTarget);
  const first = list[0];
  const last = list[list.length - 1];
  if (!first || !last) return;
  const active = document.activeElement;
  if (e.shiftKey && (active === first || !e.currentTarget.contains(active))) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && active === last) {
    e.preventDefault();
    first.focus();
  }
}

/** Opens/closes a native dialog with focus capture and restore. */
function useModal(
  open: boolean,
  onClose: () => void,
  initialFocus?: RefObject<HTMLElement | null>,
) {
  const ref = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      opener.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
      dialog.showModal();
      const target =
        initialFocus?.current ??
        dialog.querySelector<HTMLElement>("input, select, textarea") ??
        dialog.querySelector<HTMLElement>(".dk-dialog__title");
      target?.focus();
    } else if (!open && dialog.open) {
      dialog.close();
      opener.current?.focus();
      opener.current = null;
    }
  }, [open, initialFocus]);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const cancel = (e: Event) => {
      e.preventDefault(); // React state stays the source of truth
      onClose();
    };
    dialog.addEventListener("cancel", cancel);
    return () => dialog.removeEventListener("cancel", cancel);
  }, [onClose]);
  return ref;
}

export interface DialogProps {
  open: boolean;
  onClose: () => void;
  /** A question or an action ("Google Calendar 연결을 해제할까요?"). */
  title: string;
  description?: ReactNode;
  children?: ReactNode;
  /** Action buttons, secondary first then primary (right-aligned). */
  actions?: ReactNode;
  /** `alert` = destructive confirmation (`role="alertdialog"`). */
  variant?: "default" | "alert";
  size?: "sm" | "md";
  /** Element to focus on open — required for `alert` (the cancel button). */
  initialFocus?: RefObject<HTMLElement | null>;
  className?: string;
}

function body(
  ids: { title: string; desc: string },
  props: Pick<DialogProps, "title" | "description" | "children" | "actions" | "onClose">,
) {
  return [
    h(
      "div",
      { key: "head", className: "dk-dialog__head" },
      h("h2", { id: ids.title, className: "dk-dialog__title", tabIndex: -1 }, props.title),
      h(
        "button",
        {
          type: "button",
          className: "dk-dialog__close",
          "aria-label": "닫기",
          onClick: props.onClose,
        },
        h("span", { "aria-hidden": true }, "×"),
      ),
    ),
    props.description
      ? h("div", { key: "desc", id: ids.desc, className: "dk-dialog__desc" }, props.description)
      : null,
    props.children ? h("div", { key: "body", className: "dk-dialog__body" }, props.children) : null,
    props.actions
      ? h("div", { key: "actions", className: "dk-dialog__actions" }, props.actions)
      : null,
  ];
}

export function Dialog(props: DialogProps) {
  const auto = useId();
  const ids = { title: `d${auto}-title`, desc: `d${auto}-desc` };
  const ref = useModal(props.open, props.onClose, props.initialFocus);
  return h(
    "dialog",
    {
      ref,
      className: cx("dk-dialog", `dk-dialog--${props.size ?? "sm"}`, props.className),
      role: props.variant === "alert" ? "alertdialog" : undefined,
      "aria-labelledby": ids.title,
      "aria-describedby": props.description ? ids.desc : undefined,
      "aria-modal": "true",
      onKeyDown: trapTab,
    },
    ...body(ids, props),
  );
}

export interface SheetProps extends Omit<DialogProps, "variant" | "size"> {
  /** Non-modal: `<aside aria-label>`, no backdrop, no focus trap, Esc closes. */
  modal?: boolean;
}

export function Sheet(props: SheetProps) {
  const auto = useId();
  const ids = { title: `s${auto}-title`, desc: `s${auto}-desc` };
  const modal = props.modal !== false;
  const ref = useModal(modal && props.open, props.onClose, props.initialFocus);
  const opener = useRef<HTMLElement | null>(null);
  const titleId = ids.title;
  useEffect(() => {
    if (modal) return;
    if (props.open) {
      opener.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
      document.getElementById(titleId)?.focus();
    } else if (opener.current) {
      opener.current.focus();
      opener.current = null;
    }
  }, [modal, props.open, titleId]);
  if (modal) {
    return h(
      "dialog",
      {
        ref,
        className: cx("dk-dialog", "dk-sheet", props.className),
        "aria-labelledby": ids.title,
        "aria-describedby": props.description ? ids.desc : undefined,
        "aria-modal": "true",
        onKeyDown: trapTab,
      },
      ...body(ids, props),
    );
  }
  if (!props.open) return null;
  return h(
    "aside",
    {
      className: cx("dk-sheet", "dk-sheet--non-modal", props.className),
      "aria-label": props.title,
      onKeyDown: (e: KeyboardEvent<HTMLElement>) => {
        if (e.key === "Escape") props.onClose();
      },
    },
    ...body(ids, props),
  );
}
