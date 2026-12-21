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

## 6. 보충: "Server Actions 미사용"의 의미 (2026-12-12 Owner 질의)

**결론: DB·Ontology 쓰기/읽기는 모두 서버에서 수행한다. 배제하는 것은 React의 `"use server"` RPC 메커니즘 하나이며, 서버 로직 자체가 아니다.**

| 구분 | React Server Actions (`"use server"`) | 채택안: React Router `loader`/`action` + Hono API |
|---|---|---|
| 엔드포인트 | 함수마다 프레임워크가 암묵적으로 생성(ID 기반) | 라우트·API 경로로 명시적 정의 |
| 클라이언트→서버 입력 | RSC Flight 프로토콜 역직렬화 | 표준 Web `Request`(FormData/JSON) → Zod 검증 |
| 인증·인가 | 각 함수에 개별 구현 필요(누락 시 공개 호출 가능) | 라우트/API middleware에서 일괄 적용 + 서비스 계층 재검증 |
| 감사·Rate limit | 함수 단위 적용 어려움 | 경로 단위 적용 용이 |

### 데이터 흐름
```
Browser ──Request──▶ React Router loader/action ─┐
External/Agent ─────▶ Hono API (/api/*) ─────────┼─▶ packages/core (서비스·권한·검증)
Queue/Cron ─────────▶ Sync worker ───────────────┘          │
                                                            ├─▶ D1 (계정·연결 메타·감사 로그)
                                                            └─▶ User DO (RPC) ─▶ Ontology(SQLite)
```
- 모든 진입점이 같은 `packages/core`를 거치므로 권한·검증 로직이 한 곳에 있다.
- Ontology는 사용자별 Durable Object에 저장하고 Worker→DO 호출은 서버 내부 RPC로 한정(브라우저 직접 접근 불가).
- 향후 RSC 도입 검토 시 별도 ADR(조건: 프레임워크 보안 패치 체계, 인증 middleware 적용 가능성 검증).

## 7. 보충: API 계층에 Hono를 쓰는 이유 (2026-12-12 Owner 질의)

**결론: Workers 네이티브 + Web Standards + 보안 middleware 내장 + 공급망 최소(의존성 0)를 동시에 만족하는 후보가 Hono뿐이다. 단, v5가 2026-12-08 출시되어 메이저 버전 선택은 스캐폴딩 시점에 재확인한다.**

| 후보 | 설치 패키지 수¹ | 12개월 릴리스 | Workers 적합성 | 외부 클라이언트(에이전트·MCP) 적합성 | 평가 |
|---|---|---|---|---|---|
| **Hono** | **1** (OpenAPI 포함 7) | 75 | 네이티브(Web Standards) | REST + OpenAPI(@hono/zod-openapi) + 타입 RPC(hono/client) | **권고** |
| itty-router | 1 | 2 | 네이티브 | 라우팅만 제공, 보안 middleware 직접 구현 | 기능 부족 |
| oRPC | 17 | 51 | 가능 | RPC + OpenAPI 지원 | 차순위 후보 |
| tRPC | 22 | 88 | 가능 | TS 클라이언트 전용 RPC, 표준 REST/OpenAPI 아님 | 외부 클라이언트 부적합 |
| Elysia | 17 | 14 | Bun 최적화, Workers는 부차 | 가능 | 런타임 불일치 |
| Express 5 | 65 | 3 | Node `http` 기반 → 호환 계층 필요(확인 필요) | 가능 | 런타임 불일치 |
| Fastify | 48 | 27 | Node 기반 | 가능 | 런타임 불일치 |
| NestJS | 22+ | 58 | Node 기반, 무거움 | 가능 | 과설계 |
| React Router resource route만 사용 | 0 | — | 네이티브 | 가능하나 API가 UI 프레임워크에 결합 | 이식성 저하 |

¹ `npm install --package-lock-only` 기준(2026-12-12).

### Hono 선택 근거
1. **보안 middleware 내장**: `secure-headers`, `csrf`, `cors`, `body-limit`, `ip-restriction`, `jwt`/`jwk`, `bearer-auth`, `request-id`, `timeout`, `validator` — BASELINE SEC-05/06/07/10을 외부 패키지 없이 구현 가능.
2. **공급망 최소**: 런타임 의존성 0(설치 패키지 1).
3. **Web Standards**: 같은 코드가 Workers·Node·Deno·Bun에서 동작 → 미래성·이식성.
4. **다중 클라이언트**: REST + OpenAPI 문서 자동화로 비서 에이전트·MCP·외부 앱이 같은 API 사용, 웹 UI는 `hono/client`로 타입 공유.
5. **테스트**: `hono/testing`, `app.request()`로 네트워크 없이 테스트.

### 리스크와 대응
| 리스크 | 대응 |
|---|---|
| v5.0.0 출시 직후(2026-12-08), 공식 middleware 패키지 호환 미확인 | 스캐폴딩 시 v5 + @hono/* 호환 확인, 미흡하면 4.13.x로 시작 후 업그레이드 |
| npm publish 권한자 1명(bus factor) | lockfile 고정, 의존 API를 Web Standards 범위로 한정 → 교체 비용 낮게 유지 |
| 구조 규칙(DI 등) 미제공 | 진입점은 얇게, 로직은 `packages/core` 규칙으로 보완 |
