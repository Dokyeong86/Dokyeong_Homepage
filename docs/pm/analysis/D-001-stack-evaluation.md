# D-001 기술 스택 평가 (Owner 기준: 강력함 · 보안 · 범용성 · 미래성)

> 2026-12-12 PM agent. 측정값은 npm registry 기준(같은 날). CVE 사례는 PM 지식 기반이며 GitHub Advisory DB 직접 조회는 이 세션에서 차단되어 **원문 확인 필요**.

## 1. 결론 (PM 권고 v2)
"프레임워크 하나를 고르는 문제"가 아니라 **계층별로 기준을 나눠 적용**한다.

| 계층 | 권고 | 기준 충족 근거 |
|---|---|---|
| 언어 | TypeScript (strict) | Workers 1급 언어. 메모리 안전(관리형 런타임). 프론트·백·에이전트 공통 언어 |
| 런타임 표준 | Web Standards API (fetch, Request/Response, WebCrypto, Streams) | WinterTC(Ecma TC55) 표준화 대상 → Workers/Node/Deno/Bun 간 이식성(미래성·범용성) |
| 코어·API | `packages/core`(프레임워크 비의존) + **Hono** | 런타임 의존성 1개, Web Standards 기반 → 호스팅 이탈 시에도 재사용 |
| UI | React + **React Router (framework mode)**, **RSC/Server Actions 미사용으로 시작** | React 생태계(범용성) + Cloudflare Vite plugin(workerd) 적합성 + 공격 표면 최소화(보안) |
| 공급망 | pnpm (의존성 install script 기본 차단, 신규 버전 최소 경과 기간 설정 검토) | npm 웜형 공급망 공격(2025) 대응 |
| 보조 언어 | Python — AI 평가·배치 등 격리된 작업에 한해 별도 ADR로 허용 검토 | AI 생태계 활용, 코어 오염 방지 |

## 2. 후보 비교 (측정값)

| 후보 | 전이 의존성 수¹ | 최근 12개월 정식 릴리스 | 최초 등록 |
|---|---|---|---|
| A. React Router + Hono | 런타임 9 / 빌드 툴체인 포함 171 | react-router 36, hono 75 | 2014 / 2021 |
| B. Next.js + OpenNext(Cloudflare) | 438 (next 단독 66, 어댑터가 ~370 추가) | next 64, adapter 54 | 2011 / 2024 |
| C. Astro (+React, Cloudflare) | 340 | 113 | 2021 |
| D. SvelteKit (Cloudflare) | 211 | 59 | 2020 |
| E. TanStack Start | 110 | 312 | 2023 |

¹ `npm install --package-lock-only` 결과 패키지 수. 공급망 공격 노출면의 대리 지표.

## 3. 기준별 정성 평가

| 기준 | A. RR + Hono | B. Next.js | C. Astro | D. SvelteKit | E. TanStack Start |
|---|---|---|---|---|---|
| 강력함 (앱 기능, Cloudflare DO/바인딩 결합) | 상 | 상 (기능) / 중 (Cloudflare 결합은 어댑터 경유) | 중 (앱형 UI 약함) | 상 | 상 |
| 보안 (공격 표면, 공급망, 기본값) | **상** | 중하 | 중 | 중상 | 중 (변경 빈도 높음) |
| 범용성 (생태계, 인력, AI 코드 생성 품질, 이식성) | 상 | **최상** (생태계) / 중 (Vercel 외 이식성) | 중상 | 중 | 중 |
| 미래성 (거버넌스, 성숙도, 방향성) | 중상 | 상 | 상 (확인 필요²) | 중상 | 상 (모멘텀) / 성숙도 낮음 |

² Cloudflare의 Astro 인수 발표(2026-01)로 알고 있으나 원문 확인 필요.

### 보안 관련 사례 (원문 확인 필요)
- Next.js: 2025-03 middleware 인증 우회(CVE-2025-29927), 2025-12 React Server Components 역직렬화 RCE(CVE-2025-55182, React 19 RSC 패키지 및 App Router 영향).
- 시사점: 특정 프레임워크의 결함이라기보다 **RSC/Server Actions처럼 서버 측 역직렬화 엔드포인트를 기본 노출하는 구조**가 공격 표면을 키운다. 모든 후보에 CVE 이력이 있으므로 "CVE 없음"은 기준이 될 수 없고, **표면 최소화 + 빠른 패치 체계**가 기준이다.

## 4. 종속성(Lock-in)에 대한 정직한 평가
- 실제 Cloudflare 종속은 UI 프레임워크가 아니라 **Durable Objects·D1·Queues 등 데이터/실행 바인딩**에서 발생한다.
- 대응: `packages/core`는 저장소 인터페이스(port)만 알고, Cloudflare 구현(adapter)은 별도 패키지로 분리.

## 5. Owner 결정 필요
1. 계층 분리 원칙(코어 프레임워크 비의존 + Hono) 동의 여부
2. UI: A(보안·Cloudflare 적합성) vs B(생태계 범용성) — 실질적 트레이드오프
3. RSC/Server Actions 미사용으로 시작 원칙 동의 여부
4. Python 보조 언어 허용 범위
