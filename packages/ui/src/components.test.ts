/** Markup and ARIA of the components (COMPONENTS.md), rendered with react-dom/server. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createElement as h, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  AccessReceipt,
  Button,
  Checkbox,
  DataTable,
  Dialog,
  Link,
  ProvenanceList,
  ProvenanceMarker,
  ProvenanceUnverified,
  Select,
  Sheet,
  StatusChip,
  Switch,
  Tag,
  TextField,
  formatSpoken,
  formatTick,
  receiptRows,
  type ConnectionPolicy,
} from "./index.ts";

const html = (el: ReactElement) => renderToStaticMarkup(el);
const noop = () => {};

const POLICY: ConnectionPolicy = {
  source: "예시 캘린더",
  scopes: [
    { plain: "일정 읽기", scope: "calendar.readonly" },
    { plain: "일정 쓰기", scope: "calendar.events", change: "added" },
  ],
  readOnly: true,
  stores: "일정 제목·시간",
  doesNotStore: "첨부 파일",
  retention: "연결 해제 후 30일",
  encryption: { atRest: "AES-256", inTransit: "TLS 1.3" },
  location: "클라우드",
  revoke: { how: "설정에서 연결 해제", deletes: "가져온 일정 전부 삭제", within: "24시간 안에" },
  lastSync: { at: new Date("2026-12-12T00:12:00Z"), timeZone: "Asia/Seoul" },
  status: { tone: "success", label: "동기화됨" },
};

test("no component renders a style attribute (CSP style-src 'self')", () => {
  const all = [
    h(Button, { variant: "primary", loading: true, children: "저장" }),
    h(Link, { href: "/x", external: true, children: "원문" }),
    h(TextField, { label: "이름", type: "password", error: "필수", help: "도움" }),
    h(Select, { label: "정렬", options: [{ value: "a", label: "A" }] }),
    h(Checkbox, { label: "동의", indeterminate: true }),
    h(Switch, { label: "알림" }),
    h(StatusChip, { tone: "danger", children: "오류" }),
    h(Tag, { variant: "location", children: "로컬" }),
    h(ProvenanceMarker, {
      scope: "a",
      index: 1,
      source: "S",
      fetchedAt: new Date(0),
      timeZone: "UTC",
    }),
    h(AccessReceipt, { variant: "connected", policy: POLICY, sourceName: "예시 캘린더" }),
    h(DataTable, { caption: "표", columns: [{ key: "a", header: "A" }], rows: [], state: "empty" }),
    h(Dialog, { open: false, onClose: noop, title: "제목" }),
  ];
  for (const el of all) assert.doesNotMatch(html(el), /\sstyle=/);
});

test("Button: native type, variants, loading keeps label + aria-busy, toggle, icon-only name", () => {
  const out = html(h(Button, { variant: "danger", size: "sm", loading: true, children: "삭제" }));
  assert.match(
    out,
    /^<button type="button" class="dk-button dk-button--danger dk-button--sm" aria-busy="true"/,
  );
  assert.match(out, /삭제<\/span><span class="dk-button__busy" aria-hidden="true">···/);
  assert.match(html(h(Button, { pressed: true, children: "굵게" })), /aria-pressed="true"/);
  const icon = html(h(Button, { icon: "×", "aria-label": "닫기" }));
  assert.match(icon, /aria-label="닫기"/);
  assert.match(icon, /<span class="dk-button__icon" aria-hidden="true">×/);
});

test("Link: current page, external marker for screen readers, unsafe schemes refused", () => {
  assert.match(html(h(Link, { href: "/a", current: true, children: "홈" })), /aria-current="page"/);
  const ext = html(
    h(Link, { href: "https://e.x", external: true, variant: "standalone", children: "원문" }),
  );
  assert.match(ext, /rel="noopener noreferrer"/);
  assert.match(
    ext,
    /<span aria-hidden="true"> ↗<\/span><span class="dk-visually-hidden"> \(외부 사이트\)/,
  );
  assert.doesNotMatch(ext, /target=/);
  assert.throws(() => html(h(Link, { href: "javascript:alert(1)", children: "x" })), RangeError);
});

test("TextField: label for, required text, describedby help+error, aria-invalid, password toggle", () => {
  const out = html(
    h(TextField, {
      id: "pw",
      label: "비밀번호",
      type: "password",
      required: true,
      help: "8자 이상",
      error: "너무 짧습니다",
    }),
  );
  assert.match(
    out,
    /<label class="dk-field__label" for="pw">비밀번호<span class="dk-field__required"> \(필수\)/,
  );
  assert.match(out, /aria-invalid="true" aria-describedby="pw-help pw-error"/);
  assert.match(
    out,
    /<button type="button" class="dk-field__reveal" aria-pressed="false" aria-controls="pw">비밀번호 보기/,
  );
  assert.match(html(h(TextField, { label: "메모", multiline: true })), /<textarea/);
  assert.match(
    html(h(TextField, { label: "ID", readOnly: true, value: "x" })),
    /readOnly=""|readonly=""/,
  );
});

test("Select: native select with placeholder, options, decorative chevron", () => {
  const out = html(
    h(Select, {
      id: "s",
      label: "정렬",
      placeholder: "선택하세요",
      options: [
        { value: "new", label: "최신순" },
        { value: "old", label: "오래된순", disabled: true },
      ],
    }),
  );
  assert.match(out, /<select id="s"/);
  assert.match(
    out,
    /<option value="">선택하세요<\/option><option value="new">최신순<\/option><option value="old" disabled="">/,
  );
  assert.match(out, /<span class="dk-select__chevron" aria-hidden="true">▾/);
});

test("Checkbox and Switch semantics", () => {
  const cb = html(
    h(Checkbox, { id: "c", label: "동의", error: "동의가 필요합니다", required: true }),
  );
  assert.match(cb, /<label class="dk-checkbox__row" for="c"><input id="c" type="checkbox"/);
  assert.match(cb, /aria-invalid="true" aria-describedby="c-error"/);
  assert.match(
    html(h(Checkbox, { label: "모두", indeterminate: true })),
    /data-indeterminate="true"/,
  );
  const sw = html(
    h(Switch, { id: "n", label: "브리핑 알림", defaultChecked: true, pending: true }),
  );
  assert.match(sw, /<label class="dk-switch__label" for="n">브리핑 알림<\/label>/);
  assert.match(
    sw,
    /<button id="n" type="button" role="switch" class="dk-switch__control" aria-checked="true" aria-busy="true"/,
  );
  assert.match(sw, /aria-hidden="true">켜짐<\/span>/);
});

test("Chips: text label always present, remove button named", () => {
  assert.match(
    html(h(StatusChip, { tone: "warning", children: "만료 7일 전" })),
    /dk-chip--warning.*aria-hidden="true"><\/span><span class="dk-chip__label">만료 7일 전/,
  );
  assert.match(
    html(h(Tag, { children: "디자인", onRemove: noop, removeLabel: "디자인" })),
    /aria-label="태그 제거: 디자인"/,
  );
});

test("Provenance: marker label, item ids, tick time format, unverified chip", () => {
  const at = new Date("2026-12-12T00:12:00Z");
  assert.equal(formatTick(at, "Asia/Seoul"), "2026-12-12 09:12");
  assert.equal(formatSpoken(at, "Asia/Seoul"), "12월 12일 09:12");
  const m = html(
    h(ProvenanceMarker, {
      scope: "ans",
      index: 1,
      source: "Google Calendar",
      fetchedAt: at,
      timeZone: "Asia/Seoul",
    }),
  );
  assert.match(
    m,
    /href="#ans-src-1" class="dk-tick-marker" aria-label="출처 1: Google Calendar, 12월 12일 09:12">\[1\]<\/a>/,
  );
  const list = html(
    h(ProvenanceList, {
      scope: "ans",
      timeZone: "Asia/Seoul",
      activeIndex: 1,
      items: [
        {
          index: 1,
          source: "Google Calendar",
          fetchedAt: at,
          excerpt: "주간 회의",
          href: "https://e.x/1",
          staleSince: at,
        },
      ],
    }),
  );
  assert.match(list, /<aside class="dk-provenance" aria-label="근거"><ol/);
  assert.match(
    list,
    /<li id="ans-src-1" tabindex="-1" class="dk-provenance__item dk-provenance__item--active" aria-current="true">/,
  );
  assert.match(
    list,
    /SRC · Google Calendar · <time dateTime="2026-12-12T00:12:00.000Z">2026-12-12 09:12<\/time>/,
  );
  assert.match(list, /원문 변경 가능 · 2026-12-12 09:12/);
  assert.match(html(h(ProvenanceUnverified)), /dk-chip--neutral.*미확인/);
});

test("Access Receipt: rows generated in the fixed order, error disables connect with a reason", () => {
  assert.deepEqual(
    receiptRows(POLICY, true).map((r) => r.label),
    [
      "요청 권한",
      "접근 방식",
      "저장하는 데이터",
      "저장하지 않는 데이터",
      "보관 기간",
      "암호화",
      "데이터 위치",
      "해제 방법",
      "마지막 동기화",
    ],
  );
  assert.equal(receiptRows(POLICY, false).length, 8);
  const req = html(h(AccessReceipt, { variant: "scope-change", policy: POLICY, sourceName: "x" }));
  assert.match(req, /<code class="dk-receipt__code">calendar.readonly<\/code>/);
  assert.match(req, /추가<\/span>/);
  assert.match(req, /권한 확인 후 연결/);
  const err = html(
    h(AccessReceipt, { variant: "request", sourceName: "예시 캘린더", state: "error" }),
  );
  assert.match(
    err,
    /<button disabled="" aria-describedby="[^"]+-reason" type="button" class="dk-button dk-button--primary/,
  );
  assert.match(err, /권한 정보를 불러오지 못해 연결할 수 없습니다/);
  assert.match(
    html(h(AccessReceipt, { variant: "request", sourceName: "x", state: "loading" })),
    /aria-busy="true"/,
  );
  assert.match(
    html(h(AccessReceipt, { variant: "connected", policy: POLICY, sourceName: "x" })),
    /연결 해제/,
  );
});

test("Data table: caption count, scope, aria-sort only on the sorted column, selection, states", () => {
  const props = {
    caption: "연결된 소스",
    count: 2,
    columns: [
      { key: "name", header: "이름", sortable: true },
      { key: "items", header: "항목", numeric: true, sortable: true },
    ],
    rows: [
      { id: "a", label: "캘린더", cells: { name: "캘린더", items: 128 } },
      { id: "b", label: "메일", cells: { name: "메일", items: 64 } },
    ],
    sort: { key: "items", direction: "descending" as const },
    selectable: true,
    selected: new Set(["a"]),
  };
  const out = html(h(DataTable, props));
  assert.match(
    out,
    /<div class="dk-table-scroll dk-table--compact" role="region" aria-label="연결된 소스" tabindex="0">/,
  );
  assert.match(
    out,
    /<caption class="dk-table__caption">연결된 소스<span class="dk-table__count"> │ 2건/,
  );
  assert.equal((out.match(/aria-sort=/g) ?? []).length, 1);
  assert.match(out, /aria-sort="descending"><button type="button" class="dk-table__sort">항목/);
  assert.match(out, /<th scope="row">캘린더<\/th>/);
  assert.match(out, /행 선택: 캘린더/);
  assert.match(out, /aria-selected="true"/);
  assert.match(
    out,
    /data-indeterminate="true"/,
    "header checkbox is mixed when 1 of 2 rows is selected",
  );
  assert.match(
    html(h(DataTable, { ...props, state: "loading" })),
    /<table class="dk-table" aria-busy="true">/,
  );
  assert.match(html(h(DataTable, { ...props, state: "error", onRetry: noop })), /다시 시도/);
});

test("Dialog and Sheet markup", () => {
  const d = html(
    h(Dialog, {
      open: false,
      onClose: noop,
      title: "연결을 해제할까요?",
      description: "삭제됩니다",
      variant: "alert",
    }),
  );
  assert.match(
    d,
    /<dialog class="dk-dialog dk-dialog--sm" role="alertdialog" aria-labelledby="[^"]+-title" aria-describedby="[^"]+-desc" aria-modal="true">/,
  );
  assert.match(
    d,
    /<h2 id="[^"]+-title" class="dk-dialog__title" tabindex="-1">연결을 해제할까요\?/,
  );
  assert.match(d, /aria-label="닫기"/);
  assert.match(
    html(h(Sheet, { open: false, onClose: noop, title: "출처" })),
    /<dialog class="dk-dialog dk-sheet"/,
  );
  assert.equal(html(h(Sheet, { open: false, onClose: noop, title: "출처", modal: false })), "");
  assert.match(
    html(h(Sheet, { open: true, onClose: noop, title: "출처", modal: false })),
    /<aside class="dk-sheet dk-sheet--non-modal" aria-label="출처">/,
  );
});
