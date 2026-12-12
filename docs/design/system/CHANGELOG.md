# Changelog

형식: [Keep a Changelog](https://keepachangelog.com/ko/1.1.0/) · 버전: SemVer(규칙은 GOVERNANCE.md §1). 기준선 v0 = CONCEPT.md §5(HP-008) + §10.2.

## [1.0.0] — 2026-12-12 (HP-012)

### Added
- 단일 원천 `packages/design-tokens/src/tokens.json`(W3C DTCG Format 2025.10): 원시 램프 7종(neutral·blue·gold·green·red·night·art), 타입 척도 12단계, 간격 11단계, radius·선·포커스·그리드·브레이크포인트·레이어·컨트롤 높이·레이아웃 폭, 모션 시간 13종·이징 4종, 텍스트 스타일 14종.
- 테마 3세트 `instrument.light` · `instrument.dark` · `quest.dark` — 같은 의미 이름 22개(색 21 + 그림자 1), Quest 전용 4개 추가.
- 의미 토큰 신설: `bg.hover`, `bg.selected`, `bg.backdrop`, `text.disabled`, `text.on-action`, `action.primary-hover`, `link.hover`, `focus.ring`, `quest.rarity/star/locked/scrim`.
- 대비 검증 스크립트 `contrast-check.mjs`: 178쌍 단언, alpha 합성, hex↔components 무결성 검사, 이미지 스크림 최소 α 산출.
- 키 아트 스크림 실측 도구 `docs/design/system/tools/scrim-check.py`.
- 문서: README · FOUNDATIONS · THEMES · ACCESSIBILITY · COMPONENTS(15종) · QUEST(v2.1) · GOVERNANCE.
- Quest 아트 토큰 `primitive.color.art.*`: 실제 키 아트·3D 렌더 값(하늘 램프, 키/림/반구 광원, 캐릭터 기본색).

### Changed (v0 대비)
| 토큰(v1 이름) | v0 | v1 | 이유 · 실측 |
|---|---|---|---|
| light `line.control` | `#8C8E95` | `#7E8087` | **v0 결함**: `surface-2`(#F2F2EE) 위 2.91:1로 3:1 미달 → 3.51, `bg.selected` 위 3.45 |
| light `text.primary` | `#111214` | `#131417` | 원시값 통합(다크 surface와 공유). 대비 17.93 → 17.63 |
| dark `text.tertiary` | `#8A8D94` | `#8C8E95` | 원시값 통합. 5.85 → 5.94 |
| dark `line.control` | `#6B6E75` | `#686B72` | light `text.tertiary`와 통합. bg.selected 위 3.01(최저 여유) |
| dark `accent` → `action.primary`·`link`·`focus.ring` | `#8595FF` | `#8FA0FF` | Quest 링크와 같은 Instrument Blue로 통합. 7.17 → 8.00 |
| dark `warning` | `#E2A63B` | `#E2B45B` | Rarity Gold와 통합(CONCEPT §10.1 "상태색(골드) 공유"). 9.03 → 10.10 |
| Quest 배경 `#07090D` / 패널 `#0E1218` / 선 `#2A3340` | 중립 흑청 | `#060A14` / `#0B1222` / `#1F2B45` | 별밤 울트라마린 계열(hue 222–224°)로 이동 |
| Quest 보조 텍스트 | `#A7B0BD` | `#A9B4C8` | 같은 hue 계열, 9.47:1 |
| 이름 체계 | `bg`, `surface`, `surface-2`, `line`, `control-border`, `text-2`, `text-3`, `accent`, `accent-weak` | `bg.canvas`, `bg.surface`, `bg.subtle`, `line.hairline`, `line.control`, `text.secondary`, `text.tertiary`, `action.primary`/`link.default`, `bg.selected` | 테마 간 동일 의미 이름, 계층 구조 |
| Quest 이미지 원천(QUEST.md) | 실사 키 아트·실사 인물·초상 | 별밤 오마주(코드 생성)·3D 해달·3D 동물 4종 | D-012 |

### Removed
- 없음(v0은 문서 값이었고 코드 소비처가 없음 — major 증가 사유 아님).

### Known gaps
- CSS 변수 생성 확인: B2 생성기 완료 대기.
- 컴포넌트 키보드·스크린리더 점검: `packages/ui/` 구현 후(ACCESSIBILITY.md §7).
- 키 아트 웹 용량 724.3 KB > 목표 400 KB(HP-108).
