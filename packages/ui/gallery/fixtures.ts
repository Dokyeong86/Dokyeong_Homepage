/** Example data for the gallery (GALLERY.md §4.3). Fictional source, real scope-string format. */
import type { Column, ConnectionPolicy, ProvenanceItem, Row } from "../src/index.ts";

export const TIME_ZONE = "Asia/Seoul";
const at = (iso: string) => new Date(iso);

export const POLICY: ConnectionPolicy = {
  source: "예시 캘린더",
  scopes: [
    { plain: "일정 읽기", scope: "calendar.readonly" },
    { plain: "일정 세부 정보 읽기", scope: "calendar.events.readonly" },
  ],
  readOnly: true,
  stores: "일정 제목·시간·참석자 이름",
  doesNotStore: "첨부 파일·회의 링크",
  retention: "연결 해제 후 30일 안에 삭제",
  encryption: { atRest: "AES-256-GCM", inTransit: "TLS 1.3" },
  location: "클라우드",
  revoke: {
    how: "설정 → 연결에서 해제",
    deletes: "가져온 일정 전부 삭제",
    within: "24시간 안에 완료",
  },
  lastSync: { at: at("2026-12-12T00:12:00Z"), timeZone: TIME_ZONE },
  status: { tone: "success", label: "동기화됨" },
};

/** Before connecting (request variant): no sync status yet (REVIEW-HP-017 m-1). */
export const POLICY_REQUEST: ConnectionPolicy = {
  ...POLICY,
  status: { tone: "neutral", label: "연결 전" },
};

export const POLICY_SCOPE_CHANGE: ConnectionPolicy = {
  ...POLICY,
  scopes: [
    { plain: "일정 읽기", scope: "calendar.readonly" },
    { plain: "일정 만들기", scope: "calendar.events", change: "added" },
    { plain: "일정 세부 정보 읽기", scope: "calendar.events.readonly", change: "removed" },
  ],
  readOnly: false,
  status: { tone: "warning", label: "권한 변경 필요" },
};

export const SOURCES: readonly ProvenanceItem[] = [
  {
    index: 1,
    source: "예시 캘린더",
    fetchedAt: at("2026-12-12T00:12:00Z"),
    excerpt: "주간 제품 회의 · 12월 15일 10:00 · 회의실 B",
    href: "https://example.com/calendar/event/1",
  },
  {
    index: 2,
    source: "예시 문서함",
    fetchedAt: at("2026-12-11T06:40:00Z"),
    excerpt: "로드맵 초안 v3 — 1분기 목표 3개와 담당자",
    href: "https://example.com/docs/roadmap",
    staleSince: at("2026-12-12T02:00:00Z"),
  },
];

export const COLUMNS: readonly Column[] = [
  { key: "source", header: "소스", sortable: true },
  { key: "items", header: "항목 수", numeric: true, sortable: true },
  { key: "synced", header: "마지막 동기화" },
];

export const ROWS: readonly Row[] = [
  {
    id: "cal",
    label: "예시 캘린더",
    cells: { source: "예시 캘린더", items: 128, synced: "│ 12-12 09:12" },
  },
  {
    id: "doc",
    label: "예시 문서함",
    cells: { source: "예시 문서함", items: 64, synced: "│ 12-11 15:40" },
  },
  {
    id: "git",
    label: "예시 저장소",
    cells: { source: "예시 저장소", items: 512, synced: "│ 12-12 08:03" },
  },
];
