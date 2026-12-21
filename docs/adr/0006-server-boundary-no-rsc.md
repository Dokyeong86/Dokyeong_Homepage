# ADR-0006 서버 경계: 명시적 HTTP 경계, Server Actions로 도메인 변경 금지, Next.js는 UI + BFF 한정

- 상태: **Accepted** — §1 결정 1~3(Owner 결정 D-001a: v3 §2 "변경 작업은 API로 일원화, Server Actions로 도메인 변경 금지", "Next.js는 UI + BFF로 한정") / **Proposed** — §3 강제 방식 세부, §5 Phase 2 BFF 실행 방식
- 일자: 2026-12-12 (개정 2 — React Router + Hono 기준 최초판 대체)
- 결정자: Owner (Architect 초안, PM 리뷰)
- 관련 Duet: D-001a, D-001f
- 관련: ADR-[0002](0002-application-stack.md), [0004](0004-auth-and-token-security.md), [0007](0007-runtime-platform.md), [0008](0008-service-contracts.md), [D-001 v2 분석](../pm/analysis/D-001-stack-evaluation.md), [D-001 v3](../pm/analysis/D-001-v3-enterprise.md)

## 1. 결론

1. **도메인 변경(쓰기)은 Rust 백엔드 서비스의 명시적 API로만** 수행한다. 경로: 브라우저 → (Next.js BFF Route Handler 또는 직접) → Gateway Worker → Rust 서비스(ConnectRPC, ADR-0008).
2. **React Server Actions(Server Functions, `"use server"`)로 도메인 변경을 하지 않는다.**
3. **Next.js는 UI + BFF로 한정**한다: 도메인 로직, DB 자격 증명, 3rd-party 토큰, KMS 접근을 갖지 않는다. BFF는 화면용 조회 집계·응답 형태 변환만 하며, 모든 호출은 Gateway를 거친다.
4. Phase 1(공개 포트폴리오)은 **정적 export**로 서버 런타임이 없다(ADR-0007 §3) → 이 단계에는 서버 측 RSC·Server Function 공격 표면 자체가 없다.

## 2. 근거 요약

| 관점 | 명시적 HTTP 경계(채택) | Server Actions 기반 변경(배제) |
|---|---|---|
| 보안 통제 | 모든 진입점이 경로로 보임 → 인증·인가·rate limit·감사·WAF를 Gateway에서 일괄 적용 | 각 Server Action이 암묵적 공개 엔드포인트. 함수마다 인가를 넣어야 하고 누락 시 무인증 호출. 함수 ID 기반이라 경로 단위 WAF·rate limit 곤란 |
| 입력 처리 | 표준 HTTP + Protobuf/JSON 스키마 검증 | RSC Flight 프로토콜 역직렬화. 2025-12 이 지점에서 무인증 원격 코드 실행 취약점(CVE-2025-55182, CVSS 10.0) 발생, 후속 DoS·소스 노출 권고도 있었던 것으로 파악(원문 확인 필요) |
| 다중 클라이언트 | 같은 API를 웹·비서 에이전트·MCP·동기화 잡·데스크톱(ADR-0009)이 공유 | 웹 UI 전용 RPC → 다른 클라이언트용 API를 별도로 또 운영 |
| 언어 경계 | 도메인 로직이 Rust 서비스에만 존재(ADR-0002) | TS 계층에 도메인 로직이 생겨 Rust와 이중화 |
| 리뷰 용이성 | 에이전트 작성 코드의 경계 실수를 찾기 쉬움 | server/client 경계·직렬화·캐시 의미론이 복잡 |

## 3. 강제 방식 (Proposed)

| # | 규칙 | 검사 수단 |
|---|---|---|
| E1 | 저장소 전체에서 `"use server"` 지시어 0건(도메인/비도메인 구분은 리뷰 의존적이므로 **전면 금지로 단순화**). 예외는 이 ADR 개정으로만 | CI `grep` 게이트 + ESLint 규칙(가용 시) |
| E2 | `apps/web`의 의존성에 DB 드라이버·ORM·KMS SDK·OAuth 토큰 라이브러리 금지(`pg`, `postgres`, `@prisma/*`, `drizzle-orm`, `@aws-sdk/client-kms` 등). **금지 목록의 원천 = `scripts/ci/check-web-deps.ts`의 `FORBIDDEN`**(직접·dev·간접 의존성 모두 차단, 범용 JOSE 라이브러리 `jose`는 제외). 목록 변경은 Architect 리뷰 MR(2026-12-14 개정, REVIEW-HP-034) | CI 의존성 검사 스크립트(`check-web-deps.ts`, `ts` job) |
| E3 | `apps/web` 런타임 환경 변수에 DB URL·KMS 키·3rd-party client secret 금지. 허용: Gateway 주소, 공개 설정 | 배포 설정 리뷰(SEC-01) |
| E4 | 서버 측 데이터 조회는 `packages/contracts`(생성된 Connect 클라이언트, Phase 2)를 통해 Gateway로만 | 코드 리뷰 + import 경계 린트 |
| E5 | Route Handler(`app/**/route.ts`)는 입력 스키마 검증 후 Gateway 호출만. 비즈니스 규칙 금지 | 코드 리뷰 |

## 4. RSC(렌더링) 사용 범위
- Server Components의 **렌더링 용도**(정적 생성, 서버 조회 결과 표시)는 허용한다. 단, RSC를 지원하는 서버 런타임이 켜지면 Server Function을 정의하지 않아도 Flight 역직렬화 표면이 존재할 수 있다(CVE-2025-55182 권고의 영향 범위 서술 — 원문 확인 필요).
- 따라서 Phase 2에서 Next.js 서버 런타임을 켤 경우: React/Next.js Critical 보안 권고 **48시간 내 패치** SLA, WAF 관리형 규칙, BFF 엔드포인트 최소화(SEC-05·SEC-02 운영).

## 5. Phase 2 BFF 실행 방식 (Proposed — Phase 2 착수 전 PoC로 결정)

| 안 | 내용 | 보안 | 운영 |
|---|---|---|---|
| B1 | Next.js 서버 런타임(OpenNext 어댑터로 Workers 실행)이 BFF | RSC 서버 표면 존재(§4), 어댑터 공급망 큼(v2 분석 §2: 438 패키지) | 중 |
| B2 | Next.js는 정적 export 유지, **Gateway Worker가 BFF 역할**(조회 집계), 로그인 후 화면은 클라이언트 렌더링 + Connect-Web 호출 | RSC 서버 표면 없음, 진입점 1개 | 낮음 |

Architect 경향: 보안 우선순위에 따라 **B2 우선 검토**. 단 v3에서 정한 "Next.js = UI + BFF" 역할 정의를 바꾸는 것이므로, B2 채택 시 Owner 확인을 받는다(Duet 등록 대상).

## 6. 재검토 조건 (하나 이상 충족 시 이 ADR 개정 검토)
1. RSC/Server Function 관련 보안 권고가 12개월 이상 Critical/High 없이 안정
2. Server Function에도 경로 단위 미들웨어(인증·rate limit·감사)를 강제할 수 있는 표준 수단 확보
3. 웹 전용 변경 작업 중 백엔드 API로 처리하기 어려운 사례가 반복 확인

## 7. 이력
- 개정 1(2026-12-12, PM): React Router `loader`/`action` + Hono + `packages/core` vs RSC 비교 — 스택 결정(ADR-0002 개정 2)으로 **Superseded**. "명시적 HTTP 경계" 원칙과 RSC 위험 분석(R−1~R−8)은 이 개정에 승계. 원문은 git 이력 참조.

## 8. 확인 필요 사항
- CVE-2025-55182 및 후속 RSC 권고의 정확한 영향 범위·패치 버전(React·Next.js 공식 권고 원문)
- Next.js 16.x에서 `"use server"` 사용을 금지하는 공식 ESLint 규칙 존재 여부(없으면 CI `grep`만 사용)

## 이력
| 일자 | 내용 |
|---|---|
| 2026-12-14 | REVIEW-HP-034 반영(Architect): E2 금지 목록 원천 = `check-web-deps.ts`, 차단 범위·`jose` 제외 명시. 상태 변경 없음 |
