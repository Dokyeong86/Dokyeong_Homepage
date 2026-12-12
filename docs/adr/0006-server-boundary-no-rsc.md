# ADR-0006 서버 경계: 명시적 HTTP 경계 채택, RSC/Server Actions 미사용으로 시작

- 상태: **Proposed** — Owner 결정 대기(D-001 하위 항목 3)
- 일자: 2026-12-12
- 결정자: Owner (PM 초안)
- 관련: ADR-0002(스택), ADR-0003(데이터), `docs/pm/analysis/D-001-stack-evaluation.md`

> **재검토 중 (2026-12-12)**: Owner 기준 변경(엔터프라이즈 표준 구성)에 따라 v3 제안이 나왔다. [`docs/pm/analysis/D-001-v3-enterprise.md`](../pm/analysis/D-001-v3-enterprise.md) 결정 후 이 ADR을 갱신 또는 대체한다.

## 1. 결론
UI→서버 데이터 경계는 **React Router `loader`/`action`(표준 Web Request)** 과 **Hono API**로 구성하고, 둘 다 `packages/core`를 거친다.
**React Server Components(RSC)와 Server Actions는 도입하지 않고 시작**하며, §6의 재검토 조건이 충족되면 별도 ADR로 부분 도입을 검토한다.

비교 대상 정의
- **방식 R (RSC)**: React Server Components + Server Actions(`"use server"`). 대표 구현 Next.js App Router. React Router도 RSC 모드 진입점을 제공함(`@react-router/dev`의 rsc entries, 2026-12-12 npm 8.5.4 기준 — 정식/실험 여부 확인 필요).
- **방식 E (ADR 권고, Explicit boundary)**: React Router framework mode의 `loader`/`action` + Hono API + `packages/core`.

## 2. 방식 R (RSC + Server Actions)

### 강점
| # | 강점 | 설명 |
|---|---|---|
| R+1 | 클라이언트 JS 감소 | 서버 컴포넌트 코드는 번들에 포함되지 않음. 무거운 서버 전용 의존성(마크다운 파서, 코드 하이라이터 등)을 브라우저로 보내지 않음 |
| R+2 | 데이터 접근 코로케이션 | async 컴포넌트에서 직접 DB 조회. 별도 API 계층 없이 화면 단위로 데이터를 가져옴 |
| R+3 | 스트리밍 렌더링 | Suspense 기반 점진적 렌더링으로 체감 속도 개선 |
| R+4 | 종단 간 타입 RPC | Server Action을 함수처럼 호출, 인자·반환 타입이 자동 연결. API 스키마 작성 부담 감소 |
| R+5 | Progressive enhancement 폼 | JS 로드 전에도 폼 제출 동작 |
| R+6 | React 공식 방향성·생태계 | React 팀의 주력 방향, Next.js 기본값. 예제·템플릿·인력 풀이 가장 큼 |

### 약점
| # | 약점 | 설명 | 본 제품 영향 |
|---|---|---|---|
| R−1 | 서버 측 역직렬화 공격 표면 | 클라이언트→서버 입력을 RSC Flight 프로토콜로 해석. 2025-12 이 지점에서 인증 없이 원격 코드 실행 가능한 취약점 발생(CVE-2025-55182, CVSS 10.0), 이후 DoS·소스 노출 계열 후속 권고도 있었던 것으로 파악(원문 확인 필요) | **높음** — OAuth 토큰·개인 데이터 보관 서비스 |
| R−2 | 암묵적 공개 엔드포인트 | 모든 Server Action은 외부에서 호출 가능한 HTTP 엔드포인트. 함수마다 인증·인가를 직접 넣어야 하며 누락 시 무인증 호출 가능 | **높음** — 테넌트 격리(SEC-20) 누락 위험 |
| R−3 | 서버→클라이언트 데이터 유출 | 서버 컴포넌트가 클라이언트 컴포넌트에 넘기는 props·클로저에 민감 필드가 섞일 위험. 방지 장치(`server-only`, taint API)는 보조 수단 | 높음 |
| R−4 | 경로 단위 통제 어려움 | 엔드포인트가 함수 ID 기반이라 WAF 규칙·rate limit·감사 로그를 경로 단위로 걸기 어려움 | 중간 |
| R−5 | 복잡한 멘탈 모델 | server/client 경계(`"use client"`), 직렬화 제약, 캐시 의미론(Next.js 주요 버전마다 캐시 기본값·API 변경). 리뷰 시 경계 실수를 찾기 어려움 | 중간 — 에이전트 작성 코드 리뷰 부담 |
| R−6 | 프레임워크·번들러 결합 | RSC는 번들러·프레임워크 통합이 필수이고 성숙도는 Next.js 중심. Cloudflare에서는 어댑터 경유(공급망 438 패키지, 분석 문서 §2) | 중간 |
| R−7 | 브라우저 UI 전용 RPC | Server Action은 웹 UI에서만 쓰는 호출 경로. 에이전트·MCP·외부 클라이언트용 API는 별도로 또 만들어야 함 | **높음** — 아래 §4 참조 |
| R−8 | 테스트 | async 서버 컴포넌트 단위 테스트 도구 지원이 제한적 | 낮음~중간 |

## 3. 방식 E (ADR 권고: loader/action + Hono + core)

### 강점
| # | 강점 | 설명 |
|---|---|---|
| E+1 | 명시적 HTTP 경계 | 모든 서버 진입점이 경로로 보임. 인증·인가·rate limit·감사 로그·WAF를 middleware로 일괄 적용 |
| E+2 | 표준 입력 + 스키마 검증 | 입력은 표준 `Request`(FormData/JSON) → Zod 검증. 클라이언트→서버 방향에 프레임워크 고유 역직렬화가 없음 |
| E+3 | 단일 API로 다중 클라이언트 | 같은 `packages/core`·Hono API를 웹 UI, 비서 에이전트, MCP 서버, 동기화 잡, (향후) 모바일이 공유 |
| E+4 | 이식성 | Web Standards 기반 → Workers·Node·Deno·Bun 간 이전 가능. 프레임워크 교체 시 core·API 재사용 |
| E+5 | 테스트 용이성 | `loader`/`action`은 Request를 받는 함수, Hono는 `app.request()`로 HTTP 없이 테스트. workerd 환경(Vitest pool)에서 실행 |
| E+6 | Cloudflare 적합성 | Cloudflare Vite plugin으로 개발 환경도 workerd에서 실행, Durable Objects 바인딩을 직접 사용 |
| E+7 | 타입 안전성 확보 수단 존재 | React Router 라우트 타입 생성(typegen), Hono RPC 클라이언트(`hono/client`) + `hono/validator`로 종단 간 타입 연결 |
| E+8 | Progressive enhancement | React Router `<Form>`도 JS 없이 동작 |

### 약점
| # | 약점 | 설명 | 완화책 |
|---|---|---|---|
| E−1 | 클라이언트 JS가 R보다 많음 | 라우트 컴포넌트 전체가 하이드레이션 대상 | 포트폴리오는 prerender(정적) + 무거운 서버 전용 처리는 빌드 타임/서버 응답으로 처리. 정량 차이는 Phase 1에서 측정 |
| E−2 | 코드량 증가 | loader/action + API 라우트 + 스키마 작성 | typegen·Hono RPC로 반복 감소, core 서비스 재사용 |
| E−3 | 데이터 조회가 라우트 단위 | 컴포넌트 단위 코로케이션 불가 | 라우트 단위 병렬 로딩으로 워터폴은 오히려 통제 용이 |
| E−4 | 진입점 2종(RR 라우트 + Hono) | 규칙이 없으면 로직이 분산 | 규칙: 진입점은 얇게, 모든 로직은 `packages/core`. 린트/리뷰로 강제 |
| E−5 | 생태계·예제 규모 | Next.js 대비 템플릿·자료 적음 | 사용 범위가 표준 API 중심이라 영향 제한적 |
| E−6 | 향후 RSC 전환 비용 | RSC 장점이 필요해질 때 이전 작업 필요 | React Router에 RSC 진입점이 존재 → 라우트 단위 점진 도입 경로 검토 가능(확인 필요) |

## 4. 추천 이유

| Owner 기준 | 판단 | 근거 |
|---|---|---|
| **보안** (최우선 가중) | E 우위 | 본 제품은 3rd-party OAuth 토큰과 개인 Ontology를 보관한다. R−1·R−2·R−3은 모두 "개발자가 한 번 놓치면 노출"되는 구조적 위험이고, E는 같은 통제를 middleware와 core에서 **구조로 강제**한다(E+1, E+2) |
| **범용성** | E 우위 | Ontology는 웹 화면만이 아니라 비서 에이전트·MCP·동기화 잡·향후 모바일이 함께 쓰는 자산이다. 어차피 명시적 API가 필요하므로(R−7), R을 쓰면 서버 경계를 두 벌 운영하게 된다. E는 한 벌(E+3) |
| **미래성** | E 우위 + R 도입 여지 유지 | Web Standards(WinterTC) 기반으로 런타임·프레임워크 교체에 강하다(E+4). RSC는 React의 공식 방향이므로 문을 닫지 않고 재검토 조건을 둔다(§6) |
| **강력함** | 대체로 동등, 일부 R 우위 | R의 핵심 이득(R+1 번들 감소)은 콘텐츠 페이지에서 크지만, 해당 페이지는 정적 prerender로 대부분 상쇄된다. 플랫폼 화면(대시보드·실시간)은 어느 방식이든 클라이언트 컴포넌트 비중이 높다 |
| 운영(에이전트 개발) | E 우위 | 경계가 명시적이고 테스트 가능할수록 에이전트가 작성한 코드를 Owner·PM이 리뷰하기 쉽다(E+1, E+5 vs R−5) |

정리: R의 강점은 주로 **성능·개발 편의**이고, E의 강점은 **보안 통제·다중 클라이언트·이식성**이다. 본 제품의 핵심 위험과 자산이 후자에 있으므로 E를 권고한다.

## 5. 결정의 결과
- 모든 쓰기 작업은 `action` 또는 Hono API를 거치며, 둘 다 core 서비스 호출만 담당한다.
- 인증·인가·rate limit·감사 로그는 middleware + core에서 이중 적용한다.
- 공개 포트폴리오 페이지는 prerender를 기본으로 한다.

## 6. 재검토 조건 (하나 이상 충족 시 RSC 부분 도입 ADR 작성)
1. 포트폴리오/콘텐츠 페이지의 클라이언트 JS가 성능 목표(Lighthouse ≥ 90)를 prerender로도 맞추지 못함
2. React Router RSC 모드가 정식(stable)이고 Cloudflare에서 검증된 운영 사례 확보
3. RSC 관련 보안 권고가 일정 기간(예: 12개월) 동안 Critical/High 없이 안정
4. Server Action에도 경로 단위 middleware(인증·rate limit)를 강제할 수 있는 수단 확보

## 7. 확인 필요 사항
- CVE-2025-55182 및 후속 RSC 권고의 정확한 영향 범위·패치 버전(GitHub Advisory 원문)
- React Router RSC 모드의 현재 안정성 등급과 Cloudflare 지원 여부
