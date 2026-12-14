# Changelog

형식: [Keep a Changelog](https://keepachangelog.com/ko/1.1.0/) · 버전: SemVer(규칙은 GOVERNANCE.md §1). 기준선 v0 = CONCEPT.md §5(HP-008) + §10.2.

## [1.3.0] — 2026-12-14 (HP-035 P1 첫 화면 폰트)

### Added
- `FONT-LOADING.md`: 첫 화면 폰트 4개(사이트 글리프 서브셋 Pretendard 400–700, Barlow 600·700 기본 라틴, JetBrains Mono 400–500 기본 라틴), 시험 합계 106.9 KB, preload 2개, 메트릭 보정 대체 폰트, 수용 기준 A1–A6. 근거: PERF-HP-108(폰트 15개 384.9 KB).

### Changed
- README §5 폰트 로딩 문구: "Barlow 700만 preload" → FONT-LOADING.md 참조.

### Changed (같은 날 보강)
- FONT-LOADING §3: 서체별 처리 방식 지정 — Pretendard `swap`+메트릭 보정+preload, Barlow 700 `swap`+preload+타이틀 높이 고정, Barlow 600·JetBrains Mono `optional`(ADR-0010 §3 개정 1 요청).

### Notes
- 토큰·타이포 스타일 변경 없음. 라이선스: Pretendard 서브셋은 이름 변경 필수(RFN), Barlow·JetBrains Mono는 RFN 없음 — PO 확인으로 확정(FONT-LOADING §5).

## [1.2.1] — 2026-12-13 (HP-017 리뷰)

스펙을 구현 편차에 맞춘 정정(patch). 토큰 변경 없음.

### Changed
- COMPONENTS §10 Dialog·Sheet, §11 Toast reduced-motion: "opacity만" → "전환 없이 즉시 표시"(REVIEW-HP-017 ②).
- GALLERY §3.1: `text.on-action`·`text.disabled` 견본은 원래 짝 배경에(①). §5: 상호작용은 이미지 또는 계산된 스타일 단언으로 검증(④). §6 reduced-motion 행 정정.
- GOVERNANCE §4: 상대 단위(`%`, `vw`·`vh`)를 토큰과 함께 쓰는 레이아웃 계산을 예외 목록에 명문화(③).

## [1.2.0] — 2026-12-13 (HP-017 갤러리 스펙, HP-013(b))

### Added
- `GALLERY.md`: 컴포넌트 갤러리 레이아웃 스펙 — 테마별 정적 HTML 3장, 토큰 견본, 11종 상태 매트릭스, 상호작용 캡처, 테스트·증빙 매트릭스, Design 리뷰 체크리스트.

### Known gaps
- Select combobox 변형: HP-017에서 미구현(REVIEW-HP-014 #6). 첫 소비처가 생길 때 별도 작업.
- Tabs·Panel·Toast 구현과 갤러리 구역: HP-017 범위 밖.

## [1.1.1] — 2026-12-13 (HP-014 리뷰)

문서 수정만(patch).

### Changed
- COMPONENTS 공통 규칙에 "토큰 표기" 행 추가: 문서의 `text.primary` 같은 줄임 표기와 `tokens.ts`·CSS의 전체 경로(`color.text.primary`, `--dk-color-text-primary`)의 대응, 공통 컴포넌트의 `color.quest.*` 사용 금지(REVIEW-HP-014 n1·m2).

## [1.1.0] — 2026-12-13 (HP-012 후속, REVIEW-HP-103a)

토큰 값·이름 변경 없음. 컴포넌트 공통 규칙 추가가 있어 minor(GOVERNANCE §1).

### Added
- 터치 타깃 규칙(COMPONENTS 공통 "타깃"): `@media (pointer: coarse)`에서 단독 링크·버튼은 `control.height-lg` 48px 이상, 인라인 링크 예외, 두 줄 헤더는 헤더 높이 변수·`scroll-padding-top` 동반 조정(F-09). 구현은 `4826d39`(dev)에 이미 반영되어 있어 스펙이 구현을 뒤따라 명문화한 것.
- 자간 규칙(FOUNDATIONS §2.2): 양수 자간은 라틴 대문자 구간에만, 한글은 `normal`, 혼합 라벨은 `<span lang="en">`(F-01·F-02).

### Changed
- COMPONENTS §14 QuickViewToggle 포커스 순서: "본문 바로가기 다음 두 번째" → "본문 바로가기 → 로고 다음, Tab 3회 이내"(구현·AC-002와 일치, F-08).
- QUEST.md §8 키 아트 용량 행: v1.1 에셋(HP-018) 실측으로 갱신 — LCP 후보 1920w AVIF 277.9 KB, 모바일 1080w AVIF 222.3 KB, 2560w AVIF 409.4 KB(대형 화면 전용, 소폭 초과).

### Fixed
- `contrast-check.mjs`: 쓰이지 않는 `hex` 헬퍼 삭제(lint 경고 1건, REVIEW-RUN03 §1). 검사 로직·결과 변화 없음.

### Known gaps (1.0.0 목록 갱신)
- ~~CSS 변수 생성 확인: B2 생성기 완료 대기~~ → 해소: `packages/design-tokens/scripts/to-css.ts` → `dist/tokens.css`에 세 테마 선택자 생성 확인(REVIEW-RUN03 §7 AC1).
- 컴포넌트 키보드·스크린리더 점검: `packages/ui/` 구현 후(ACCESSIBILITY.md §7, HP-017) — 유지.
- ~~키 아트 웹 용량 724.3 KB > 목표 400 KB~~ → v1.1 반응형 AVIF로 LCP 후보는 목표 이내. 2560w AVIF 409.4 KB만 소폭 초과, LCP 실측은 HP-108 — 부분 해소.
- `tokens.ts` 생성기(HP-014, dev) 대기 — 신규 기재.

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
