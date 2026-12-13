# Component Gallery — 레이아웃 스펙 (HP-017, HP-013(b) 겸함)

> 소유: Design agent · 구현: dev(`packages/ui`) · 기준: 디자인 시스템 v1.1.1, `COMPONENTS.md`, `GOVERNANCE.md`, REVIEW-HP-014
> 결론: 갤러리는 **같은 DOM을 가진 정적 HTML 3장**(테마당 1장)이다. 한 장은 ① 토큰 견본, ② 컴포넌트 상태 그리드(컴포넌트 11종 × 변형 × 상태)로 이뤄진다. 정적 상태는 실제 속성(`disabled`, `aria-*`)으로 재현하고, hover·focus·active처럼 상호작용으로만 생기는 상태는 Playwright가 실제 조작으로 캡처한다. 상태를 흉내 내는 테스트 전용 클래스는 만들지 않는다.

## 1. 제약 (PO 조건 + HP-017 AC)

| # | 제약 | 구현 방법 |
|---|---|---|
| C1 | 외부 서비스·CDN 0 | 서체는 `apps/web`과 같은 자체 호스팅 파일(Pretendard 서브셋·JetBrains Mono·Barlow Condensed)을 상대 경로로 로드. 외부 URL이 0건인지 e2e에서 요청 로그로 확인 |
| C2 | 값은 `tokens.css`에서만 | 갤러리 CSS도 컴포넌트 CSS와 같은 규칙을 따른다: `var(--dk-*)`만 쓰고 fallback은 쓰지 않는다. 리터럴 검사 테스트 대상에 갤러리 CSS도 포함한다. 예외는 GOVERNANCE §4 목록뿐이며 갤러리 전용 예외는 없다 |
| C3 | 세 테마 | `instrument-light.html` · `instrument-dark.html` · `quest.html`. 각 장의 `<html>`에 `data-theme`·`data-mode`를 **고정**한다(§4.2 선택자). 런타임 테마 토글은 만들지 않는다(JS·저장소가 필요 없고 장마다 axe·스크린샷 대상이 명확하다) |
| C4 | CSP `style-src 'self'; script-src 'self'` | 인라인 `style` 속성·`<style>`·인라인 스크립트 0. 토큰 견본 색처럼 토큰마다 다른 값은 빌드 때 생성한 CSS 규칙으로 칠한다(§3.1) |
| C5 | 콘텐츠 | 한국어 우선(`<html lang="ko">`). 영문 라틴 구간은 `lang="en"`(FOUNDATIONS §2.2 자간 규칙) |

## 2. 페이지 골격 (세 장 공통)

```
<html lang="ko" data-theme=… data-mode=…>
  header  — h1 "Dokyeong Design System 갤러리" · 테마 이름(Tick) · 디자인 시스템 버전 · 다른 테마 2장으로 가는 링크(Link standalone)
  nav     — 목차: 토큰 / 컴포넌트 11종 (앵커 링크, Tab 순서 = 문서 순서)
  main
    section#tokens       — §3
    section#c-<name> ×11 — §4 (순서 = COMPONENTS.md 번호 순)
  footer  — 생성 정보: tokens.json 해시 앞 12자, 생성 시각 없음(결정적 출력)
```

| 레이아웃 요소 | 토큰 |
|---|---|
| 본문 최대 폭 · 좌우 여백 | `grid.maxWidth` · 폭에 따라 `grid.margin-compact`(< `breakpoint.medium`) / `grid.margin-medium` / `grid.margin-expanded`(≥ `breakpoint.expanded`) |
| 페이지 배경 · 글자 | `bg.canvas` · `text.primary` |
| 구역(section) 사이 | `space.96`, 구역 상단 `line.hairline` 실선(Panel section 변형과 같은 표현) |
| 구역 제목 | `typography.h2`. 컴포넌트 이름 옆에 `COMPONENTS.md §n`을 Tick으로 |
| 하위 제목(변형 이름) | `typography.h4`, 위 여백 `space.48` |
| 셀 라벨(상태 이름) | `typography.tick`, `text.tertiary`, 상태 이름은 COMPONENTS.md 표기 그대로(`default`, `focus-visible` …) |

## 3. 구역 ① 토큰 견본

### 3.1 색 (의미 토큰)
- 대상: 해당 테마의 `ThemeTokenNames[theme]`. Instrument 장 22개, Quest 장 26개(공통 22 + `color.quest.*` 4).
- 견본 하나 = 칩(높이 `control.height-lg`, 폭 `space.128`, `radius.sm`, 테두리 `line.hairline`) + 이름(`typography.data`) + CSS 변수 이름(`typography.tick`, `text.tertiary`) + 값.
- 칩 색: 빌드 스크립트가 `cssVarNames`에서 `.swatch[data-token="color.bg.canvas"] { background: var(--dk-color-bg-canvas) }` 형태의 규칙을 생성한다. 값 텍스트는 `themeTokens[themeMode]`에서 생성한다(같은 원천, 손으로 적지 않음).
- 묶음 순서: bg → text → line → action·link·focus → status → quest(Quest 장만) → shadow.
- 글자색 토큰(`text.*`, `link.*`, `status.*`)은 칩 대신 `bg.canvas`·`bg.surface` 위의 견본 문장 "가나다 Aa 123"으로 보여준다(대비는 `contrast-check.mjs`가 원천이며, 갤러리에 대비 수치를 다시 적지 않는다). 예외: `text.on-action`은 `action.primary` 위에, `text.disabled`는 비활성 Button 안에 보인다 — 두 토큰은 그 짝에서만 대비가 정의된다(v1.2.1, REVIEW-HP-017 ①).

### 3.2 타이포그래피
- `typography.*` 스타일마다 한 줄: 스타일 이름(Tick) + 견본 문장. 한글 문장 "근거가 있는 문장을 씁니다", 라틴 문장 "Evidence first"(`lang="en"`).
- Quest 스타일(`quest-title/heading/menu/label`)은 **Quest 장에만** 표시한다. 견본은 라틴 대문자만 쓴다(Barlow는 라틴 전용).

### 3.3 간격·크기·radius·모션
| 묶음 | 표현 |
|---|---|
| `space.*` 11단계 | 막대(높이 `space.8`, 폭 = 해당 토큰, 색 `action.primary`) + 이름 |
| `control.height-*` | 같은 폭의 빈 상자 3개, 높이 = 토큰 |
| `radius.*` | 칩 4개(`none`·`xs`·`sm`·`circle`) |
| `duration.*`·`easing.*` | 표(이름·값)만. **움직이는 데모는 넣지 않는다**(갤러리 자체의 모션을 0으로 유지) |

## 4. 구역 ② 컴포넌트 상태 그리드

### 4.1 그리드 규칙
- 한 컴포넌트 = 변형마다 1행. 행 안에서 **열 = 상태**이며 순서는 COMPONENTS.md "상태" 행의 순서를 따른다.
- 셀 = `<figure>` + `<figcaption>`(상태 이름). 셀 배치는 `grid-template-columns: repeat(auto-fill, minmax(calc(var(--dk-space-128) + var(--dk-space-64)), 1fr))`(최소 192px, 토큰 계산식이라 리터럴 아님). 셀 간격 `space.24`, 셀 안쪽 여백 `space.16`, 셀 배경 `bg.canvas`, 셀 테두리 `line.hairline`.
- 넓은 컴포넌트(Data table, Access Receipt, Dialog/Sheet)는 셀 대신 **변형마다 전체 폭 블록 1개**를 쓰고, 상태는 블록을 세로로 반복한다.
- 정적 상태만 그리드에 둔다. hover·active·focus-visible 셀은 그리드에 두지 않고 §5의 상호작용 캡처로 대신한다. 그리드의 해당 열 위치에는 "상호작용 캡처: §5 참조" Tick만 둔다(열 순서를 스펙과 맞추기 위해).

### 4.2 컴포넌트별 매트릭스 (HP-017 범위 11종)

| COMPONENTS § | 컴포넌트 | 행(변형) | 그리드에 두는 정적 상태 | 재현 방법 |
|---|---|---|---|---|
| 1 | Button | primary · secondary · quiet · danger × 크기 sm/md/lg(크기는 default 상태만 별도 1행) | default · disabled · loading | `disabled`, `aria-busy="true"` |
| 2 | Link | inline(문장 속) · standalone · tick | default · current | `aria-current="page"` |
| 3 | TextField | text · email · password(보기 토글) · search · textarea · readonly | default · filled · invalid · disabled · readonly | `value`, `aria-invalid="true"` + 메시지(`aria-describedby`), `disabled`, `readonly` |
| 4 | Select | native | default · filled · invalid · disabled | 위와 같음. combobox 변형은 **표시하지 않고** 구역 끝에 "combobox: 미구현(Known gaps)" Tick |
| 5 | Checkbox | 단독 · `<fieldset>` 그룹 | unchecked · checked · indeterminate · disabled · invalid | `checked`, 빌드 후 스크립트로 `indeterminate` 속성(외부 파일 스크립트, CSP 안전), `disabled`, `aria-invalid` |
| 5 | Switch | 기본 | off · on · disabled · pending | `aria-checked`, `disabled`, `aria-busy` |
| 6 | Tag · Status chip | status(success/warning/danger/neutral) · tag · location(로컬/클라우드) · count · 제거 가능 tag | 정적(상태 없음) | — . **Quest rarity 변형은 HP-017 범위 밖**(m2: 공통 컴포넌트는 quest 토큰 금지) — 표시하지 않음 |
| 9 | Data table | compact · comfortable | default(행 3개) · selected 행 · loading · empty · error | `aria-selected`, `aria-busy`, 빈 데이터·오류 fixture |
| 10 | Dialog | default · alert | 닫힘 상태의 "열기" 버튼만 그리드에 둔다 | 열림·제출 중은 §5 상호작용 캡처(모달은 정적 그리드에 둘 수 없음) |
| 10 | Sheet | modal · non-modal | 위와 같음 | §5 |
| 12 | Provenance Tick | verified · stale · unverified | default · active | active = 대응 항목이 선택된 상태. COMPONENTS §12 ARIA 행에 선택 속성이 정의되어 있지 않으므로 정적 셀에서는 `aria-current="true"`로 표시하고, 실제 선택 동작(마커 Enter → 항목 포커스)은 §5에서 확인 |
| 13 | Access Receipt | request · connected · scope-change | default · loading · error | fixture 3종(아래 §4.3) |

### 4.3 예시 데이터(fixture)
- Access Receipt·Data table·Provenance Tick의 내용은 `packages/ui/gallery/fixtures/*.ts`에 둔다. 각 블록 머리에 Status chip neutral **"예시 데이터"**를 붙인다.
- Access Receipt 예시는 가상 소스 "예시 캘린더"와 실제 존재하는 형식의 scope 문자열(`calendar.readonly`)을 쓰되, 실제 서비스 로고는 쓰지 않는다. COMPONENTS §13 "행 값은 실제 scope 목록에서 생성" 규칙은 제품 화면 기준이며, 갤러리 fixture는 같은 생성 함수에 예시 입력을 넣는 방식으로 만든다(수기 문구로 행을 직접 쓰지 않음).

### 4.4 세 테마에서의 표시
- 11종 모두 세 장에 같은 마크업으로 나온다(m2에 따라 공통 토큰만 쓰므로 Quest 장에서도 렌더된다). Quest 장의 목적은 "Quest 페이지 안에 공통 컴포넌트가 놓였을 때" 대비·포커스 링(골드)이 성립하는지 확인하는 것이다.
- Quest 전용 컴포넌트(QuickViewToggle, QuestHUD)는 `apps/web`에 있고 기존 e2e가 다룬다. 갤러리에는 넣지 않는다.

## 5. 상호작용 캡처 (Playwright)

정적 그리드로 표현하지 않는 상태는 실제 조작으로 만들고, **이미지 캡처 또는 계산된 스타일 단언**으로 검증한다(v1.2.1, REVIEW-HP-017 ④ — CI 예산 D-022). hover·focus-visible은 테마 1개 이상에서 계산된 스타일 단언이 있어야 한다.

| 시나리오 | 조작 | 확인 |
|---|---|---|
| hover | 각 컴포넌트 첫 행 default 셀에 `hover()` | 스펙 색(예: Button secondary → `bg.hover`) |
| focus-visible | Tab으로 첫 대화형 요소부터 순회 | 2px `focus.ring` + 2px offset, 애니메이션 없음, 고정 요소에 가리지 않음 |
| active | `mouse.down()` 유지 중 캡처 | hover와 같은 색, 이동·축소 없음 |
| Dialog default·alert | 열기 버튼 활성화 → 열림 캡처 → Esc | 초기 포커스(alert는 "취소"), Tab 트랩, Esc 후 연 버튼으로 포커스 복귀 |
| Dialog 제출 중 | 주 버튼 활성화 → loading 캡처 | 닫기 버튼 유지, `aria-busy` |
| Sheet modal·non-modal | 열기 → 캡처 → Esc | non-modal은 트랩 없음 |
| Select 키보드 | 포커스 후 ↓/↑, Enter | native 동작 |
| Checkbox·Switch | Space(Switch는 Enter도) | 상태 텍스트 "켜짐/꺼짐" 변화 |

## 6. 테스트·증빙 매트릭스

| 항목 | instrument-light | instrument-dark | quest |
|---|---|---|---|
| axe 위반 0(정적 그리드 + Dialog·Sheet 열림 상태 각 1회) | 필수 | 필수 | 필수 |
| `reducedMotion: 'reduce'`에서 `document.getAnimations()` = 0, Dialog·Sheet는 전환 없이 즉시 표시 | 필수 | 필수 | 필수 |
| 전체 페이지 스크린샷 1440×900 | 필수 | 필수 | 필수 |
| 전체 페이지 스크린샷 390×844 | 필수 | 필수 | 선택 |
| 상호작용 캡처(§5) | 필수 | 필수 | focus-visible만 |
| 외부 요청 0건 | 필수 | 필수 | 필수 |

- 스크린샷은 `deviceScaleFactor: 2`, 파일 이름 `gallery-<theme>-<width>.png`, `gallery-<theme>-<component>-<state>.png`. 저장소에 커밋하지 않고 PR 증빙과 CI 아티팩트로만 남긴다(GOVERNANCE §3 #10).
- 갤러리 자체 접근성: 랜드마크(header/nav/main/footer), 제목 단계(h1 → h2 컴포넌트 → h3 변형; §2의 `typography.h4`는 시각 크기일 뿐 요소는 h3), 데모 컨트롤에는 모두 접근 가능한 이름. 같은 이름의 데모가 여러 개일 때는 `aria-describedby`로 상태 이름을 연결한다(스크린리더에서 "저장, disabled 데모" 식으로 구분).

## 7. Design 리뷰 체크리스트 (HP-017 PR)

1. 세 장 모두 C1~C5 충족, 리터럴 검사 테스트에 갤러리 CSS 포함.
2. §4.2 매트릭스의 행·상태가 빠짐없이 있고, 범위 밖 항목(Quest rarity, combobox, Tabs·Panel·Toast)은 표시하지 않았거나 Known gaps Tick으로만 표시.
3. §6 증빙 첨부, axe 0.
4. COMPONENTS.md와 다른 표현이 보이면 구현을 고치지 말고 리뷰에서 스펙 정정 여부를 Design이 판단(F-08과 같은 방식).

## 8. 범위 밖

- Tabs·Panel·Toast(COMPONENTS §7·§8·§11): HP-017 범위 밖(RUN-05 B2 목록 기준). 후속 작업에서 같은 갤러리에 구역을 추가한다.
- 시각 회귀 비교(픽셀 diff): 도입하지 않는다. 스크린샷은 리뷰 증빙용이다.
- 다국어 전환, 런타임 테마 토글.
