# ADR-0002 애플리케이션 스택: Rust(백엔드) + TypeScript(웹·엣지), Next.js, 마이크로서비스

- 상태: **Accepted** (Owner 결정 D-001a~f, 2026-12-12) — 단, §3 표에서 `Proposed`로 표시한 개별 라이브러리 선택은 Owner 확인 전까지 Proposed
- 일자: 2026-12-12 (개정 2 — 최초 2026-12-12 PM 초안 대체)
- 결정자: Owner (Architect 초안, PM 리뷰)
- 관련 Duet: D-001a(v3 방향), D-001b(마이크로서비스), D-001c(Cloudflare 우선), D-001d(L1 하이브리드), D-001e(균형 원칙), D-001f(언어 구성)
- 관련 문서: [AP-002](../architecture/proposals/AP-002-rust-cloudflare-first-balance.md), [AP-001](../architecture/proposals/AP-001-backend-microservices-local-compute.md), [D-001 v3](../pm/analysis/D-001-v3-enterprise.md), ADR-[0003](0003-data-storage.md)·[0004](0004-auth-and-token-security.md)·[0006](0006-server-boundary-no-rsc.md)·[0007](0007-runtime-platform.md)·[0008](0008-service-contracts.md)·[0009](0009-local-compute-l1-hybrid.md)·[0011](0011-monorepo-and-toolchain.md)

## 1. 결론

언어는 **Rust + TypeScript 2개로 고정**한다. 백엔드는 **서비스 경계·계약을 처음부터 분리한 마이크로서비스**이며, 배포 단위는 Phase별로 필요한 만큼만 나눈다(AP-002 §3).

| 영역 | 언어 | 구성요소 | 근거 |
|---|---|---|---|
| 백엔드 서비스 전부(identity, connector, sync-worker, ontology, search, assistant, audit) | **Rust** | 서비스 바이너리(`services/*`) + 플랫폼 비의존 도메인 crate(`crates/*`) | D-001b, D-001f |
| Ontology 코어 | **Rust** | 서버·데스크톱·(선택) WASM 공용 crate | D-001d, D-001f |
| 3rd-party 토큰 금고(token-vault) | **Rust** | 단독 배포 서비스 | D-001f, ADR-0004 |
| 데스크톱 컴패니언 코어 | **Rust** | Tauri 코어(Phase 4 이후 PoC) | D-001d |
| 웹 UI + BFF | **TypeScript** | **Next.js** (UI·BFF 한정, 도메인 로직·DB 자격증명 없음) | D-001a(v3 §2) |
| Cloudflare 연결 계층 | **TypeScript** | Gateway Worker(인증 확인·라우팅·rate limit, 도메인 로직 없음) | D-001c, D-001f |
| 데스크톱 UI | **TypeScript** | Tauri webview UI | D-001d, D-001f |

필수 아키텍처 규칙(모두 Accepted, AP-002 §3.1 "지금 고정하는 것"):
1. 서비스별 데이터 소유, 타 서비스 DB 직접 접근 금지 → ADR-0003
2. 서비스 간·클라이언트 계약은 Protobuf 단일 원천 → ADR-0008
3. 인증 표준 OIDC, 토큰 봉투 암호화(KMS KEK) → ADR-0004
4. 도메인 변경은 명시적 HTTP 경계(백엔드 API)로만, Server Actions로 도메인 변경 금지 → ADR-0006
5. 포트 & 어댑터: 도메인 crate는 플랫폼·프레임워크 비의존, 플랫폼 코드는 어댑터 crate로 격리 → ADR-0007, ADR-0011
6. 관측성 OpenTelemetry + 상관관계 ID(W3C `traceparent`) 필수

## 2. 배경

Owner가 2026-12-12 Duet에서 순차 결정했다: v3 엔터프라이즈 방향(D-001a) → 마이크로서비스(D-001b) → Cloudflare 우선·AWS 이전 대비(D-001c) → 사용자 PC 연산 L1 하이브리드(D-001d) → 장기 지향 + 단계적 균형(D-001e) → Rust(백엔드) + TypeScript(UI·Cloudflare 연결 계층), AP-002 균형 원칙 전체 동의(D-001f).
L1 하이브리드로 데스크톱·서버 공용 Rust 코어가 필수가 되었고, 백엔드를 다른 언어로 나누면 도메인 로직이 두 언어로 중복되므로 Rust 단일 백엔드가 선택되었다(AP-002 §1.2).

## 3. 계층별 선택

버전은 2026-12-12 조회(crates.io API, registry.npmjs.org). 실제 고정 버전은 lockfile이 단일 원천이며, 도구 버전 고정 방식은 ADR-0011.

| 계층 | 선택 | 상태 | 비고 |
|---|---|---|---|
| 웹 프레임워크 | Next.js (App Router) 16.x (조회 16.5.1) | Accepted (D-001a: v3 §2 프론트엔드) | Phase 1은 정적 export → ADR-0007 §3 |
| UI 런타임 | React 19.x (조회 19.3.1) | Accepted (Next.js 종속) | |
| TS 컴파일러 | TypeScript 6.0.x (조회 6.0.3) | Proposed | TS 7.0.2는 `typescript-eslint` 8.75.0 peer 범위(`>=4.8.4 <6.1.0`) 밖 → 보류 |
| 백엔드 비동기 런타임 | tokio 1.x (조회 1.54.2) | Proposed | 1.x 안정, 어댑터·서비스 바이너리에서만 사용 |
| HTTP 서버 | axum 0.8.x (조회 0.8.9) | Proposed | 0.x → 어댑터 계층에서만 사용(AP-002 §1.3) |
| RPC | ConnectRPC 프로토콜, Rust 구현 crate는 ADR-0008 | 프로토콜 Accepted / crate Proposed | |
| DB 접근 | sqlx 0.9.x (조회 0.9.1, PostgreSQL) | Proposed | 컴파일 타임 쿼리 검증, 어댑터에서만 사용 |
| TLS·암호 | rustls 0.23.x + aws-lc-rs 1.x | Proposed | aws-lc-rs는 FIPS 빌드 제공(AP-001 §1.1) |
| 관측성 | `tracing` + OpenTelemetry(Rust 0.33.x, JS SDK) | 표준 Accepted / crate Proposed | |
| 입력 검증(TS) | Zod 4.x (조회 4.6.7) — BFF·Gateway 경계 | Proposed | Phase 2 도입 |
| 테스트 | Rust: `cargo test`, PostgreSQL 통합은 컨테이너 기반 / TS: `node:test` 또는 Vitest, E2E Playwright | Proposed | |
| 모노레포 | pnpm workspace + Cargo workspace | Accepted (AP-002 §3.4, D-001f) | 세부 → ADR-0011 |

## 4. 선택지와 비교 (이력 — 대체된 안)

| 안 | 내용 | 상태 | 대체 사유 |
|---|---|---|---|
| v2 (PM 초안, 이 ADR 최초판) | TypeScript 단일, **React Router(framework mode) + Hono**, 단일 Cloudflare Worker, D1/Durable Objects | **Superseded** (D-001a, 2026-12-12) | Owner 기준 변경: 개발 속도보다 엔터프라이즈 보안·안정성·확장성. Hono v5 신생, D1/DO 데이터 모델 비전형·이식성 낮음([D-001 v3 §3](../pm/analysis/D-001-v3-enterprise.md)) |
| v3 (PM) | Java 25 + Spring Boot 4.x **Modular Monolith** + Next.js + PostgreSQL | **Superseded** (D-001b·D-001f) | 마이크로서비스 확정으로 서비스당 JVM 메모리·기동 비용 누적, L1 하이브리드의 서버·데스크톱 코드 공유 불가 |
| AP-001 (Architect) | **Go 기본** + Rust 지정 컴포넌트(Ontology 코어·토큰 금고), 관리형 Kubernetes | **Superseded** (AP-002, D-001c·D-001f) | L1 확정으로 Rust 필수 → 백엔드 언어 2개 시 도메인 로직 중복. 실행 기반은 Cloudflare 우선(D-001c) |
| **AP-002 (Architect, 채택)** | Rust 단일 백엔드 + TypeScript(웹·엣지·데스크톱 UI), Cloudflare Containers + 포트 & 어댑터 | **Accepted** | 본 ADR |

## 5. 결정의 결과

| 구분 | 내용 |
|---|---|
| 장점 | 백엔드·Ontology·데스크톱이 같은 언어 → 도메인 로직 1벌. 컴파일 타임 메모리·스레드 안전. GC 없는 예측 가능한 지연. 표준 규격(OCI, PostgreSQL, OIDC, Protobuf, OpenTelemetry) 기반 이식성 |
| 비용 | Rust 웹 핵심 라이브러리 0.x(axum 0.8.9, tonic 0.14.10, connectrpc 0.10.0) → breaking change 대응. 컴파일 시간·학습 곡선. 인력 풀 중간 |
| 0.x 대응 | 프레임워크는 어댑터 crate에서만 사용, 도메인 crate 금지 목록(ADR-0011 §5), `Cargo.lock` 커밋, 업데이트는 별도 PR + 회귀 테스트, 신규 crate는 Architect 리뷰 |
| 되돌리기 | 웹 프레임워크 교체: UI만 영향(도메인 로직 없음) — 중간 비용. 백엔드 HTTP/RPC 프레임워크 교체: 어댑터 crate만 교체 — 중간 비용. 언어 교체: 계약(Protobuf)·DB 스키마는 유지되나 서비스 재작성 — 높은 비용(그래서 지금 고정) |

## 6. 확인 필요 사항
- Next.js 16.x 정적 export와 Workers 정적 자산 조합의 실제 빌드 검증(HP-003에서 확인)
- Phase 2 이후 Next.js 서버 런타임 채택 여부와 방식(OpenNext 어댑터 vs Gateway가 BFF 역할) → ADR-0006 §5, ADR-0007 §3.3
- TypeScript 7.x 채택 시점: `typescript-eslint`·Next.js의 지원 선언 후 별도 PR
