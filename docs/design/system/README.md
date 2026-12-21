# Dokyeong Design System v1.3.0

> 소유: Design agent · 상태: v1.3.0 (2026-12-14, 첫 화면 폰트 로딩 결정) — 최초 v1.0.0 (2026-12-12, HP-012) · 근거 결정: D-011(두 세계), D-012(Quest 이미지), D-014(캐릭터 기본안, 가역)
> 한 문장: **하나의 토큰 원천, 두 개의 세계 — 업무툴은 계기처럼 정확하게(Instrument), 공개 홈은 별밤 아래 파티처럼 기억에 남게(Quest).**

## 1. 결론

| 항목 | 결정 |
|---|---|
| 단일 원천 | `packages/design-tokens/src/tokens.json` (W3C DTCG Format **2025.10**) — 다른 곳에 색·간격 값을 쓰지 않는다 |
| 테마 | `instrument.light` · `instrument.dark` · `quest.dark` — 세 세트 모두 **같은 의미 이름**을 가진다 |
| 대비 검증 | `node packages/design-tokens/src/contrast-check.mjs` — 178쌍 전부 통과(실패 시 exit 1). 결과: [ACCESSIBILITY.md](./ACCESSIBILITY.md) |
| 서체 | Pretendard Variable · JetBrains Mono · Barlow Condensed — 전부 OFL-1.1, 자체 호스팅(외부 폰트 CDN 0건) |
| 컴포넌트 | 15종 스펙(공통 13 + Quest 전용 2) — [COMPONENTS.md](./COMPONENTS.md) |

## 2. 원칙 (CONCEPT §3 승계, 시스템 운영 관점으로 재정리)

| # | 원칙 | 시스템 규칙 |
|---|---|---|
| 1 | Subtraction first | 새 토큰·컴포넌트는 "기존 조합으로 안 되는 이유"를 PR에 적어야 추가된다 |
| 2 | One signal | 상호작용 신호색은 테마당 1개(`action.primary`). 장식에 쓰지 않는다 |
| 3 | Type is the structure | 위계는 `typography.*` 스타일로만. 카드·그림자·배경 박스로 위계를 만들지 않는다 |
| 4 | Hairline, not box | 구획 = `line.hairline` + 간격. 그림자는 `shadow.overlay` 1단계뿐 |
| 5 | Measured | 4px 간격, 12열, tabular 숫자. 대비는 스크립트로 측정한 값만 문서에 쓴다 |
| 6 | Provenance visible | 사실 옆엔 출처(Provenance Tick). Quest의 스킬도 근거(사례)로만 해금 |
| 7 | Calm motion | Instrument 120/200ms 감속, Quest 루프는 일시정지 가능, `prefers-reduced-motion`이면 정지 |

## 3. 문서 지도

| 문서 | 내용 |
|---|---|
| [FOUNDATIONS.md](./FOUNDATIONS.md) | 색·타이포·간격·그리드·radius·elevation·motion 표 |
| [THEMES.md](./THEMES.md) | Instrument vs Quest, 적용 범위, 모드, 로그인 전환 규칙 |
| [ACCESSIBILITY.md](./ACCESSIBILITY.md) | WCAG 2.2 AA 체크리스트, 대비 실측표, 사용 금지 조합, 모션·포커스 |
| [COMPONENTS.md](./COMPONENTS.md) | 컴포넌트 15종: 해부·변형·상태·토큰·키보드/ARIA·Do/Don't |
| [QUEST.md](./QUEST.md) | 공개 홈 아트 디렉션 v2: 3D 해달·동물 파티, 별밤 오마주 키 아트, 모션 카탈로그 |
| [GOVERNANCE.md](./GOVERNANCE.md) | SemVer, 기여 흐름, PR 리뷰 체크리스트, 하드코딩 예외 목록 |
| [FONT-LOADING.md](./FONT-LOADING.md) | 첫 화면 폰트 4개·서브셋·preload 결정(HP-035 P1) |
| [GALLERY.md](./GALLERY.md) | 컴포넌트 갤러리 레이아웃 스펙(HP-017, HP-013(b)) |
| [CHANGELOG.md](./CHANGELOG.md) | 변경 이력(v1.0.0 → v1.3.0) |

## 4. 토큰 흐름

```
tokens.json (DTCG 2025.10, 단일 원천)
  ├─ contrast-check.mjs ─────────────→ 대비 단언(CI 게이트 후보)
  └─ build (dev 소유, packages/design-tokens) 
       ├─ tokens.css   → 웹(apps/*)·Tauri 웹뷰 공통 CSS 변수
       ├─ tokens.ts    → 타입 있는 상수(차트·Canvas 등 CSS 밖 소비처)
       └─ native 값    → Tauri 창 배경색 등(첫 페인트 깜박임 방지)
```

### 4.1 이름 → CSS 변수 규칙 (생성기 계약)

| 원천 경로 | CSS 변수 | 비고 |
|---|---|---|
| `theme.<t>.<m>.color.text.primary` | `--dk-color-text-primary` | 테마·모드 세그먼트는 제거, 선택자로 구분 |
| `theme.<t>.<m>.shadow.overlay` | `--dk-shadow-overlay` | |
| `primitive.space.16` | `--dk-space-16` | 이름 = px 값 |
| `primitive.radius.sm` / `primitive.control.height-md` | `--dk-radius-sm` / `--dk-control-height-md` | |
| `primitive.font.size.300` | `--dk-font-size-300` | 출력 단위는 rem 권장(16px = 1rem) |
| `primitive.font.letterSpacing.tight` | `--dk-font-letter-spacing-tight: -0.02em` | `$extensions["com.dokyeong.unit"]` = `em` |
| `primitive.duration.fast` / `primitive.easing.standard` | `--dk-duration-fast: 120ms` / `--dk-easing-standard: cubic-bezier(0.2, 0, 0, 1)` | |
| `typography.h1.*` | `--dk-type-h1-font-size` 등 5개 | 유틸리티 클래스 생성은 dev 재량 |
| `primitive.color.*` | **출력하지 않음** | 컴포넌트는 의미 토큰만 쓴다. `art.*`는 렌더 스크립트만 읽는다 |

### 4.2 테마 선택자 (생성기 계약)

| 선택자 | 값 세트 |
|---|---|
| `:root`, `[data-theme="instrument"][data-mode="light"]` | `instrument.light` |
| `@media (prefers-color-scheme: dark) { :root:not([data-mode]) }`, `[data-theme="instrument"][data-mode="dark"]` | `instrument.dark` |
| `[data-theme="quest"]` (모드 무시) | `quest.dark` |

### 4.3 플랫폼별 소비

| 플랫폼 | 방식 |
|---|---|
| 웹(Portfolio·Platform) | `tokens.css` 1회 로드, `<html data-theme data-mode>` 전환. 서버 렌더 시 테마 속성을 HTML에 포함(깜박임 방지) |
| 데스크톱(Tauri, L1) | 같은 `tokens.css`를 웹뷰에서 사용. 창 생성 시 배경색 = `bg.canvas`(현재 모드)로 설정해 흰 화면 깜박임 방지 |
| 3D·키 아트 렌더 | `primitive.color.art.*`를 직접 읽어 조명·재질 색을 맞춘다(QUEST.md) |

## 5. 서체 (자체 호스팅)

| 서체 | 패키지(CONCEPT §5.2 확인 버전) | 범위 |
|---|---|---|
| Pretendard Variable | `pretendard` 1.3.9 (OFL-1.1) | 전 화면. 한글 동적 서브셋 사용 |
| JetBrains Mono Variable | `@fontsource-variable/jetbrains-mono` 5.3.1 (OFL-1.1) | Tick·데이터·코드 |
| Barlow Condensed | `@fontsource/barlow-condensed` 5.3.1 (OFL-1.1) | Quest 라틴 제목·라벨만. 600·700, latin 서브셋만 |

- `font-display: swap`. 첫 화면 로딩(서브셋 4개, preload 2개, 메트릭 보정 대체 폰트)은 [FONT-LOADING.md](./FONT-LOADING.md)를 따른다(v1.3.0). 위 패키지는 서브셋의 원본이다.
- 컨셉 보드(`docs/design/concept-board/*.dc.html`)의 Google Fonts 링크는 시안 도구 전용이다. 제품 코드에서는 금지(SEC-05).

## 6. 이번 버전에서 하지 않은 것

| 항목 | 사유 |
|---|---|
| React 구현(`packages/ui/`) | dev 소유, HP-103 이후. 이 문서는 스펙 |
| Claude Design System 시각 아티팩트 | 이번 서브에이전트 환경에서 퍼블리시 권한·도구 미사용 — Orchestrator 판단 대기 |
| CSS 변수 생성 확인 | B2 생성기 완료 대기(AC1 "대기") |

## 시각 레퍼런스 (Design System 아티팩트)

토큰·글자·간격·에셋을 눈으로 보는 레퍼런스: https://claude.ai/artifact/D4Wfbg5VhV12NzYwexSznK (비공개, Owner 소유). 저장소 `tokens.json`(DTCG)에서 `tools/to-ds-artifact.py`로 변환해 발행한 사본이며, 값의 원천은 항상 저장소다. 토큰을 바꾸면 스크립트를 다시 실행해 레퍼런스를 갱신한다.
