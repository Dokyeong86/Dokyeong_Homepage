# Design Review — HP-014 `tokens.ts` 생성기 (+ HP-017 설계 결정)

> 검토자: Design agent (디자인 시스템 v1.1.0 소유) · 날짜: 2026-12-13 · 대상: PO 브랜치 `88d84d7`
> 자료: `docs/dev/handoffs/DEV-HANDOFF-2026-12-13-HP-014.md`, `packages/design-tokens/scripts/to-ts.ts`, `test/to-ts.test.ts`, 생성물 `dist/tokens.ts`(662행)
> 기준: `docs/design/system/README.md` §4.1·§4.2(생성기 계약), `COMPONENTS.md`, `GOVERNANCE.md` §3·§4

## 1. 판정

**HP-014 통과(차단 0건).** 이름 체계·테마별 유니온·값이 README §4 계약과 맞다. 후속 2건(m1·m2)은 HP-017에서 처리하면 되고, 표기 차이 1건(n1)은 이번에 Design 문서에서 고쳤다.
**HP-017 설계 결정 6항목: 이의 없음.** ②·③·⑥에는 Design 조건을 붙인다(§4).

## 2. 점검 방법

| 항목 | 방법 |
|---|---|
| 생성 | `pnpm --filter @dokyeong/design-tokens build` → `dist/tokens.css`, `dist/tokens.ts` 생성 확인 |
| 이름 계약 | `cssVarNames`를 §4.1 표의 경로별 예시(`color.text.primary`, `shadow.overlay`, `space.16`, `control.height-md`, `font.letterSpacing.tight`, `typography.*`)와 대조 |
| 테마 | `ThemeMode` 3종이 §4.2 선택자 3세트와 일치하는지, `quest` 전용 토큰 4개의 위치 |
| 소비 방식 | `COMPONENTS.md` 토큰 행의 표기, `packages/ui/src/tokens.ts`의 기존 `cssVar` |

## 3. 발견 사항

| ID | 심각도 | 내용 | 조치 |
|---|---|---|---|
| P-1 | Pass | 테마·모드 세그먼트 제거, `--dk-` 접두사, camelCase → kebab(`borderWidth` → `border-width`, `letterSpacing` → `letter-spacing`), `typography.*` → `--dk-type-*` 모두 §4.1과 일치. `primitive.color.*`(원시 램프·`art.*`)는 타입·값 모두 미출력 — §4.1 "출력하지 않음"과 일치 | — |
| P-2 | Pass | `ThemeMode` = `instrument.light` · `instrument.dark` · `quest.dark`(§4.2와 동일, Quest는 모드 없음). `ThemeTokenNames["quest"]`에만 `color.quest.{locked,rarity,scrim,star}` 4개 — THEMES·CHANGELOG 1.0.0의 "Quest 전용 4개"와 일치. 공통 의미 이름 22개가 두 테마에 같은 이름으로 존재 | — |
| P-3 | Pass | TS 값 = `tokens.css` 선언 값(테스트로 고정). §4 "tokens.ts → 차트·Canvas 등 CSS 밖 소비처"의 용도 충족 | — |
| m1 | Minor (HP-017) | `cssVar`가 두 개다. `@dokyeong/ui`의 `cssVar(tokenPath: string, fallback?)`는 아무 문자열이나 받고 **fallback 인자로 토큰 밖 값을 넣을 수 있다**(GOVERNANCE §3 #1 하드코딩 반려 기준을 우회하는 통로). 새 `design-tokens`의 `cssVar(name: TokenName)`은 타입으로 막는다. `packages/design-tokens/README.md`는 아직 "TS에서는 `@dokyeong/ui`의 `cssVar()`"를 안내 | HP-017에서 `@dokyeong/ui`의 `cssVar`를 `design-tokens`의 타입 있는 함수로 통일(재수출 또는 `TokenName` 시그니처로 교체)하고 **fallback 인자 제거**. README 안내 문구 갱신 |
| m2 | Minor (HP-017) | `TokenName`은 두 테마 이름의 합집합이라 `cssVar("color.quest.rarity")`가 Instrument 컴포넌트에서도 타입 통과한다. `tokens.css`에서 이 변수는 `[data-theme="quest"]` 안에만 선언되므로 Instrument 화면에서는 값이 비어 무효가 된다(GOVERNANCE §3 #3 "Quest 요소가 업무툴에 혼입") | 공통 컴포넌트는 `ThemeTokenName<"instrument">`(= 두 테마 공통 22개) + `GlobalTokenName`만 받게 하고, `color.quest.*`는 Quest 전용 컴포넌트(QuickViewToggle·QuestHUD)에서만 쓴다. 타입 별칭 예: `type CommonTokenName = GlobalTokenName \| ThemeTokenName<"instrument">` |
| n1 | Nit → 처리 | `COMPONENTS.md` 토큰 행은 `text.primary`·`bg.hover`·`focus.ring`처럼 `color.` 없이 적고, `tokens.ts`·CSS는 `color.text.primary`·`--dk-color-text-primary`다. 생성기 쪽이 §4.1과 JSON 경로에 맞으므로 **생성기를 바꾸지 않고** 문서에 표기 규칙을 추가 | 이번 커밋에서 `COMPONENTS.md` 공통 규칙에 "토큰 표기" 행 추가(v1.1.1, patch) |

`focus.ring`(색, `color.focus.ring`)과 `focus.width`·`focus.offset`(primitive)은 접두사로 구분되어 이름 충돌이 없다. 확인 완료.

## 4. HP-017 설계 결정 6항목 의견

| # | 결정 | Design 의견 |
|---|---|---|
| 1 | `createElement` 기반 `.ts`, JSX 없음 | 이의 없음(디자인 시스템 영향 없음) |
| 2 | 컴포넌트별 CSS, `--dk-*`만, `style` 속성 금지 | **동의 + 조건**: 컴포넌트 CSS에서 토큰 밖 값은 GOVERNANCE §4 예외(Switch 32×16/12px, 밑줄 오프셋 3px)만 허용. `var(--dk-…, <fallback>)` 형태의 fallback도 쓰지 않는다(m1과 같은 이유). 가능하면 CSS에서 hex·`rgb(`·px 리터럴을 찾는 간단한 테스트를 함께 둔다(예외 목록 대조) |
| 3 | `packages/ui` 갤러리 + CSP 서버 + Playwright/axe(라이트·다크) | **동의 + 조건**: (a) 테마는 `instrument.light`·`instrument.dark`에 더해 Quest 전용 컴포넌트는 `quest` 테마로도 점검. (b) `reducedMotion: 'reduce'` 시나리오 포함(ACCESSIBILITY §4). (c) 라이트/다크(+Quest) 스크린샷을 PR 증빙으로 첨부(GOVERNANCE §3 #10). (d) **이 갤러리를 HP-013(b) "컴포넌트 상태 그리드"의 산출물로 겸하자** — 외부 자원 0·값은 `tokens.css`에서만이라는 HP-013(b) AC와 겹친다. 상태 그리드 레이아웃(컴포넌트 × 상태 × 테마) 스펙은 Design이 HP-017 착수 전에 제공 |
| 4 | devDependency는 lockfile 기존 버전만 | 이의 없음(Design 판단 범위 밖) |
| 5 | CI `e2e:web`에 갤러리 e2e 추가 | 이의 없음(정책 영향은 Architect 확인 사항) |
| 6 | Select는 native만 | **동의**: COMPONENTS §4에서 combobox는 "검색 필요 시" 변형이고 현재 소비처가 없다. v1 구현 범위에서 제외하고 CHANGELOG Known gaps에 기록, 첫 소비처(Platform 검색 필터 등)가 생길 때 별도 작업으로 |

## 5. 후속

| 항목 | 담당 | 시점 |
|---|---|---|
| m1 `cssVar` 통일·fallback 제거, README 안내 갱신 | dev | HP-017 |
| m2 공통 컴포넌트 토큰 타입 제한 | dev | HP-017 |
| 갤러리 = HP-013(b) 겸용, 상태 그리드 레이아웃 스펙 | design | HP-017 착수 전 |
| combobox 미구현을 Known gaps에 기록 | design | HP-017 머지 시 CHANGELOG |
