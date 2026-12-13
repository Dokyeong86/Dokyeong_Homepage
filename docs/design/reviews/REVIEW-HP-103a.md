# Design Review — HP-103a 공개 홈 스켈레톤 (commit 67139c1)

> 검토자: Design agent (디자인 시스템 v1.0.0 소유) · 날짜: 2026-12-13 · 기준: `docs/design/system/*`, 컨셉 보드 `BizLanding.dc.html` / `Portfolio.dc.html`

## 1. 판정

**조건부 통과.** WCAG 2.2 AA 차단 항목은 없다. 실제 렌더에서 잰 스크림 대비, 포커스 표시, reduced-motion, CLS 안전성은 통과했다. 시스템 위반 5건(F-01~F-05)은 이 리뷰에서 CSS로 고쳤다(§3). 남은 건 dev 항목(§4)과 결정 1건(F-14 Pretendard)이며, 이 PR을 막지는 않는다. 단 F-01의 lang 마킹과 F-14는 production 빌드(HP-103b) 전에 끝나야 한다.

## 2. 점검 방법

| 항목 | 방법 |
|---|---|
| 빌드 | `DK_CONTENT_MODE=preview pnpm --filter @dokyeong/web build` → `apps/web/out`을 `python3 -m http.server`로 서빙 |
| 스크린샷 | Playwright Chromium 1440×900·390×844, 일반·`reducedMotion: 'reduce'`, 페이지 10개(index, character, party, quests, quests/side-quest-a, cv, contact, credits, login, 404) + Instrument 페이지 4개 라이트 모드. 수정 후 320·390 재촬영 |
| 스크림 대비(실제 렌더) | 키 아트·스크림은 그대로 두고 `.title-screen__text`만 숨겨 캡처한 뒤, 텍스트 줄마다 해당 박스 안 모든 픽셀과 그 줄의 계산된 글자색 사이의 최저 대비를 구함(WCAG 상대 휘도). 4개 폭(390·1024·1440·1920) × 모션 2종. 불투명 배경이 있는 TBD 표시는 제외 |
| 포커스·타깃·CLS | Tab 순회로 `:focus-visible` 계산 스타일 확인, 모든 상호작용 요소의 bounding box 측정, `<img>` width/height 속성 확인 |
| 모션 | `document.getAnimations()`: reduce 환경 0개 / 일반 환경 루프 6종 실행, HUD 버튼 누른 뒤 0개 + `localStorage dk-motion=off` |
| 회귀 | 수정 후 e2e 111/111 통과(axe 포함), preview 출력 검사 19/19 통과, CSS 8.0 → 8.1 KB |

## 3. 발견 사항

| ID | 심각도 | 페이지·뷰포트 | 문제 | 조치 | 근거 |
|---|---|---|---|---|---|
| F-01 | Major | Quest 전체·전 폭 | 대문자 라벨용 자간(0.16em)이 한글에도 들어감: "근거와 측정", "해달", "역할", "기간·조직", "불변 규칙", "근거 2" 등. 한글 가독성 저하, 컨셉 보드의 실수를 그대로 옮김 | **CSS 수정**: 같은 라벨 클래스에서 `:lang(ko)`는 `letter-spacing: normal`, 그 안의 `:lang(en)` 구간만 자간 적용. **dev**: 한영이 섞인 라벨의 라틴 부분을 `<span lang="en">`으로 감쌀 것(§4-1). 감싸기 전까지는 그 라틴 부분이 자간 없이 표시됨(의도한 결과) | FOUNDATIONS §2.2(Barlow는 라틴 전용), ACCESSIBILITY §6 3.1.2 |
| F-02 | Minor | Quest 제목·메뉴 | `.q-heading`·`.q-title`·`.title-menu__label`·`.party-card__name`에 라벨 단계(0.16em)가 적용됨. 스펙은 heading·menu = 0.08em | **CSS 수정**: `--q-track`을 `quest-heading` / `quest-menu` 자간 토큰으로 바꿈 | FOUNDATIONS §2.2 `quest-heading`, `quest-menu` |
| F-03 | Minor | `/` 타이틀 | `.title-name { letter-spacing: 0.02em }` 하드코딩(컨셉 보드 값) | **CSS 수정**: `var(--dk-type-quest-title-letter-spacing)`(0) | GOVERNANCE §3 #1 |
| F-04 | Minor | `/` 390 | 메뉴 설명 줄바꿈이 항목마다 다름. "New Game" 설명만 라벨 아래로 떨어지고 나머지 3개는 옆에 붙음 | **CSS 수정**: `.title-menu__hint { flex: 1 1 10rem }`. 390에서는 4개 모두 옆에 붙고 New Game 설명은 자기 칸 안에서 2줄, 320에서는 4개 모두 라벨 아래로 내려감(일관됨) | QUEST §5, COMPONENTS 공통 |
| F-05 | Minor | `/party` 1440 | 선택된 카드 테두리가 초상 영역에서는 1px, 텍스트 영역에서는 2px. inset box-shadow가 자식 이미지 배경 밑에 그려지기 때문 | **CSS 수정**: inset 선을 `::after` 오버레이로 옮겨 사방 2px | FOUNDATIONS §5 `borderWidth.selected` |
| F-06 | Info | 문서 | 이름 불일치: 코드·QUEST.md는 "부엉이", 일부 문서는 "올빼미" | **결정: 정식 명칭 = 부엉이**(렌더 모델에 귀깃이 있음 — 귀깃이 있으면 부엉이). 고칠 곳: `docs/design/CONCEPT.md:136`, `docs/design/assets/quest/PROVENANCE.md:10`(Design, 다음 문서 PR), `docs/pm/DUET.md:14`(PM). 컨셉 보드는 시안 기록이라 그대로 둠. 영문 `owl`과 파일명은 변경 없음 | QUEST §3.1 |
| F-07 | Pass | `/` 히어로 | 스크림 실측(텍스트 줄별 최저값): 390 **5.55**(text.secondary) · 1024 **4.80**(link.default) · 1440 **5.50** · 1920 **5.34**. 전부 ≥ 4.5. 1024 link가 여유가 가장 작음(스크림 끝단 감쇠 구간) | 키 아트나 스크림 폭을 바꾸면 다시 측정 | QUEST §7, ACCESSIBILITY §2 |
| F-08 | Pass / Minor | 전 페이지 | 모든 Tab 정지점에 2px 실선 + 2px 오프셋(Quest 골드, Instrument 파랑), 애니메이션 없음. 키 아트 위 링 대비 ≥ 5.95(같은 골드 텍스트를 같은 스크림 위에서 측정, AC-013). Tab 순서는 본문 바로가기 → 로고 → 빠른 보기(AC-002 "3회 이내" 충족). COMPONENTS §14는 "두 번째"라고 적혀 있음 | 시각 순서 = DOM 순서이므로 구현을 유지하고 **Design이 §14 문구를 "Tab 3회 이내(로고 다음)"로 정정** | ACCESSIBILITY §5, COMPONENTS §14 |
| F-09 | Minor | 390(터치) | 단독 타깃이 모두 ≥ 32px라 스펙·WCAG 2.5.8은 통과. 다만 다음은 44px 미만: 헤더 nav 32, 푸터 링크 32, HUD 모션 버튼 32, `q-more` 32, 스킬 `summary` 32, 로고 33. 문장 안 링크는 예외 | Design v1.1 제안: Quest의 `(pointer: coarse)`에서 단독 링크·버튼 `min-height: control.height-lg`(48). 헤더 높이 변수와 scroll-padding에 영향이 있어 dev가 구현(§4-4) | COMPONENTS 공통 "타깃", WCAG 2.5.5(AAA, 권고) |
| F-10 | Pass / Minor | `/`, `/party` | 모든 `<img>`에 width/height가 있어 CLS 안전, 키 아트는 `eager`. 다만 ≥ 1024에서 첫 뷰포트에 보이는 해달이 `loading="lazy"` | dev: 첫 화면 해달은 `eager`(§4-5) | AC-12x, CONCEPT 성능 |
| F-11 | Minor | 320 | 헤더 nav가 가로 스크롤(스크롤바 숨김)이라 "QUESTS"가 잘리는데 잘렸다는 표시가 없음 | dev: 좁은 폭에서는 nav 줄바꿈 허용 또는 끝단 페이드 표시(§4-6) | ACCESSIBILITY 1.4.10 |
| F-12 | Minor | HUD | 누른 상태가 "▶ 배경 모션 끄기"로 보여 아이콘(재생)과 문구(끄기)가 반대로 읽힘 | dev: 문구는 스펙대로 고정하고 아이콘을 바꾸지 않음. 상태는 골드 테두리 + `aria-pressed`로 표시(§4-7) | COMPONENTS §15 |
| F-13 | Minor | HUD | HUD에 연락 링크가 없음(히어로 "연락:" 줄에만 있음). COMPONENTS §15 "HUD만 읽어도 누구·무엇·연락" 미충족 | D-004-3(이메일 공개 여부) 확정 후 HUD 오른쪽에 추가. 그때까지는 허용 | COMPONENTS §15 |
| F-14 | Major(결정) | 전 페이지 | Pretendard 미도입(dev 메모 §5-2). 한글이 OS 기본 서체로 표시되어 환경마다 행간·폭이 달라짐(CI 스크린샷은 Noto CJK). README §5와 다름 | Design 입장: production 전에 도입 필요. 안: 패키지 전체가 아니라 `pretendard` 1.3.9의 **동적 서브셋 woff2와 CSS만 벤더링**(OFL 고지 포함). 또는 `@fontsource-variable/pretendard`가 충분히 검증되면 사용. Architect 결정 요청 | README §5, SEC-02 |
| F-15 | Minor | `/credits` | 에이전트 캐릭터 4개 항목 제목이 모두 "AI 에이전트 캐릭터"라 서로 구별되지 않음 | dev: "Scribe · PM 에이전트(부엉이)" 형식으로(§4-8) | QUEST §3.6-5 |
| F-16 | Polish | `/contact`, `/quests/[slug]`, Instrument 푸터 | contact 리드 문단과 첫 dt 사이 여백이 ≈ 8px(블록 간격 `space.24` 이상이어야 함). 퀘스트 상세 메타 dl(48rem)과 본문(68ch)의 구분선 폭이 다름. Instrument 푸터 구분선이 콘텐츠 그리드보다 넓음 | dev 정리(§4-9) | FOUNDATIONS §3·§4 |
| F-17 | Polish | `/cv`, `/login` | 단계 목록이 "— 예 / 정"처럼 상태 단어 중간에서 줄바꿈됨 | dev: 상태 부분에 `white-space: nowrap` 또는 열 최소폭 확대 | Instrument 밀도 원칙 |
| F-18 | Pass | 전체 | reduce 환경: 애니메이션 0개, HUD 막대 최종값, 커서 보임, 입자 숨김. 일반 환경: 버튼 하나로 루프 6종이 모두 정지하고 설정이 저장됨 | — | ACCESSIBILITY §4, QUEST §6 |
| F-19 | Pass | `/cv`·`/contact`·`/credits`·`/login` | 빠른 보기(Instrument)는 OS 라이트/다크를 따름. 신호색은 파랑 하나, Quest 에셋 요청 0건(e2e), 콘텐츠는 Quest 표현과 1:1. 컨셉 Portfolio와 구조 일치(눈금 eyebrow, hairline 구획, mono 메타) | — | THEMES §2·§5, COMPONENTS §14 |

## 4. 이 리뷰에서 적용한 CSS (모두 `apps/web/src/styles/quest.css`)

| 위치(수정 후) | 내용 | 관련 |
|---|---|---|
| L51–54 | 공유 라벨 규칙에 `--q-track` 도입(기본값 = `quest-label` 자간) | F-01·F-02 |
| L57–102 | `:is(라벨 클래스):lang(ko)` → `--dk-font-letter-spacing-normal`, `:is(라벨 클래스) :lang(en)` → `var(--q-track)` | F-01 |
| L104–116 | `.q-heading/.q-title/.party-card__name` → `quest-heading` 자간, `.title-menu__label` → `quest-menu` 자간 | F-02 |
| L330 | `.title-name` 자간 `0.02em` → `var(--dk-type-quest-title-letter-spacing)` | F-03 |
| L408–409 | `.title-menu__hint { flex: 1 1 10rem }` | F-04 |
| L1215, L1237–1245 | `.party-card { position: relative }`, 선택 inset 선을 `::after` 오버레이로 이동 | F-05 |

새 토큰과 하드코딩 값은 없다(`10rem`은 기존 레이아웃 rem과 같은 방식). TS·콘텐츠·테스트·CSP 스크립트는 건드리지 않았다.

## 5. dev 항목

1. **lang 마킹(F-01, production 전 필수)**: 한영이 섞인 라벨의 라틴 구간을 `<span lang="en">`으로 감싼다: `Chapter 01`, `Avatar`, HUD `Phase … · Foundation`, `Main quest · Phase …`, `Side quest · Cleared`, `Quest journal`, `Unlocked`/`Locked`, `Passive`, 라틴 이름 `Dokyeong`(roster·party-card). 3.1.2에도 해당한다.
2. Pretendard 도입 방식은 Architect와 결정한다(F-14).
3. Design 후속(내 담당): COMPONENTS §14 Tab 순서 문구, 올빼미 → 부엉이 문서 2곳, CHANGELOG v1.0.1(자간 규칙 명문화: "자간은 라틴 대문자 구간에만").
4. `pointer: coarse`에서 Quest 단독 타깃 48px(F-09). Design v1.1 스펙이 확정된 뒤 진행.
5. 첫 뷰포트 해달 `loading="eager"`(F-10).
6. 320px nav 잘림 표시(F-11).
7. 모션 버튼 아이콘 교체 중단(F-12).
8. Credits 캐릭터 항목 제목 구별(F-15).
9. 간격·폭 정리(F-16), 단계 상태 줄바꿈(F-17).

증빙(커밋하지 않음): 스크린샷·측정 스크립트는 세션 scratchpad에 있음. PR에는 Playwright 라이트/다크·reduce 캡처를 첨부할 것(GOVERNANCE §3 #10).
