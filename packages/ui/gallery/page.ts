"use client";
/**
 * Component gallery page (docs/design/system/GALLERY.md v1.2.0, HP-017 + HP-013(b)).
 * Same DOM for the three theme pages; the theme is fixed on <html> by the HTML file. Rendered to
 * static HTML at build time and hydrated by gallery.js for the interactive demos (dialogs,
 * switches, table sorting, provenance focus). Token values come from the generated tokens.ts.
 */
import { type ReactNode, createElement as h, useCallback, useRef, useState } from "react";
import {
  type GlobalTokenName,
  type ThemeMode,
  type ThemeName,
  cssVarNames,
  globalTokens,
  themeTokens,
} from "@dokyeong/design-tokens/tokens.ts";
import {
  AccessReceipt,
  Button,
  type ButtonVariant,
  Checkbox,
  DataTable,
  Dialog,
  Link,
  ProvenanceList,
  ProvenanceMarker,
  ProvenanceUnverified,
  Select,
  Sheet,
  type SortDirection,
  StatusChip,
  Switch,
  Tag,
  TextField,
} from "../src/index.ts";
import {
  COLUMNS,
  POLICY,
  POLICY_REQUEST,
  POLICY_SCOPE_CHANGE,
  ROWS,
  SOURCES,
  TIME_ZONE,
} from "./fixtures.ts";

export type GalleryTheme = "instrument-light" | "instrument-dark" | "quest";

export const GALLERY_THEMES: Readonly<
  Record<
    GalleryTheme,
    { label: string; mode: ThemeMode; theme: ThemeName; dataMode?: "light" | "dark" }
  >
> = {
  "instrument-light": {
    label: "Instrument · 라이트",
    mode: "instrument.light",
    theme: "instrument",
    dataMode: "light",
  },
  "instrument-dark": {
    label: "Instrument · 다크",
    mode: "instrument.dark",
    theme: "instrument",
    dataMode: "dark",
  },
  quest: { label: "Quest", mode: "quest.dark", theme: "quest" },
};

export const DESIGN_SYSTEM_VERSION = "v1.2.0";

const COMPONENT_SECTIONS: ReadonlyArray<[string, string, string]> = [
  ["button", "Button", "§1"],
  ["link", "Link", "§2"],
  ["textfield", "TextField", "§3"],
  ["select", "Select", "§4"],
  ["checkbox", "Checkbox · Switch", "§5"],
  ["chip", "Tag · Status chip", "§6"],
  ["table", "Data table", "§9"],
  ["dialog", "Dialog · Sheet", "§10"],
  ["provenance", "Provenance Tick", "§12"],
  ["receipt", "Access Receipt", "§13"],
];

// ---------------------------------------------------------------------------------------------
// Layout helpers
// ---------------------------------------------------------------------------------------------

function Section(props: { id: string; title: string; spec?: string; children?: ReactNode }) {
  return h(
    "section",
    { id: props.id, className: "g-section", "aria-labelledby": `${props.id}-title` },
    h(
      "h2",
      { id: `${props.id}-title`, className: "g-section__title" },
      props.title,
      props.spec ? h("span", { className: "g-tick" }, ` COMPONENTS.md ${props.spec}`) : null,
    ),
    props.children,
  );
}

function Variant(props: { title: string; wide?: boolean; children?: ReactNode }) {
  return h(
    "div",
    { className: "g-variant" },
    h("h3", { className: "g-variant__title" }, props.title),
    h("div", { className: props.wide ? "g-blocks" : "g-grid" }, props.children),
  );
}

/** A grid cell: the demo plus its state name (id usable for aria-describedby). */
function Cell(props: { id: string; state: string; children?: ReactNode }) {
  return h(
    "figure",
    { className: "g-cell" },
    h("div", { className: "g-cell__demo" }, props.children),
    h("figcaption", { id: props.id, className: "g-cell__state" }, props.state),
  );
}

function Interaction() {
  return h(
    "p",
    { className: "g-tick g-note" },
    "hover · active · focus-visible: 상호작용 캡처(GALLERY §5)",
  );
}

function Example() {
  return h(StatusChip, { tone: "neutral", children: "예시 데이터" });
}

// ---------------------------------------------------------------------------------------------
// ① Tokens
// ---------------------------------------------------------------------------------------------

const COLOR_GROUPS: ReadonlyArray<[string, RegExp]> = [
  ["배경", /^color\.bg\./],
  ["글자", /^color\.text\./],
  ["선", /^color\.line\./],
  ["행동 · 링크 · 포커스", /^color\.(action|link|focus)\./],
  ["상태", /^color\.status\./],
  ["Quest 전용", /^color\.quest\./],
  ["그림자", /^shadow\./],
];

const TEXT_SAMPLE = /^color\.(text|link|status)\./;

function Sample({ className, name }: { className: string; name: string }) {
  return h(
    "span",
    { className: `g-text-sample ${className}`, "data-token": name },
    "가나다 ",
    h("span", { lang: "en" }, "Aa 123"),
  );
}

/**
 * Text tokens are shown on the backgrounds they are designed for: `text.on-action` on
 * `action.primary`, `text.disabled` inside a disabled control (WCAG 1.4.3 exempts inactive
 * components); the others on `bg.canvas` and `bg.surface` (GALLERY §3.1).
 */
function TextOrSwatch({ name }: { name: string }) {
  if (!TEXT_SAMPLE.test(name))
    return h("span", { className: "g-swatch", "data-token": name, "aria-hidden": true });
  if (name === "color.text.on-action")
    return h("div", { className: "g-text-samples" }, h(Sample, { className: "g-on-action", name }));
  if (name === "color.text.disabled")
    return h(
      "div",
      { className: "g-text-samples" },
      h(Button, { disabled: true, variant: "secondary", children: "가나다 Aa 123 (비활성)" }),
    );
  return h(
    "div",
    { className: "g-text-samples" },
    h(Sample, { className: "g-on-canvas", name }),
    h(Sample, { className: "g-on-surface", name }),
  );
}

function TokenValue({ name, value }: { name: string; value: string }) {
  return h(
    "div",
    { className: "g-token__meta" },
    h("span", { className: "g-token__name", lang: "en" }, name),
    h(
      "span",
      { className: "g-tick", lang: "en" },
      cssVarNames[name as keyof typeof cssVarNames] ?? "",
    ),
    h("span", { className: "g-token__value", lang: "en" }, value),
  );
}

function ColorTokens({ mode }: { mode: ThemeMode }) {
  const values = themeTokens[mode] as Readonly<Record<string, string>>;
  const names = Object.keys(values);
  return h(
    "div",
    null,
    ...COLOR_GROUPS.map(([label, re]) => {
      const group = names.filter((n) => re.test(n));
      if (group.length === 0) return null;
      return h(
        "div",
        { key: label, className: "g-variant" },
        h("h3", { className: "g-variant__title" }, label),
        h(
          "ul",
          { className: "g-swatches" },
          ...group.map((name) =>
            h(
              "li",
              { key: name, className: "g-token" },
              h(TextOrSwatch, { name }),
              h(TokenValue, { name, value: values[name] ?? "" }),
            ),
          ),
        ),
      );
    }),
  );
}

function globalNames(prefix: string): GlobalTokenName[] {
  return (Object.keys(globalTokens) as GlobalTokenName[]).filter((n) => n.startsWith(prefix));
}

const TYPE_ORDER = [
  "display",
  "h1",
  "h2",
  "h3",
  "h4",
  "body",
  "ui",
  "caption",
  "tick",
  "data",
  "quest-title",
  "quest-heading",
  "quest-menu",
  "quest-label",
] as const;

function TypeTokens({ theme }: { theme: ThemeName }) {
  // FOUNDATIONS §2.2 order: size hierarchy, then Quest styles (REVIEW-HP-017 m-2).
  const present = new Set(globalNames("typography.").map((n) => n.split(".")[1] ?? ""));
  const styles = TYPE_ORDER.filter(
    (s) => present.has(s) && (theme === "quest" || !s.startsWith("quest-")),
  );
  return h(
    "ul",
    { className: "g-type-list" },
    ...styles.map((style) =>
      h(
        "li",
        { key: style, className: "g-type" },
        h("span", { className: "g-tick", lang: "en" }, `typography.${style}`),
        style.startsWith("quest-")
          ? h(
              "span",
              { className: "g-type__sample", "data-style": style, lang: "en" },
              "EVIDENCE FIRST",
            )
          : h(
              "span",
              { className: "g-type__sample", "data-style": style },
              "근거가 있는 문장을 씁니다 ",
              h("span", { lang: "en" }, "Evidence first"),
            ),
      ),
    ),
  );
}

function MeasureTokens() {
  const space = globalNames("space.");
  const heights = globalNames("control.height-");
  const radii = globalNames("radius.");
  const motion = [...globalNames("duration."), ...globalNames("easing.")];
  return h(
    "div",
    null,
    h(
      "div",
      { className: "g-variant" },
      h("h3", { className: "g-variant__title" }, "간격"),
      h(
        "ul",
        { className: "g-measure" },
        ...space.map((n) =>
          h(
            "li",
            { key: n },
            h("span", { className: "g-space-bar", "data-token": n, "aria-hidden": true }),
            h(TokenValue, { name: n, value: globalTokens[n] }),
          ),
        ),
      ),
    ),
    h(
      "div",
      { className: "g-variant" },
      h("h3", { className: "g-variant__title" }, "컨트롤 높이 · radius"),
      h(
        "ul",
        { className: "g-measure g-measure--row" },
        ...heights.map((n) =>
          h(
            "li",
            { key: n },
            h("span", { className: "g-height-box", "data-token": n, "aria-hidden": true }),
            h(TokenValue, { name: n, value: globalTokens[n] }),
          ),
        ),
        ...radii.map((n) =>
          h(
            "li",
            { key: n },
            h("span", { className: "g-radius-chip", "data-token": n, "aria-hidden": true }),
            h(TokenValue, { name: n, value: globalTokens[n] }),
          ),
        ),
      ),
    ),
    h(
      "div",
      { className: "g-variant" },
      h("h3", { className: "g-variant__title" }, "모션(값만 — 움직이는 데모 없음)"),
      h(
        "table",
        { className: "dk-table g-motion" },
        h("caption", { className: "dk-table__caption" }, "duration · easing"),
        h(
          "thead",
          null,
          h("tr", null, h("th", { scope: "col" }, "이름"), h("th", { scope: "col" }, "값")),
        ),
        h(
          "tbody",
          null,
          ...motion.map((n) =>
            h(
              "tr",
              { key: n },
              h("th", { scope: "row", lang: "en" }, n),
              h("td", { lang: "en" }, globalTokens[n]),
            ),
          ),
        ),
      ),
    ),
  );
}

// ---------------------------------------------------------------------------------------------
// ② Components
// ---------------------------------------------------------------------------------------------

const VARIANTS: readonly ButtonVariant[] = ["primary", "secondary", "quiet", "danger"];

function Buttons() {
  return [
    ...VARIANTS.map((v) =>
      h(
        Variant,
        { key: v, title: v },
        h(
          Cell,
          { id: `b-${v}-default`, state: "default" },
          h(Button, { variant: v, "aria-describedby": `b-${v}-default`, children: "저장" }),
        ),
        h(
          Cell,
          { id: `b-${v}-disabled`, state: "disabled" },
          h(Button, {
            variant: v,
            disabled: true,
            "aria-describedby": `b-${v}-disabled`,
            children: "저장",
          }),
        ),
        h(
          Cell,
          { id: `b-${v}-loading`, state: "loading" },
          h(Button, {
            variant: v,
            loading: true,
            "aria-describedby": `b-${v}-loading`,
            children: "저장",
          }),
        ),
      ),
    ),
    h(
      Variant,
      { key: "sizes", title: "크기 sm · md · lg (default)" },
      ...(["sm", "md", "lg"] as const).map((s) =>
        h(
          Cell,
          { key: s, id: `b-size-${s}`, state: s },
          h(Button, { size: s, "aria-describedby": `b-size-${s}`, children: "연결하기" }),
        ),
      ),
    ),
    h(Interaction, { key: "i" }),
  ];
}

function Links() {
  const rows: ReadonlyArray<["inline" | "standalone" | "tick", string]> = [
    ["inline", "사례 3 원문 보기"],
    ["standalone", "설정으로 이동"],
    ["tick", "│ 12-12 09:12"],
  ];
  return [
    ...rows.map(([v, label]) =>
      h(
        Variant,
        { key: v, title: v },
        h(
          Cell,
          { id: `l-${v}-default`, state: "default" },
          v === "inline"
            ? h(
                "p",
                { className: "g-prose" },
                "자세한 근거는 ",
                h(Link, { href: "#c-link", variant: v, children: label }),
                "에 있습니다.",
              )
            : h(Link, {
                href: "#c-link",
                variant: v,
                "aria-describedby": `l-${v}-default`,
                children: label,
              }),
        ),
        h(
          Cell,
          { id: `l-${v}-current`, state: "current" },
          h(Link, {
            href: "#c-link",
            variant: v,
            current: true,
            "aria-describedby": `l-${v}-current`,
            children: label,
          }),
        ),
      ),
    ),
    h(
      Variant,
      { key: "ext", title: "external" },
      h(
        Cell,
        { id: "l-ext", state: "default" },
        h(Link, {
          href: "https://example.com",
          variant: "standalone",
          external: true,
          children: "원문 열기",
        }),
      ),
    ),
    h(Interaction, { key: "i" }),
  ];
}

function TextFields() {
  const kinds: ReadonlyArray<["text" | "email" | "password" | "search", string, string]> = [
    ["text", "이름", "도경"],
    ["email", "이메일", "ada@example.com"],
    ["password", "비밀번호", "correct-horse"],
    ["search", "검색", "회의록"],
  ];
  const states = (type: (typeof kinds)[number][0] | "textarea", label: string, value: string) => [
    h(
      Cell,
      { key: "d", id: `tf-${type}-d`, state: "default" },
      h(TextField, {
        label,
        type: type === "textarea" ? "text" : type,
        multiline: type === "textarea",
        help: "도움말 문장",
      }),
    ),
    h(
      Cell,
      { key: "f", id: `tf-${type}-f`, state: "filled" },
      h(TextField, {
        label,
        type: type === "textarea" ? "text" : type,
        multiline: type === "textarea",
        defaultValue: value,
      }),
    ),
    h(
      Cell,
      { key: "i", id: `tf-${type}-i`, state: "invalid" },
      h(TextField, {
        label,
        type: type === "textarea" ? "text" : type,
        multiline: type === "textarea",
        required: true,
        error: "값을 입력하세요. 예: 도경",
      }),
    ),
    h(
      Cell,
      { key: "x", id: `tf-${type}-x`, state: "disabled" },
      h(TextField, {
        label,
        type: type === "textarea" ? "text" : type,
        multiline: type === "textarea",
        disabled: true,
      }),
    ),
  ];
  return [
    ...kinds.map(([type, label, value]) =>
      h(Variant, { key: type, title: type }, ...states(type, label, value)),
    ),
    h(
      Variant,
      { key: "ta", title: "textarea" },
      ...states("textarea", "메모", "다음 주 회의 전에 확인"),
    ),
    h(
      Variant,
      { key: "ro", title: "readonly" },
      h(
        Cell,
        { id: "tf-ro", state: "readonly" },
        h(TextField, { label: "연결 ID", readOnly: true, defaultValue: "conn_7f3a" }),
      ),
    ),
    h(Interaction, { key: "i" }),
  ];
}

const SORT_OPTIONS = [
  { value: "new", label: "최신순" },
  { value: "old", label: "오래된순" },
  { value: "source", label: "소스별" },
];

function Selects() {
  return [
    h(
      Variant,
      { key: "native", title: "native" },
      h(
        Cell,
        { id: "s-d", state: "default" },
        h(Select, { label: "정렬", placeholder: "선택하세요", options: SORT_OPTIONS }),
      ),
      h(
        Cell,
        { id: "s-f", state: "filled" },
        h(Select, { label: "정렬", options: SORT_OPTIONS, defaultValue: "old" }),
      ),
      h(
        Cell,
        { id: "s-i", state: "invalid" },
        h(Select, {
          label: "정렬",
          placeholder: "선택하세요",
          options: SORT_OPTIONS,
          required: true,
          error: "정렬 기준을 고르세요",
        }),
      ),
      h(
        Cell,
        { id: "s-x", state: "disabled" },
        h(Select, { label: "정렬", options: SORT_OPTIONS, disabled: true }),
      ),
    ),
    h("p", { key: "gap", className: "g-tick g-note" }, "combobox: 미구현(Known gaps)"),
  ];
}

function Checkboxes() {
  return [
    h(
      Variant,
      { key: "cb", title: "Checkbox 단독" },
      h(
        Cell,
        { id: "cb-u", state: "unchecked" },
        h(Checkbox, { label: "알림 받기", describedBy: "cb-u" }),
      ),
      h(
        Cell,
        { id: "cb-c", state: "checked" },
        h(Checkbox, { label: "알림 받기", defaultChecked: true, describedBy: "cb-c" }),
      ),
      h(
        Cell,
        { id: "cb-m", state: "indeterminate" },
        h(Checkbox, { label: "모든 소스", indeterminate: true, describedBy: "cb-m" }),
      ),
      h(
        Cell,
        { id: "cb-x", state: "disabled" },
        h(Checkbox, { label: "알림 받기", disabled: true, describedBy: "cb-x" }),
      ),
      h(
        Cell,
        { id: "cb-i", state: "invalid" },
        h(Checkbox, { label: "약관에 동의", required: true, error: "동의가 필요합니다" }),
      ),
    ),
    h(
      Variant,
      { key: "group", title: "Checkbox 그룹 (fieldset)" },
      h(
        Cell,
        { id: "cb-g", state: "default" },
        h(
          "fieldset",
          { className: "g-fieldset" },
          h("legend", null, "가져올 데이터"),
          h(Checkbox, { label: "일정", defaultChecked: true }),
          h(Checkbox, { label: "참석자" }),
        ),
      ),
    ),
    h(
      Variant,
      { key: "sw", title: "Switch" },
      h(
        Cell,
        { id: "sw-off", state: "off" },
        h(Switch, { label: "브리핑 알림", describedBy: "sw-off" }),
      ),
      h(
        Cell,
        { id: "sw-on", state: "on" },
        h(Switch, { label: "브리핑 알림", defaultChecked: true, describedBy: "sw-on" }),
      ),
      h(
        Cell,
        { id: "sw-x", state: "disabled" },
        h(Switch, { label: "브리핑 알림", disabled: true, describedBy: "sw-x" }),
      ),
      h(
        Cell,
        { id: "sw-p", state: "pending" },
        h(Switch, {
          label: "브리핑 알림",
          defaultChecked: true,
          pending: true,
          describedBy: "sw-p",
        }),
      ),
    ),
  ];
}

function Chips() {
  return [
    h(
      Variant,
      { key: "status", title: "status" },
      h(
        Cell,
        { id: "ch-ok", state: "success" },
        h(StatusChip, { tone: "success", children: "동기화됨" }),
      ),
      h(
        Cell,
        { id: "ch-w", state: "warning" },
        h(StatusChip, { tone: "warning", children: "만료 7일 전" }),
      ),
      h(
        Cell,
        { id: "ch-d", state: "danger" },
        h(StatusChip, { tone: "danger", children: "연결 끊김" }),
      ),
      h(
        Cell,
        { id: "ch-n", state: "neutral" },
        h(StatusChip, { tone: "neutral", children: "미확인" }),
      ),
    ),
    h(
      Variant,
      { key: "tags", title: "tag · location · count · 제거 가능" },
      h(Cell, { id: "tg-t", state: "tag" }, h(Tag, { children: "회의" })),
      h(
        Cell,
        { id: "tg-l", state: "location 로컬" },
        h(Tag, { variant: "location", children: "로컬" }),
      ),
      h(
        Cell,
        { id: "tg-c", state: "location 클라우드" },
        h(Tag, { variant: "location", children: "클라우드" }),
      ),
      h(Cell, { id: "tg-n", state: "count" }, h(Tag, { variant: "count", children: "128" })),
      h(
        Cell,
        { id: "tg-r", state: "removable" },
        h(Tag, { children: "디자인", removeLabel: "디자인", onRemove: () => {} }),
      ),
    ),
  ];
}

function TableDemo({ density }: { density: "compact" | "comfortable" }) {
  const [sort, setSort] = useState<{ key: string; direction: SortDirection }>({
    key: "items",
    direction: "descending",
  });
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const rows = [...ROWS].sort((a, b) => {
    const x = a.cells[sort.key];
    const y = b.cells[sort.key];
    const cmp =
      typeof x === "number" && typeof y === "number"
        ? x - y
        : String(x).localeCompare(String(y), "ko");
    return sort.direction === "ascending" ? cmp : -cmp;
  });
  return h(DataTable, {
    caption: `연결된 소스 (${density}, 조작 가능)`,
    count: rows.length,
    columns: COLUMNS,
    rows,
    density,
    sort,
    onSortChange: (key: string, direction: SortDirection) => setSort({ key, direction }),
    selectable: true,
    selected,
    onSelectionChange: setSelected,
  });
}

function Tables() {
  return (["compact", "comfortable"] as const).map((density) =>
    h(
      Variant,
      { key: density, title: density, wide: true },
      h(Example),
      h(
        Cell,
        { id: `t-${density}-d`, state: "default (정렬·선택 조작 가능)" },
        h(TableDemo, { density }),
      ),
      h(
        Cell,
        { id: `t-${density}-s`, state: "selected 행" },
        h(DataTable, {
          caption: `선택 상태 (${density})`,
          columns: COLUMNS,
          rows: ROWS,
          density,
          selectable: true,
          selected: new Set(["doc"]),
        }),
      ),
      h(
        Cell,
        { id: `t-${density}-l`, state: "loading" },
        h(DataTable, {
          caption: `불러오는 중 (${density})`,
          columns: COLUMNS,
          rows: [],
          density,
          state: "loading",
        }),
      ),
      h(
        Cell,
        { id: `t-${density}-e`, state: "empty" },
        h(DataTable, {
          caption: `빈 상태 (${density})`,
          columns: COLUMNS,
          rows: [],
          density,
          state: "empty",
          emptyAction: h(Button, { size: "sm", variant: "secondary", children: "소스 연결하기" }),
        }),
      ),
      h(
        Cell,
        { id: `t-${density}-x`, state: "error" },
        h(DataTable, {
          caption: `오류 (${density})`,
          columns: COLUMNS,
          rows: [],
          density,
          state: "error",
          errorMessage: "목록을 불러오지 못했습니다.",
          onRetry: () => {},
        }),
      ),
    ),
  );
}

function DialogDemo({ variant }: { variant: "default" | "alert" }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const cancel = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => {
    setOpen(false);
    setBusy(false);
  }, []);
  const alert = variant === "alert";
  return h(
    "div",
    null,
    h(Button, {
      variant: alert ? "danger" : "secondary",
      onClick: () => setOpen(true),
      children: alert ? "연결 해제 확인 열기" : "이름 변경 대화상자 열기",
    }),
    h(Dialog, {
      open,
      onClose: close,
      variant,
      title: alert ? "예시 캘린더 연결을 해제할까요?" : "연결 이름을 바꿀까요?",
      description: alert
        ? "가져온 일정이 모두 삭제됩니다. 24시간 안에 완료됩니다."
        : "목록에 보이는 이름만 바뀝니다.",
      ...(alert ? { initialFocus: cancel } : {}),
      children: alert ? null : h(TextField, { label: "새 이름", defaultValue: "예시 캘린더" }),
      actions: [
        h(Button, {
          key: "c",
          ref: cancel,
          variant: "secondary",
          onClick: close,
          children: "취소",
        }),
        h(Button, {
          key: "p",
          variant: alert ? "danger" : "primary",
          loading: busy,
          onClick: () => setBusy(true),
          children: alert ? "연결 해제" : "저장",
        }),
      ],
    }),
  );
}

function SheetDemo({ modal }: { modal: boolean }) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  return h(
    "div",
    null,
    h(Button, {
      variant: "secondary",
      onClick: () => setOpen(true),
      children: modal ? "출처 상세 시트 열기" : "근거 보조 패널 열기",
    }),
    h(Sheet, {
      open,
      onClose: close,
      modal,
      title: modal ? "출처 상세" : "근거 보조 패널",
      description: "예시 캘린더 · 2026-12-12 09:12에 가져옴",
      children: h("p", null, "주간 제품 회의 · 12월 15일 10:00"),
      actions: h(Button, { variant: "secondary", onClick: close, children: "닫기" }),
    }),
  );
}

function Dialogs() {
  return [
    h(
      Variant,
      { key: "dd", title: "Dialog default" },
      h(Cell, { id: "dl-d", state: "닫힘 (열기 버튼)" }, h(DialogDemo, { variant: "default" })),
    ),
    h(
      Variant,
      { key: "da", title: "Dialog alert" },
      h(Cell, { id: "dl-a", state: "닫힘 (열기 버튼)" }, h(DialogDemo, { variant: "alert" })),
    ),
    h(
      Variant,
      { key: "sm", title: "Sheet modal" },
      h(Cell, { id: "sh-m", state: "닫힘 (열기 버튼)" }, h(SheetDemo, { modal: true })),
    ),
    h(
      Variant,
      { key: "sn", title: "Sheet non-modal" },
      h(Cell, { id: "sh-n", state: "닫힘 (열기 버튼)" }, h(SheetDemo, { modal: false })),
    ),
    h("p", { key: "n", className: "g-tick g-note" }, "열림 · 제출 중: 상호작용 캡처(GALLERY §5)"),
  ];
}

function Answer({ scope }: { scope: string }) {
  return h(
    "p",
    { className: "g-prose" },
    "다음 주 제품 회의는 15일 10시입니다 ",
    h(ProvenanceMarker, {
      scope,
      index: 1,
      source: "예시 캘린더",
      fetchedAt: SOURCES[0]?.fetchedAt ?? new Date(0),
      timeZone: TIME_ZONE,
    }),
    ". 로드맵 초안에는 1분기 목표가 3개 있습니다 ",
    h(ProvenanceMarker, {
      scope,
      index: 2,
      source: "예시 문서함",
      fetchedAt: SOURCES[1]?.fetchedAt ?? new Date(0),
      timeZone: TIME_ZONE,
    }),
    ".",
  );
}

function Provenance() {
  return [
    h(
      Variant,
      { key: "verified", title: "verified · stale", wide: true },
      h(Example),
      h(
        Cell,
        { id: "pv-d", state: "default (마커 Enter → 항목, Esc → 복귀)" },
        h(Answer, { scope: "pv-d" }),
        h(ProvenanceList, {
          scope: "pv-d",
          items: SOURCES,
          timeZone: TIME_ZONE,
          label: "근거 (default)",
        }),
      ),
      h(
        Cell,
        { id: "pv-a", state: "active" },
        h(Answer, { scope: "pv-a" }),
        h(ProvenanceList, {
          scope: "pv-a",
          items: SOURCES,
          timeZone: TIME_ZONE,
          activeIndex: 1,
          label: "근거 (active)",
        }),
      ),
    ),
    h(
      Variant,
      { key: "unverified", title: "unverified" },
      h(
        Cell,
        { id: "pv-u", state: "default" },
        h(
          "p",
          { className: "g-prose g-unverified" },
          "출처가 없는 문장입니다 ",
          h(ProvenanceUnverified),
        ),
      ),
    ),
  ];
}

function Receipts() {
  const variants: ReadonlyArray<["request" | "connected" | "scope-change", string]> = [
    ["request", "request (연결 전)"],
    ["connected", "connected"],
    ["scope-change", "scope-change"],
  ];
  return variants.map(([variant, title]) =>
    h(
      Variant,
      { key: variant, title, wide: true },
      h(Example),
      h(
        Cell,
        { id: `rc-${variant}-d`, state: "default" },
        h(AccessReceipt, {
          variant,
          policy:
            variant === "scope-change"
              ? POLICY_SCOPE_CHANGE
              : variant === "request"
                ? POLICY_REQUEST
                : POLICY,
          sourceName: "예시 캘린더",
        }),
      ),
      h(
        Cell,
        { id: `rc-${variant}-l`, state: "loading" },
        h(AccessReceipt, { variant, sourceName: "예시 캘린더", state: "loading" }),
      ),
      h(
        Cell,
        { id: `rc-${variant}-e`, state: "error" },
        h(AccessReceipt, { variant, sourceName: "예시 캘린더", state: "error" }),
      ),
    ),
  );
}

const RENDERERS: Readonly<Record<string, () => ReactNode>> = {
  button: Buttons,
  link: Links,
  textfield: TextFields,
  select: Selects,
  checkbox: Checkboxes,
  chip: Chips,
  table: Tables,
  dialog: Dialogs,
  provenance: Provenance,
  receipt: Receipts,
};

// ---------------------------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------------------------

export interface GalleryPageProps {
  theme: GalleryTheme;
  /** First 12 hex chars of the tokens.json SHA-256 (footer; deterministic output). */
  tokensHash: string;
}

export function GalleryPage({ theme, tokensHash }: GalleryPageProps) {
  const meta = GALLERY_THEMES[theme];
  const others = (Object.keys(GALLERY_THEMES) as GalleryTheme[]).filter((t) => t !== theme);
  return h(
    "div",
    { className: "g-page" },
    h(
      "header",
      { className: "g-header" },
      h("h1", { className: "g-title" }, "Dokyeong Design System 갤러리"),
      h(
        "p",
        { className: "g-tick" },
        `테마 │ ${meta.label} · 디자인 시스템 `,
        h("span", { lang: "en" }, DESIGN_SYSTEM_VERSION),
      ),
      h(
        "ul",
        { className: "g-theme-links" },
        ...others.map((t) =>
          h(
            "li",
            { key: t },
            h(Link, {
              href: `./${t}.html`,
              variant: "standalone",
              children: `${GALLERY_THEMES[t].label} 갤러리`,
            }),
          ),
        ),
      ),
    ),
    h(
      "nav",
      { className: "g-toc", "aria-label": "목차" },
      h(
        "ol",
        null,
        h("li", null, h(Link, { href: "#tokens", variant: "standalone", children: "토큰" })),
        ...COMPONENT_SECTIONS.map(([id, name]) =>
          h(
            "li",
            { key: id },
            h(Link, { href: `#c-${id}`, variant: "standalone", children: name }),
          ),
        ),
      ),
    ),
    h(
      "main",
      { id: "main", className: "g-main" },
      h(
        Section,
        { id: "tokens", title: "토큰" },
        h(ColorTokens, { mode: meta.mode }),
        h(
          "div",
          { className: "g-variant" },
          h("h3", { className: "g-variant__title" }, "타이포그래피"),
          h(TypeTokens, { theme: meta.theme }),
        ),
        h(MeasureTokens),
      ),
      ...COMPONENT_SECTIONS.map(([id, name, spec]) =>
        h(
          Section,
          { key: id, id: `c-${id}`, title: name, spec },
          (RENDERERS[id] ?? (() => null))(),
        ),
      ),
    ),
    h(
      "footer",
      { className: "g-footer" },
      h(
        "p",
        { className: "g-tick" },
        "tokens.json ",
        h("span", { lang: "en" }, `sha256 ${tokensHash}`),
      ),
    ),
  );
}
