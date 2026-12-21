# Design Review — HP-017 `packages/ui` 컴포넌트 11종 + 상태 갤러리 (HP-013(b) 겸함)

> 검토자: Design agent (디자인 시스템 v1.2.0 소유) · 날짜: 2026-12-13 · 대상: PO 브랜치 `346438b`(병합 `b38438f`)
> 자료: `docs/dev/handoffs/DEV-HANDOFF-2026-12-13-HP-017.md`, `packages/ui/{src,gallery,e2e}`
> 기준: `GALLERY.md` §7 체크리스트, `COMPONENTS.md`, `GOVERNANCE.md` §3·§4, REVIEW-HP-014(m1·m2)

## 1. 판정

**조건부 통과 — blocker 0, major 1, minor 4.** 토큰 사용, 세 테마, 접근성 자동 검사, CSP·외부 요청 조건은 모두 충족한다. 390px에서 비밀번호 보기 버튼이 세로로 깨지는 문제(M-1)는 main 머지 전에 고쳐야 한다. PO 브랜치 반영 상태를 되돌릴 필요는 없다.
Dev가 요청한 편차 4건은 **모두 수용**한다. 그에 맞춰 Design 스펙을 정정했다(§5, 디자인 시스템 v1.2.1).

## 2. 점검 방법

| 항목 | 방법 | 결과 |
|---|---|---|
| 재현 | `pnpm install --frozen-lockfile` → `pnpm --filter @dokyeong/ui build:gallery` → `test:e2e` | **27/27 통과**(30.7초), 갤러리 3장, tokens 해시 `7a69183f48b4` |
| 시각 점검 | `serve:gallery`로 띄운 뒤 Playwright로 구역별 캡처(1440: 세 테마, 390: instrument-light), Dialog alert 열림(quest·light), 키보드 포커스 링(quest) | §3 |
| 접근성 이름 | `ariaSnapshot()`으로 Checkbox 이름에 `✓` 글리프가 섞이는지 확인 | 섞이지 않음("알림 받기") |
| 리터럴 | 컴포넌트·갤러리 CSS에서 `content:`·`vw`·`clamp` 검색, `css-literals.test.ts` 판정 규칙 확인 | 예외 목록 밖의 절대값 리터럴 0. `vw`·`%`는 상대 단위로 검사 대상 밖(§5-4에서 규칙으로 명문화) |

## 3. 발견 사항

| ID | 심각도 | 위치 | 문제 | 조치 |
|---|---|---|---|---|
| M-1 | **major** | TextField password · 390 | "비밀번호 보기" 버튼이 한 글자씩 세로로 줄바꿈된다(실측 36×123px, 셀 오른쪽 경계 밖 x=343–379). 입력 상자가 버튼 폭을 밀어낸다. 1440에서는 정상 | dev: `.dk-field__reveal { white-space: nowrap; flex: none }` + 입력 `min-width: 0`. 좁은 폭에서도 버튼 높이 = `control.height-md` 유지. 390 스크린샷으로 확인 |
| m-1 | minor | Access Receipt request 변형 | 연결 **전** 변형의 헤더 상태 chip이 "동기화됨"(success)이다. COMPONENTS §13: request는 연결 전 상태를 보여야 한다 | dev: request 예시의 상태 chip = neutral "연결 전". connected 변형만 "동기화됨" |
| m-2 | minor | 토큰 견본 §3.2 타이포그래피 | 스타일이 이름 알파벳 순(body → caption → data → display …)이다. 크기 위계를 한눈에 보기 어렵다 | dev: FOUNDATIONS §2.2 표 순서(display → h1–h4 → body → ui → caption → tick → data → quest-*)로 |
| m-3 | minor | Data table empty | "연결된 소스가 없습니다"와 "소스 연결하기" 버튼 사이 간격이 없다 | dev: 사이 간격 `space.12`(또는 버튼을 다음 줄로) |
| m-4 | minor | e2e §5 | hover 상태는 이미지(편차 ④)도 계산된 스타일 검증도 없다. focus-visible만 계산된 스타일로 확인됨 | dev: Button secondary hover → `background-color` = `bg.hover` 계산값, Link standalone hover → `link.hover` 단언 2건 추가(테마 1개면 충분) |
| P-1 | pass | 전 컴포넌트 | 세 테마 모두 같은 마크업으로 렌더, Quest 장에서 action·focus는 골드로 바뀌고 텍스트 대비 정상(시각 확인). focus-visible 2px 링 + 2px offset(quest 골드 캡처) | — |
| P-2 | pass | Dialog alert | 제목이 질문형("예시 캘린더 연결을 해제할까요?"), 본문에 삭제 범위 명시, 주 버튼 danger, 뒤 배경 `bg.backdrop` — COMPONENTS §10 Do 충족 | — |
| P-3 | pass | Access Receipt | 행 ①–⑨ 순서 고정, scope 원문 mono, loading 시 연결 버튼 비활성, error 시 연결 버튼 비활성 + 이유. 예시 데이터 chip 표시 | — |
| P-4 | pass | m1·m2 | `cssVar(name: CommonTokenName)`, fallback 인자 없음, `color.quest.*` 타입 오류(tsc 프로브 테스트) | — |

## 4. Dev 편차 4건 판정

| # | 편차 | 판정 | 근거 |
|---|---|---|---|
| ① | `text.on-action`은 `action.primary` 위에, `text.disabled`는 비활성 Button 안에 견본 표시 | **수용** | 두 토큰은 원래 짝 배경에서만 대비가 정의된다(`contrast-check.mjs`도 그 짝으로 단언). `text.disabled`는 WCAG 1.4.3 비활성 예외. GALLERY §3.1 정정 |
| ② | reduced-motion에서 Dialog·Sheet 즉시 표시(opacity 전환도 없음) | **수용** | "opacity만"보다 엄격하고 `getAnimations()` = 0 기준과 일치. COMPONENTS §10·GALLERY §6 정정 |
| ③ | Checkbox `✓`·Select `▾` 글리프, 갤러리 여백 `clamp(margin-compact, 4vw, margin-expanded)` | **수용** | 체크 글리프는 접근성 이름에 섞이지 않음(확인), 꺾쇠는 `aria-hidden`. 글리프 크기·색은 토큰. `4vw`는 상대 단위로 GOVERNANCE §4 규칙에 명문화 |
| ④ | §5 상호작용을 컴포넌트별 이미지 대신 동작·계산된 스타일로 검증 | **수용(조건 m-4)** | PO의 캡처 축소 결정(D-022 예산)과 맞음. 이미지보다 회귀 검출력이 높다. 단 hover는 검증 공백이라 m-4로 단언 추가 |

## 5. 이번에 정정한 Design 문서 (디자인 시스템 v1.2.1, patch)

1. `GALLERY.md` §3.1: 글자색 견본 규칙에 "`text.on-action`은 `action.primary` 위, `text.disabled`는 비활성 Button 안" 예외 추가.
2. `GALLERY.md` §6, `COMPONENTS.md` §10(Dialog·Sheet)·§11(Toast) reduced-motion 행: "opacity만" → "전환 없이 즉시 표시".
3. `GALLERY.md` §5: 상호작용은 이미지 캡처 또는 계산된 스타일 단언으로 검증 가능(편차 ④).
4. `GOVERNANCE.md` §4: "상대 단위(`%`, `vw`/`vh`)를 토큰과 함께 쓰는 레이아웃 계산(`clamp`, `min`, `calc`)" 행 추가.

## 6. 후속

| ID | 담당 | 시점 |
|---|---|---|
| M-1 | dev | main 머지 전 |
| m-1 ~ m-4 | dev | 다음 UI 작업과 함께 묶어도 됨 |
| combobox·Tabs·Panel·Toast | design → dev | 소비처가 생길 때(Known gaps 유지) |
