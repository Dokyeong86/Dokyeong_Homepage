# Accessibility — WCAG 2.2 AA

> 결론: 세 테마의 **텍스트 141쌍·UI 경계 33쌍·이미지 스크림 4쌍(총 178쌍)이 전부 기준을 통과**했다(2026-12-12, `contrast-check.mjs` 실측). 최저값은 텍스트 4.67:1(instrument.light), UI 경계 3.01:1(instrument.dark). 기준 미달 조합은 §3 "사용 금지"에 모았다.

## 1. 측정 방법

| 항목 | 내용 |
|---|---|
| 명령 | `node packages/design-tokens/src/contrast-check.mjs` (`--md`로 표 출력). 실패 1건 이상이면 exit 1 → CI 게이트 후보 |
| 식 | WCAG 2.x 상대 휘도 `L = 0.2126R + 0.7152G + 0.0722B`(sRGB 선형화, 임계 0.04045), 대비 `(L1 + 0.05) / (L2 + 0.05)` |
| 입력 | `tokens.json`의 `components`(정규 값). `hex`와 0.5/255 이상 어긋나면 무결성 오류 |
| 반투명 | `bg.hover`(Quest 골드 10%) 등 alpha 색은 해당 테마 `bg.canvas` 위에 합성한 뒤 측정 |
| 스크림 | 이미지 최악 조건 = 순백 픽셀(#FFFFFF) 위 `quest.scrim` 합성. 각 텍스트 토큰이 4.5:1을 넘는 **최소 alpha**도 산출 |
| 기준 | 텍스트 ≥ 4.5:1(1.4.3, 크기와 무관하게 본문 기준 적용) · 컨트롤 경계·포커스 링·주 버튼 면 ≥ 3:1(1.4.11) |
| 범위 밖 | `text.disabled`(1.4.3 예외, 참고값만 ⊘ 표시), `line.hairline`(장식), `primitive.color.art.*`(이미지 전용) |

### 실행 결과 요약 (원문 출력)

```
Summary (minimum ratio per theme × kind):
  instrument.light text  min 4.67  (text.tertiary on bg.selected)
  instrument.light ui    min 3.45  (line.control on bg.selected)
  instrument.dark text   min 4.91  (text.tertiary on bg.selected)
  instrument.dark ui     min 3.01  (line.control on bg.selected)
  quest.dark text        min 4.74  (text.tertiary on bg.selected)
  quest.dark ui          min 3.19  (line.control on bg.selected)
  quest.dark scrim       min 4.61  (link.default on quest.scrim(α0.8) on #FFFFFF)

178 pairs checked, 0 failed, 0 integrity errors.
```

## 2. 대비 실측표

읽는 법: 행 = 전경 토큰, 열 = 배경 토큰, 값 = 대비비. ⊘ = 비활성 참고값(기준 비적용, 정보 전달 금지).

#### `instrument.light`

| 글자 \ 배경 | `bg.canvas` | `bg.surface` | `bg.subtle` | `bg.hover` | `bg.selected` |
|---|---:|---:|---:|---:|---:|
| `text.primary` | 17.63 | 18.42 | 16.41 | 16.41 | 16.10 |
| `text.secondary` | 8.89 | 9.29 | 8.27 | 8.27 | 8.12 |
| `text.tertiary` | 5.11 | 5.34 | 4.76 | 4.76 | 4.67 |
| `link.default` | 6.81 | 7.12 | 6.34 | 6.34 | 6.22 |
| `link.hover` | 8.51 | 8.90 | 7.93 | 7.93 | 7.78 |
| `status.success` | 5.11 | 5.34 | 4.76 | 4.76 | 4.67 |
| `status.warning` | 5.38 | 5.62 | 5.01 | 5.01 | 4.92 |
| `status.danger` | 5.40 | 5.65 | 5.03 | 5.03 | 4.94 |
| `text.disabled` | 2.22 ⊘ | 2.32 ⊘ | 2.07 ⊘ | 2.07 ⊘ | 2.03 ⊘ |

| 종류 | 전경 | 배경 | 대비 | 기준 | 결과 |
|---|---|---|---:|---:|---|
| text | `text.on-action` | `action.primary` | 7.12 | 4.5 | PASS |
| text | `text.on-action` | `action.primary-hover` | 8.90 | 4.5 | PASS |
| ui | `line.control` | `bg.canvas` | 3.77 | 3 | PASS |
| ui | `line.control` | `bg.surface` | 3.94 | 3 | PASS |
| ui | `line.control` | `bg.subtle` | 3.51 | 3 | PASS |
| ui | `focus.ring` | `bg.canvas` | 6.81 | 3 | PASS |
| ui | `focus.ring` | `bg.surface` | 7.12 | 3 | PASS |
| ui | `focus.ring` | `bg.subtle` | 6.34 | 3 | PASS |
| ui | `action.primary` | `bg.canvas` | 6.81 | 3 | PASS |
| ui | `action.primary` | `bg.surface` | 7.12 | 3 | PASS |
| ui | `action.primary` | `bg.subtle` | 6.34 | 3 | PASS |
| ui | `focus.ring` | `bg.selected` | 6.22 | 3 | PASS |
| ui | `line.control` | `bg.selected` | 3.45 | 3 | PASS |

#### `instrument.dark`

| 글자 \ 배경 | `bg.canvas` | `bg.surface` | `bg.subtle` | `bg.hover` | `bg.selected` |
|---|---:|---:|---:|---:|---:|
| `text.primary` | 16.41 | 15.55 | 14.40 | 14.40 | 13.56 |
| `text.secondary` | 8.37 | 7.93 | 7.35 | 7.35 | 6.92 |
| `text.tertiary` | 5.94 | 5.63 | 5.21 | 5.21 | 4.91 |
| `link.default` | 8.00 | 7.58 | 7.02 | 7.02 | 6.61 |
| `link.hover` | 12.41 | 11.76 | 10.89 | 10.89 | 10.25 |
| `status.success` | 8.78 | 8.32 | 7.70 | 7.70 | 7.25 |
| `status.warning` | 10.10 | 9.57 | 8.87 | 8.87 | 8.35 |
| `status.danger` | 7.13 | 6.75 | 6.25 | 6.25 | 5.89 |
| `text.disabled` | 2.09 ⊘ | 1.98 ⊘ | 1.84 ⊘ | 1.84 ⊘ | 1.73 ⊘ |

| 종류 | 전경 | 배경 | 대비 | 기준 | 결과 |
|---|---|---|---:|---:|---|
| text | `text.on-action` | `action.primary` | 8.00 | 4.5 | PASS |
| text | `text.on-action` | `action.primary-hover` | 12.41 | 4.5 | PASS |
| ui | `line.control` | `bg.canvas` | 3.64 | 3 | PASS |
| ui | `line.control` | `bg.surface` | 3.45 | 3 | PASS |
| ui | `line.control` | `bg.subtle` | 3.20 | 3 | PASS |
| ui | `focus.ring` | `bg.canvas` | 8.00 | 3 | PASS |
| ui | `focus.ring` | `bg.surface` | 7.58 | 3 | PASS |
| ui | `focus.ring` | `bg.subtle` | 7.02 | 3 | PASS |
| ui | `action.primary` | `bg.canvas` | 8.00 | 3 | PASS |
| ui | `action.primary` | `bg.surface` | 7.58 | 3 | PASS |
| ui | `action.primary` | `bg.subtle` | 7.02 | 3 | PASS |
| ui | `focus.ring` | `bg.selected` | 6.61 | 3 | PASS |
| ui | `line.control` | `bg.selected` | 3.01 | 3 | PASS |

#### `quest.dark`

| 글자 \ 배경 | `bg.canvas` | `bg.surface` | `bg.subtle` | `bg.hover` | `bg.selected` |
|---|---:|---:|---:|---:|---:|
| `text.primary` | 17.47 | 16.49 | 15.13 | 15.17 | 13.13 |
| `text.secondary` | 9.47 | 8.94 | 8.20 | 8.22 | 7.12 |
| `text.tertiary` | 6.31 | 5.96 | 5.47 | 5.48 | 4.74 |
| `link.default` | 8.14 | 7.69 | 7.05 | 7.07 | 6.12 |
| `link.hover` | 12.63 | 11.92 | 10.94 | 10.97 | 9.49 |
| `status.success` | 8.93 | 8.44 | 7.74 | 7.76 | 6.71 |
| `status.warning` | 10.28 | 9.71 | 8.91 | 8.93 | 7.73 |
| `status.danger` | 7.25 | 6.85 | 6.28 | 6.30 | 5.45 |
| `quest.rarity` | 10.28 | 9.71 | 8.91 | 8.93 | 7.73 |
| `quest.star` | 13.58 | 12.83 | 11.76 | 11.80 | 10.21 |
| `quest.locked` | 6.31 | 5.96 | 5.47 | 5.48 | 4.74 |
| `text.disabled` | 4.24 ⊘ | 4.00 ⊘ | 3.67 ⊘ | 3.68 ⊘ | 3.19 ⊘ |

| 종류 | 전경 | 배경 | 대비 | 기준 | 결과 |
|---|---|---|---:|---:|---|
| text | `text.on-action` | `action.primary` | 10.28 | 4.5 | PASS |
| text | `text.on-action` | `action.primary-hover` | 12.47 | 4.5 | PASS |
| ui | `line.control` | `bg.canvas` | 4.24 | 3 | PASS |
| ui | `line.control` | `bg.surface` | 4.00 | 3 | PASS |
| ui | `line.control` | `bg.subtle` | 3.67 | 3 | PASS |
| ui | `focus.ring` | `bg.canvas` | 10.28 | 3 | PASS |
| ui | `focus.ring` | `bg.surface` | 9.71 | 3 | PASS |
| ui | `focus.ring` | `bg.subtle` | 8.91 | 3 | PASS |
| ui | `action.primary` | `bg.canvas` | 10.28 | 3 | PASS |
| ui | `action.primary` | `bg.surface` | 9.71 | 3 | PASS |
| ui | `action.primary` | `bg.subtle` | 8.91 | 3 | PASS |
| ui | `focus.ring` | `bg.selected` | 7.73 | 3 | PASS |
| ui | `line.control` | `bg.selected` | 3.19 | 3 | PASS |
| scrim | `text.primary` | `quest.scrim(α0.8) on #FFFFFF` | 9.89 | 4.5 | PASS · min α 0.6 |
| scrim | `text.secondary` | `quest.scrim(α0.8) on #FFFFFF` | 5.36 | 4.5 | PASS · min α 0.76 |
| scrim | `quest.rarity` | `quest.scrim(α0.8) on #FFFFFF` | 5.83 | 4.5 | PASS · min α 0.74 |
| scrim | `link.default` | `quest.scrim(α0.8) on #FFFFFF` | 4.61 | 4.5 | PASS · min α 0.8 |

## 3. 사용 금지 조합 (기준 미달 또는 측정 범위 밖)

| 조합 | 측정값 | 이유 · 대안 |
|---|---|---|
| `text.disabled`를 정보 텍스트로 사용 | 1.73–4.24 | 비활성 컨트롤 레이블에만. 비활성 이유는 `text.tertiary`로 별도 안내 |
| `line.hairline`으로 컨트롤 경계 표시 | 측정 안 함(장식) | 입력·체크박스·버튼 외곽은 `line.control` |
| `primitive.color.art.*`를 텍스트·경계에 사용 | 측정 안 함 | 이미지 전용. UI는 의미 토큰만 |
| v0 `#8C8E95`(light control-border) on `#F2F2EE` | 2.91 | v1에서 `#7E8087`로 교체(3.51). CHANGELOG 참조 |
| Quest 이미지 위 텍스트, 스크림 alpha < 0.80 | `link.default` 최소 α 0.80 | 링크·보조 텍스트가 있는 영역은 α ≥ 0.80. 제목(`text.primary`)만 있는 영역은 α ≥ 0.60 |
| 컨셉 보드식 그라디언트 스크림(α .94 → .72, 텍스트 열 안에서 감쇠) on 실제 키 아트 | text.secondary 4.21 · link.default 3.62 | `starry.webp` 실측(QUEST.md §7). 텍스트 열은 α ≥ 0.80 평탄, 감쇠는 열 밖에서 |
| 상태색만으로 의미 전달(점·테두리만) | — | 1.4.1 — 항상 텍스트 라벨 동반 |
| 정의되지 않은 전경/배경 조합(예: `link.default` on `action.primary`) | 측정 안 함 | 쓰려면 스크립트에 쌍을 추가하고 통과를 확인한 뒤 사용 |

여유가 작은 조합(재조정 시 먼저 확인): `line.control` on `bg.selected` (instrument.dark 3.01), `text.tertiary` on `bg.selected` (instrument.light 4.67).

## 4. 모션 (2.2.2 · 2.3.1 · 2.3.3 참고)

| 조건 | 규칙 |
|---|---|
| `prefers-reduced-motion: reduce` | 모든 루프 정지(첫 프레임 또는 대표 정지 프레임), 진행 막대는 최종 값으로 즉시 표시, 이동·확대 전환 제거. 상태 이해에 필요한 opacity 전환만 `duration.fast` 이하로 허용 |
| 5초 넘게 자동 재생되는 움직임(별·소용돌이·호흡·입자) | 2.2.2 — QuestHUD의 **모션 끄기** 버튼으로 일시정지 가능해야 함. 선택은 저장 |
| 화면 밖·백그라운드 탭 | 루프 정지(`visibilitychange`, 뷰포트 밖) — 배터리·CPU 보호 |
| 깜박임 | 초당 3회 초과 점멸 금지(2.3.1). 별 반짝임 1주기 3200ms, 커서 1000ms |
| 패럴랙스·스크롤 하이재킹 | 금지(CONCEPT §7) |

## 5. 포커스

| 규칙 | 값 |
|---|---|
| 표시 | `outline: focus.width(2px) solid focus.ring; outline-offset: focus.offset(2px)` — `:focus-visible`에만 |
| 대비 | 포커스 링 vs 배경 최저: instrument.light 6.22, instrument.dark 6.61, quest 7.73(모두 bg.selected 위) |
| 애니메이션 | 없음(`duration.instant`) |
| 가림 방지(2.4.11) | sticky 헤더·QuestHUD 높이만큼 `scroll-padding-top/bottom` 지정 — 포커스된 요소가 고정 바에 가리지 않게 |
| 순서 | DOM 순서 = 시각 순서. 첫 포커스: "본문 바로가기" → (Quest) "빠른 보기 · 게임 없이" |
| 모달 | 열릴 때 내부로 이동, 닫히면 연 요소로 복귀(Dialog 스펙) |

## 6. WCAG 2.2 AA 체크리스트 (설계 단계)

| SC | 항목 | 시스템 대응 | 상태 |
|---|---|---|---|
| 1.1.1 | 대체 텍스트 | 키 아트·캐릭터 alt 초안은 QUEST.md §5, 장식 요소 `aria-hidden` | 스펙 완료 |
| 1.3.1 | 정보와 관계 | 표는 `<table>`+`<th scope>`, 폼은 `<label>`, 영수증은 `<dl>` | 스펙 완료 |
| 1.4.1 | 색만으로 전달 금지 | 상태 = 점 + 텍스트, 본문 링크 밑줄 | 스펙 완료 |
| 1.4.3 / 1.4.11 | 대비 | §2 실측, 178/178 통과 | 측정 완료 |
| 1.4.4 / 1.4.10 | 확대·리플로 | rem 단위 출력, 320px 폭에서 가로 스크롤 없음(데이터 표 제외 — 스크롤 영역에 포커스 가능) | 구현 후 확인 |
| 1.4.12 | 텍스트 간격 | 고정 높이 텍스트 상자 금지(컨트롤 높이는 min-height) | 스펙 완료 |
| 1.4.13 | 호버 콘텐츠 | 툴팁은 Esc로 닫힘·호버 유지·지속 | 구현 후 확인 |
| 2.1.1 / 2.1.2 | 키보드·트랩 없음 | 컴포넌트별 키보드 표(COMPONENTS.md) | 스펙 완료 |
| 2.2.1 | 시간 조절 | 행동 포함 Toast는 자동 닫힘 없음, 정보 Toast는 호버·포커스 시 정지 | 스펙 완료 |
| 2.2.2 | 일시정지 | QuestHUD 모션 끄기 | 스펙 완료 |
| 2.4.1 | 블록 건너뛰기 | "본문 바로가기" 링크 | 스펙 완료 |
| 2.4.7 / 2.4.11 | 포커스 표시·가림 방지 | §5 | 스펙 완료 |
| 2.5.7 | 드래그 대체 | 드래그 UI 없음(정렬은 버튼) | 스펙 완료 |
| 2.5.8 | 타깃 크기 ≥ 24px | `control.height-sm` 32px 최소, 인라인 링크 예외 | 스펙 완료 |
| 3.1.1 / 3.1.2 | 언어 | `<html lang="ko">`, 영문 구간 `lang="en"`(Quest 메뉴 라벨) | 구현 후 확인 |
| 3.3.1 / 3.3.3 | 오류 식별·제안 | TextField 오류 = 아이콘 + 텍스트 + 해결 방법 | 스펙 완료 |
| 3.3.7 | 중복 입력 | 가입·연결 흐름에서 이미 입력한 값 재요청 금지 | 스펙 완료 |
| 3.3.8 | 접근 가능한 인증 | 비밀번호 붙여넣기·비밀번호 관리자 허용, 인지 퍼즐 금지(Turnstile은 비대화형 모드) | 구현 후 확인 |
| 4.1.2 / 4.1.3 | 이름·역할·값, 상태 메시지 | ARIA 표(COMPONENTS.md), Toast `role="status"` | 스펙 완료 |

## 7. 컴포넌트별 점검 기록

구현(`packages/ui/`) 후 아래 표에 결과를 채운다. 도구: 키보드 단독, VoiceOver(macOS Safari), NVDA(Windows Firefox), axe 자동 점검. 미구현 상태에서는 "대기".

| 컴포넌트 | 키보드 | VoiceOver | NVDA | axe | 점검일 |
|---|---|---|---|---|---|
| 15종 전부(COMPONENTS.md) | 대기 | 대기 | 대기 | 대기 | — |
