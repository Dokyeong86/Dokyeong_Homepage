# Foundations — v1.0.0

> 결론: 값은 전부 `packages/design-tokens/src/tokens.json`에 있다. 이 문서는 그 값을 **언제·왜** 쓰는지 설명한다. 문서와 JSON이 다르면 JSON이 맞고, 문서를 고친다.

## 1. 색

### 1.1 원시 램프 (`primitive.color.*`, CSS로 출력하지 않음)

| 램프 | 단계 → 값 | 성격 |
|---|---|---|
| `neutral` | 0 `#FFFFFF` · 25 `#FAFAF8` · 50 `#F2F2EE` · 100 `#ECECE8` · 150 `#E3E3DE` · 300 `#A8AAB0` · 400 `#8C8E95` · 450 `#7E8087` · 500 `#686B72` · 700 `#45474D` · 800 `#25272C` · 850 `#1A1C20` · 900 `#131417` · 950 `#0C0D0F` · black `#000000` | 종이(라이트)·흑연(다크), 약한 웜톤 |
| `blue` (hue 231°) | 50 `#ECEFFF` · 100 `#C3CCFF` · 300 `#8FA0FF` · 600 `#2440E6` · 700 `#1A33C9` · 900 `#1A1F3D` | Instrument Blue — 유일한 상호작용 신호 |
| `gold` (hue 40°) | 300 `#F0C878` · 400 `#E2B45B` · 700 `#8F5D00` | 희귀도·Quest 주 행동·경고 |
| `green` | 400 `#4CC38A` · 600 `#1C7A4A` | 성공 상태 |
| `red` | 400 `#FF6F61` · 600 `#BF3328` | 위험 상태 |
| `night` (hue 222–224°) | 950 `#060A14` · 900 `#0B1222` · 850 `#121B30` · 800 `#1A2647` · 750 `#1F2B45` · 500 `#647499` · 400 `#8592AB` · 200 `#A9B4C8` · 50 `#EEF1F5` | Quest 밤하늘 |
| `art` | QUEST.md §3 | 키 아트·3D 렌더 전용. UI 사용 금지 |

### 1.2 의미 토큰 (`theme.<theme>.<mode>.color.*`)

| 의미 | instrument.light | instrument.dark | quest.dark | 쓰임 |
|---|---|---|---|---|
| `bg.canvas` | `#FAFAF8` | `#0C0D0F` | `#060A14` | 페이지 배경 |
| `bg.surface` | `#FFFFFF` | `#131417` | `#0B1222` | 입력·패널·다이얼로그 |
| `bg.subtle` | `#F2F2EE` | `#1A1C20` | `#121B30` | 표 헤더·보조 구역 |
| `bg.hover` | `#F2F2EE` | `#1A1C20` | `#E2B45B` 10% | 행·메뉴 호버 |
| `bg.selected` | `#ECEFFF` | `#1A1F3D` | `#1A2647` | 선택 행·현재 항목 |
| `bg.backdrop` | `#131417` 40% | `#000000` 64% | `#060A14` 72% | 모달 뒤 |
| `line.hairline` | `#E3E3DE` | `#25272C` | `#1F2B45` | 장식 구분선(대비 요건 없음 — 정보 전달 금지) |
| `line.control` | `#7E8087` | `#686B72` | `#647499` | 입력·체크박스 경계(≥3:1) |
| `text.primary` | `#131417` | `#ECECE8` | `#EEF1F5` | 본문·제목 |
| `text.secondary` | `#45474D` | `#A8AAB0` | `#A9B4C8` | 보조 설명 |
| `text.tertiary` | `#686B72` | `#8C8E95` | `#8592AB` | 메타·Tick 라벨 |
| `text.disabled` | `#A8AAB0` | `#45474D` | `#647499` | 비활성 전용(WCAG 예외) |
| `text.on-action` | `#FFFFFF` | `#0C0D0F` | `#060A14` | 주 버튼 위 글자 |
| `action.primary` / `-hover` | `#2440E6` / `#1A33C9` | `#8FA0FF` / `#C3CCFF` | `#E2B45B` / `#F0C878` | 주 행동 |
| `link.default` / `.hover` | `#2440E6` / `#1A33C9` | `#8FA0FF` / `#C3CCFF` | `#8FA0FF` / `#C3CCFF` | 링크 |
| `focus.ring` | `#2440E6` | `#8FA0FF` | `#E2B45B` | 포커스 표시 |
| `status.success` | `#1C7A4A` | `#4CC38A` | `#4CC38A` | 상태 전용 |
| `status.warning` | `#8F5D00` | `#E2B45B` | `#E2B45B` | 상태 전용 |
| `status.danger` | `#BF3328` | `#FF6F61` | `#FF6F61` | 상태 전용 |
| `quest.rarity` | — | — | `#E2B45B` | 희귀도·챕터 라벨·해금 |
| `quest.star` | — | — | `#F5D36B` | 별빛 강조(화면당 1곳) |
| `quest.locked` | — | — | `#8592AB` | 잠긴 스킬 |
| `quest.scrim` | — | — | `#060A14` 80% | 이미지 위 본문 영역 최소 스크림 |

규칙
- 컴포넌트는 **의미 토큰만** 참조한다. 원시 램프 직접 참조는 리뷰에서 반려.
- 상태색은 혼자 쓰지 않는다: 항상 아이콘 또는 텍스트를 함께(WCAG 1.4.1).
- Quest에서 `status.warning`과 `quest.rarity`가 같은 골드다 → Quest 화면의 경고는 반드시 아이콘 + "주의" 텍스트를 붙인다.

## 2. 타이포그래피

### 2.1 척도 (`primitive.font.size`, 1.25배, 기준 16px)

| 토큰 | 100 | 200 | 300 | 400 | 500 | 600 | 700 | 800 | 900 | 1000 | 1100 | 1200 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| px | 12 | 14* | 16 | 20 | 25 | 31 | 39 | 49 | 61 | 76 | 95 | 119 |

\* 14px는 척도 밖 실용 단계(고밀도 UI·표). 1000 이상은 Quest 라틴 제목 전용.

### 2.2 스타일 (`typography.*`)

| 스타일 | 서체 | 크기 | 행간 | 굵기 | 자간 | 쓰임 |
|---|---|---|---|---|---|---|
| `display` | sans | 49 | 1.2 | 600 | −0.02em | Portfolio 히어로(빠른 보기) |
| `h1` / `h2` | sans | 39 / 31 | 1.2 | 600 | −0.02em | 페이지·섹션 제목 |
| `h3` / `h4` | sans | 25 / 20 | 1.2 | 600 | 0 | 하위 제목 |
| `body` | sans | 16 | 1.65 | 400 | 0 | 장문(최대 68ch) |
| `ui` | sans | 14 | 1.4 | 400 | 0 | 컨트롤·표·고밀도 화면 |
| `caption` | sans | 12 | 1.4 | 400 | 0 | 보조 설명 |
| `tick` | mono | 12 | 1.4 | 500 | 0 | Tick 라벨·출처·시간 |
| `data` | mono | 14 | 1.4 | 400 | 0 | 수치·ID |
| `quest-title` | display | 119 (모바일 76) | 0.9 | 700 | 0 | 타이틀 화면 이름(대문자, 라틴) |
| `quest-heading` | display | 39 | 1.2 | 600 | 0.08em | Quest 섹션 제목(대문자) |
| `quest-menu` | display | 20 | 1.2 | 600 | 0.08em | 타이틀 메뉴 항목 |
| `quest-label` | display | 14 | 1.2 | 600 | 0.16em | 챕터·희귀도 라벨 |

규칙: 숫자는 `font-variant-numeric: tabular-nums` 기본. Barlow Condensed는 한글 글리프가 없다 → 한글 문장은 언제나 `sans`. Quest 제목 크기 전환은 `clamp(76px, 10vw, 119px)` 범위로만(척도 단계 사이 보간).

**자간 규칙(v1.1.0)**: 양수 자간(`quest-heading`·`quest-menu` 0.08em, `quest-label` 0.16em)은 **라틴 대문자 구간에만** 적용한다. 한글(`:lang(ko)`)은 `letter-spacing: normal`. 한영이 섞인 라벨은 라틴 구간을 `<span lang="en">`으로 감싸고, 그 구간에만 자간을 준다. 감싸지 않은 라틴 구간은 자간 없이 표시되는 것이 의도된 결과다. 근거: Barlow Condensed는 라틴 전용이고, 한글에 넓은 자간을 주면 낱자가 흩어져 읽기 어렵다(REVIEW-HP-103a F-01, WCAG 3.1.2).

## 3. 간격·크기

| 토큰 | 값(px) | 대표 쓰임 |
|---|---|---|
| `space.4` · `space.8` | 4 · 8 | 아이콘-라벨 간격, 칩 내부 |
| `space.12` · `space.16` | 12 · 16 | 컨트롤 내부 여백, 폼 필드 사이 |
| `space.24` · `space.32` | 24 · 32 | 그리드 거터, 블록 사이 |
| `space.48` · `space.64` | 48 · 64 | 섹션 사이 |
| `space.96` · `space.128` | 96 · 128 | Portfolio·Quest 장 구분 |
| `control.height-sm/md/lg` | 32 / 40 / 48 | 버튼·입력 높이(모두 ≥ 24px, WCAG 2.5.8) |
| `control.icon-sm/md` | 16 / 20 | 아이콘(선 1.5px, 20px 그리드) |
| `layout.dialog-sm/md` · `layout.sheet` | 400 / 560 · 400 | 다이얼로그·시트 폭(뷰포트 − 2×margin 이하로 축소) |

## 4. 그리드·브레이크포인트

| 구간 | 폭 | 열 | 거터 | 바깥 여백 |
|---|---|---|---|---|
| compact | < 640 | 4 | 16 | `grid.margin-compact` 16 |
| medium | 640–1023 | 8 | 24 | `grid.margin-medium` 24 |
| expanded | ≥ 1024 | 12 | 24 | `grid.margin-expanded` 48 |
| wide | ≥ 1440 | 12 | 24 | 콘텐츠 최대 폭 `grid.maxWidth` 1200, 가운데 정렬 |

- Platform 3분할(expanded 이상): Sources 3열 · Workspace 6열 · Provenance 3열. medium에서 Provenance는 Sheet로, compact에서 Sources는 상단 선택기로.
- 본문 읽기 폭: `grid.readingWidth` 68ch.

## 5. Radius·선

| 토큰 | 값 | 쓰임 |
|---|---|---|
| `radius.none` | 0 | 레이아웃 구획, Quest 패널 |
| `radius.xs` | 2 | 태그·칩·스위치 |
| `radius.sm` | 4 | 버튼·입력·다이얼로그 |
| `radius.circle` | 9999 | Node 점·라디오만(알약형 버튼 금지) |
| `borderWidth.hairline` | 1 | 모든 구분선·컨트롤 경계 |
| `borderWidth.selected` · `focus.width` · `focus.offset` | 2 · 2 · 2 | 선택 표시(탭 밑줄 등)·포커스 링 |

## 6. Elevation

| 단계 | 표현 | 대상 | `layer` |
|---|---|---|---|
| 0 (평면) | 그림자 없음, `line.hairline` | 페이지·패널·표·sticky 헤더 | `base` 0 · `sticky` 10 |
| 1 (뜬 것) | `shadow.overlay` + `line.hairline` 테두리 | Dialog·Sheet·Popover·Select 목록·Toast | `overlay` 100 · `toast` 200 |

`shadow.overlay` = `0 8px 24px 0` 검정 8%(light) / 48%(instrument.dark) / 56%(quest). 다크에서는 그림자가 잘 안 보이므로 테두리를 반드시 병행한다. 2단계 이상 쌓지 않는다(다이얼로그 위 다이얼로그 금지).

## 7. 모션

| 토큰 | 값 | 쓰임 |
|---|---|---|
| `duration.instant` | 0ms | 포커스 링(애니메이션 금지) |
| `duration.fast` | 120ms | 호버·체크·탭 전환 |
| `duration.base` | 200ms | Dialog·Sheet·Toast 진입 |
| `duration.slow` | 320ms | 로그인 전환(Quest → Instrument) |
| `duration.toast` | 6000ms | 정보성 Toast 자동 닫힘(호버·포커스 시 정지) |
| `duration.quest-*` | QUEST.md §6 | Quest 연출 |
| `easing.standard` | cubic-bezier(0.2, 0, 0, 1) | 진입·상태 변화(감속) |
| `easing.exit` | cubic-bezier(0.4, 0, 1, 1) | 퇴장 |
| `easing.linear` | cubic-bezier(0, 0, 1, 1) | 입자·진행 루프 |
| `easing.ambient` | cubic-bezier(0.37, 0, 0.63, 1) | 호흡·부유 |

규칙: `transform`·`opacity`만 애니메이션한다(레이아웃 속성 금지). 튕김(overshoot) 이징 없음. 퇴장은 진입보다 짧게(`fast`). `prefers-reduced-motion: reduce` 처리는 ACCESSIBILITY.md §4.

## 8. 아이콘

단일 세트, 선 1.5px, 20px 그리드, 둥근 끝. 장식 아이콘은 `aria-hidden="true"`, 의미 아이콘은 텍스트 라벨과 함께. 이모지 아이콘 금지. 아이콘 세트 선정(라이선스 포함)은 HP-103에서 dev와 확정 — 후보는 MIT/ISC 라이선스 세트만.
