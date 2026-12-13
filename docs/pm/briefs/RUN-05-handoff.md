# RUN-05 인계 브리프 (D-023 이후 역할별 실행)

> 2026-12-13 PO 세션. Run #5 두 작업은 PO 세션에서 시작했으나 사용량 한도로 중단됐고(산출물 없음), D-023에 따라 아래 담당 세션으로 인계한다. 결과는 각 역할 브랜치 → PO 브랜치(`claude/tender-ramanujan-e9yruj`) 반영을 PO 세션이 결정한다.

## B1. Ontology 코어 설계 명세 (AP-003) — Architect 클라우드 세션, 브랜치 `arch/session-intake`

- 산출물: `docs/architecture/proposals/AP-003-ontology-core.md` (필요 시 ADR-0012, Proposed)
- 범위: 플랫폼 비의존 Rust crate `crates/ontology-core`(I/O·async 런타임 없음, native·wasm32 빌드)의 구현 가능한 명세
  1. 타입: OwnerId(테넌트), EntityId/RelationId(UUIDv7 vs ULID 선택·근거), EntityKind/RelationKind(닫힌 열거 + 확장 전략), 속성 값(타입, schema.org 정렬 이름), Provenance{source, source_id, fetched_at, scope, confidence}
  2. 변경 기록: Event 열거(EntityUpserted, PropertySet, RelationAdded/Removed, EntitiesMerged, MergeReverted, EntityTombstoned…), 인과 순서(HLC vs Lamport 선택), 복제본 ID, 멱등성, 적용·접기 의미론, 복제본 간 동시 편집 충돌 규칙(속성 LWW·관계 add/remove-wins 선택), 병합·병합 취소 불변식
  3. 동일성 판정: 점수 입력(이메일 일치, 도메인, 이름 유사도)과 근거 기록, 임계값 설정, 임계 미만 자동 병합 금지, 사용자 교정은 이벤트로 기록
  4. 조회 API(메모리 내): neighbors(entity, depth=1), kind별, 사실의 출처
  5. 테넌트 격리 불변식: 모든 이벤트·API에 OwnerId, 교차 소유자 연산은 표현 불가 또는 거부(SEC-20)
  6. 직렬화: serde + 테스트용 안정 JSON, Protobuf 매핑 메모(ADR-0008)
  7. 속성 기반 테스트 요구: 순서 무관 결정성, 병합 후 취소 복원, 재적용 멱등 — proptest 등 crate 최신 안정 버전을 조회일과 함께 기록, ADR-0011·`deny.toml`·`scripts/check-domain-deps.sh` 허용 목록 준수(추가는 명시 제안)
  8. 범위 밖 / 후속
  9. 수용 기준 AC-O-01…
- 근거 문서: ADR-0003, ADR-0008, ADR-0009, `docs/pm/VISION.md` §3, BASELINE SEC-20

## B2. UI 컴포넌트 라이브러리 + 토큰 타입 (HP-017, HP-014) — Dev, Owner PC Claude Code

- 산출물: `packages/ui/**`, `packages/design-tokens/{scripts,test}`, `docs/dev/HP-017.md`
- 범위: `docs/design/system/COMPONENTS.md`의 Instrument 핵심 컴포넌트(Button, Link, TextField, Select, Checkbox, Switch, Tag/StatusChip, ProvenanceTick, AccessReceipt, DataTable, Dialog/Sheet) — 해부·상태·ARIA·키보드 사양 그대로
- 규칙: React 함수 컴포넌트, TS strict, 컴포넌트별 CSS 파일 + `--dk-*` 변수만(인라인 style 금지 — CSP `style-src 'self'`), CSS-in-JS 런타임·외부 UI 라이브러리 금지(필요 시 근거), Dialog는 네이티브 `<dialog>` + 포커스 관리
- HP-014: `tokens.json`에서 `dist/tokens.ts`(테마별 토큰 이름 유니온·값) 생성 + 단위 테스트
- 테스트: node:test + react-dom/server 마크업·ARIA, CSP 안전 갤러리 페이지 + Playwright + @axe-core/playwright 4.14.1로 키보드 동작(Tab 순서, Space/Enter, Escape 후 포커스 복귀, Select 키보드) — Instrument 라이트·다크 axe 위반 0
- 검증: Dev Container(`docs/dev/PC-SETUP.md`)에서 `pnpm install --frozen-lockfile`, typecheck, lint, format:check, test, build, 갤러리 e2e, `node scripts/ci/check-ci-policy.ts` — push 전 로컬 통과(ADR-0005 §3)
