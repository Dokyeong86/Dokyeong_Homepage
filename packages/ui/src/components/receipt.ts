"use client";
/**
 * Access Receipt — COMPONENTS §13. Rows are generated from the connection's real scope list and
 * retention policy (`receiptRows`), never hand-written, in the fixed order ①–⑨. Unknown values
 * (error) disable the connect button with a visible reason: never connect with unknown scopes.
 */
import { type ReactNode, createElement as h, useCallback, useId, useRef, useState } from "react";
import { cx, formatTick } from "../internal.ts";
import { Button } from "./button.ts";
import { StatusChip, type StatusTone, Tag } from "./chip.ts";
import { Dialog } from "./dialog.ts";

export interface ScopeGrant {
  /** Plain-language meaning. */
  plain: string;
  /** Raw OAuth scope, shown in mono. */
  scope: string;
  /** scope-change variant: added or removed by this request. */
  change?: "added" | "removed";
}

export interface ConnectionPolicy {
  source: string;
  scopes: readonly ScopeGrant[];
  readOnly: boolean;
  stores: string;
  doesNotStore: string;
  retention: string;
  encryption: { atRest: string; inTransit: string };
  location: "로컬" | "클라우드";
  revoke: { how: string; deletes: string; within: string };
  lastSync?: { at: Date; timeZone: string };
  status: { tone: StatusTone; label: string };
}

export interface ReceiptRow {
  label: string;
  value: ReactNode;
}

/** ①–⑨ in the order COMPONENTS §13 fixes. ⑨ only when connected. */
export function receiptRows(p: ConnectionPolicy, connected: boolean): ReceiptRow[] {
  const rows: ReceiptRow[] = [
    {
      label: "요청 권한",
      value: h(
        "ul",
        { className: "dk-receipt__scopes" },
        ...p.scopes.map((s) =>
          h(
            "li",
            { key: s.scope },
            s.plain,
            " ",
            h("code", { className: "dk-receipt__code" }, s.scope),
            s.change
              ? h(Tag, { key: "chg", children: s.change === "added" ? "추가" : "제거" })
              : null,
          ),
        ),
      ),
    },
    { label: "접근 방식", value: p.readOnly ? "읽기 전용" : "쓰기 포함(확인 후에만)" },
    { label: "저장하는 데이터", value: p.stores },
    { label: "저장하지 않는 데이터", value: p.doesNotStore },
    { label: "보관 기간", value: p.retention },
    {
      label: "암호화",
      value: `저장 시 ${p.encryption.atRest} · 전송 시 ${p.encryption.inTransit}`,
    },
    { label: "데이터 위치", value: p.location },
    { label: "해제 방법", value: `${p.revoke.how} — ${p.revoke.deletes}, ${p.revoke.within}` },
  ];
  if (connected && p.lastSync) {
    rows.push({
      label: "마지막 동기화",
      value: h(
        "span",
        { className: "dk-receipt__tick" },
        `│ ${formatTick(p.lastSync.at, p.lastSync.timeZone)}`,
      ),
    });
  }
  return rows;
}

export type ReceiptVariant = "request" | "connected" | "scope-change";

export interface AccessReceiptProps {
  variant: ReceiptVariant;
  /** Missing while loading or when the policy could not be read. */
  policy?: ConnectionPolicy;
  /** Source name to show while loading or on error. */
  sourceName: string;
  state?: "default" | "loading" | "error";
  /** Shown when `state="error"`. */
  errorMessage?: string;
  onConnect?: () => void;
  onCancel?: () => void;
  onDisconnect?: () => void;
}

const LABELS = [
  "요청 권한",
  "접근 방식",
  "저장하는 데이터",
  "저장하지 않는 데이터",
  "보관 기간",
  "암호화",
  "데이터 위치",
  "해제 방법",
];

export function AccessReceipt(props: AccessReceiptProps) {
  const auto = useId();
  const titleId = `r${auto}-title`;
  const reasonId = `r${auto}-reason`;
  const [confirm, setConfirm] = useState(false);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => setConfirm(false), []);
  const state = props.state ?? "default";
  const ready = state === "default" && props.policy !== undefined;
  const rows: ReceiptRow[] =
    ready && props.policy
      ? receiptRows(props.policy, props.variant === "connected")
      : LABELS.map((label) => ({
          label,
          value: state === "loading" ? h("span", { "aria-hidden": true }, "···") : "불러오지 못함",
        }));
  const connected = props.variant === "connected";
  const status = props.policy?.status;
  return h(
    "section",
    {
      className: cx("dk-receipt"),
      "aria-labelledby": titleId,
      "aria-busy": state === "loading" ? true : undefined,
    },
    h(
      "header",
      { className: "dk-receipt__head" },
      h(
        "h3",
        { id: titleId, className: "dk-receipt__title" },
        props.policy?.source ?? props.sourceName,
      ),
      h(
        "span",
        { className: "dk-receipt__chips", "aria-live": "polite" },
        status ? h(StatusChip, { tone: status.tone, children: status.label }) : null,
        props.policy ? h(Tag, { variant: "location", children: props.policy.location }) : null,
      ),
    ),
    h(
      "dl",
      { className: "dk-receipt__rows" },
      ...rows.flatMap((r) => [
        h("dt", { key: `t-${r.label}`, className: "dk-receipt__label" }, r.label),
        h("dd", { key: `d-${r.label}`, className: "dk-receipt__value" }, r.value),
      ]),
    ),
    state === "error"
      ? h(
          "p",
          { id: reasonId, className: "dk-receipt__reason" },
          props.errorMessage ?? "권한 정보를 불러오지 못해 연결할 수 없습니다.",
        )
      : null,
    h(
      "footer",
      { className: "dk-receipt__actions" },
      connected
        ? h(Button, {
            variant: "danger",
            onClick: () => setConfirm(true),
            disabled: !ready,
            children: "연결 해제",
          })
        : [
            h(Button, {
              key: "cancel",
              variant: "secondary",
              onClick: props.onCancel,
              children: "취소",
            }),
            h(Button, {
              key: "go",
              variant: "primary",
              disabled: !ready,
              "aria-describedby": state === "error" ? reasonId : undefined,
              onClick: props.onConnect,
              children: "권한 확인 후 연결",
            }),
          ],
    ),
    connected && props.policy
      ? h(Dialog, {
          open: confirm,
          onClose: close,
          variant: "alert",
          title: `${props.policy.source} 연결을 해제할까요?`,
          description: `${props.policy.revoke.deletes}. ${props.policy.revoke.within}.`,
          initialFocus: cancelRef,
          actions: [
            h(Button, {
              key: "c",
              ref: cancelRef,
              variant: "secondary",
              onClick: close,
              children: "취소",
            }),
            h(Button, {
              key: "d",
              variant: "danger",
              onClick: () => {
                close();
                props.onDisconnect?.();
              },
              children: "연결 해제",
            }),
          ],
        })
      : null,
  );
}
