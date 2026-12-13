# AP-002 Rust 단일 백엔드 · Cloudflare 우선(AWS 이전 대비) · 장기/단기 균형 원칙

> **개정 (2026-12-13, Owner 결정 D-024 R3)**: §0 "Cloudflare 위 실행" 행 변경 — Rust 도메인 로직은 **wasm32로 빌드해 Workers/Durable Objects 안에서 실행**하고 TypeScript가 바인딩·I/O 껍데기를 맡는다. 네이티브 Containers는 무거운 작업만. **Rust 단일 도메인 언어·TS 연결 계층(D-001f) 원칙은 유지**, "Rust→WASM 보류"는 "전체 Rust Workers(workers-rs) 보류, 도메인 crate의 wasm 탑재는 채택"으로 정정. 근거: [AP-006](AP-006-cloudflare-native-data-identity.md) §3, ADR-0007 개정.
>
> Architect agent (2026-12-12). AP-001의 언어·실행 기반 부분을 대체한다.
> Owner 확정 사항: 실행 환경 Cloudflare 우선(향후 AWS 검토), PC 연산 L1 하이브리드, "멀리 보되 균형 있게".

## 0. 결론

| 주제 | 권고 |
|---|---|
| 백엔드 언어 | **Rust 단일**에 동의. 전체 스택 언어는 **Rust(백엔드·Ontology 코어·데스크톱 코어) + TypeScript(웹 UI·데스크톱 UI·Cloudflare 연결 계층)** 2개로 고정 |
| Cloudflare 위 실행 | ~~Rust 서비스는 네이티브 바이너리 → Cloudflare Containers~~ → **(개정 D-024) Workers/DO = TS 껍데기 + Rust 도메인 Wasm, Containers는 무거운 작업만**. 전체 Rust Workers(workers-rs)는 계속 보류 |
| AWS 이전 대비 | 도메인 코드는 플랫폼 비의존 crate, Cloudflare 전용 코드는 어댑터로 격리. 같은 컨테이너 이미지가 AWS(ECS/EKS)에서도 동작 |
| 마이크로서비스 균형 | **서비스 경계·계약은 처음부터 완전 분리**, 배포 단위는 Phase별로 필요한 만큼만. 분리는 코드 변경이 아니라 배포 설정 변경 |

## 1. Rust 단일 백엔드 평가

### 1.1 "다들 Rust로 바꾸는 추세"에 대한 사실 정리
- 맞는 부분: 보안·성능이 결정적인 인프라·시스템 영역에서 Rust 채택이 늘고 있다(예: Cloudflare의 프록시 계층, 클라우드 가상화, OS 구성요소 등). 메모리 안전 언어 전환은 미국 정부 보안 기관 권고에도 포함되어 있다.
- 보완할 부분: 일반 비즈니스 API 서비스는 여전히 Java·Go·TypeScript 비중이 크고, Rust 웹 핵심 라이브러리는 아직 0.x다(axum 0.8.9, tonic 0.14.10, workers-rs 0.9.0 — 2026-12-12 crates.io).

### 1.2 Go+Rust 대비 Rust 단일의 판단

| 기준 | Go + Rust (AP-001) | **Rust 단일 (권고)** |
|---|---|---|
| 백엔드 언어 수 | 2 | **1** |
| L1 하이브리드(데스크톱 코어) 정합성 | Ontology 코어만 Rust | **모든 도메인 로직을 서버·데스크톱·WASM에서 공유 가능** |
| 보안 | 상 | **최상**(컴파일 타임 메모리·스레드 안전) |
| 성능·지연 예측성 | 상 | **최상**(GC 없음) |
| 라이브러리 안정성 | Go 쪽 1.x로 안정 | 웹 계층 0.x → breaking change 대응 필요 |
| 개발 속도 | 중 | 중하(컴파일 시간, 학습 곡선) — 에이전트가 구현하므로 Owner 체감 부담은 리뷰 위주 |
| 인력 풀 | 상 | 중 |

**판단**: L1 확정으로 Rust는 어차피 필수가 되었다. 백엔드를 Go와 나누면 도메인 로직이 두 언어로 중복되고, 서버·데스크톱 간 공유 이점이 줄어든다. 언어 1개 운영 이점과 보안·성능 이점이 0.x 라이브러리 리스크보다 크다고 판단한다.

### 1.3 0.x 라이브러리 리스크 대응
| 대응 | 내용 |
|---|---|
| 프레임워크 격리 | HTTP·RPC 프레임워크(axum 등)는 `adapters` 계층에서만 사용, 도메인 crate는 의존 금지 |
| 버전 고정 | `Cargo.lock` 커밋, 의존성 업데이트는 별도 PR + 회귀 테스트 |
| 공급망 통제 | cargo-deny(라이선스·취약점·출처), cargo-audit(RustSec), 신규 crate는 Architect 승인 |
| 안정 crate 우선 | tokio(1.x), rustls, aws-lc-rs, sqlx 등 사용량·유지보수 검증된 crate 우선 |

## 2. Cloudflare 우선 실행 구조

### 2.1 확인된 제약 (2026-12-12 조회)
| 항목 | 상태 | 영향 |
|---|---|---|
| workers-rs(Rust→WASM on Workers) | 0.9.0. Workers RPC는 실험적, Hyperdrive Rust 예제 확인 안 됨 | Rust 서비스를 Workers에 직접 올리는 방식은 보류 |
| Cloudflare Containers | 2026-04 GA, **내장 오토스케일링 미제공**(공식 FAQ) | 포트폴리오~초기 서비스 트래픽은 고정 인스턴스로 충분, 대규모 시 AWS 이전 트리거 |
| Containers 진입 | Worker(Durable Object 기반 Container 클래스)를 통해 라우팅 | 얇은 TypeScript Gateway Worker 필요 |
| Workers CPU 한도 | 유료 플랜 최대 5분(기본 30초), 네트워크 대기는 미포함 | Gateway 용도로 충분 |
| Worker 크기 한도 | 공식 문서 간 수치 상이(압축 10MB vs 비압축 64MiB) — 확인 필요 | Gateway는 소형이라 영향 적음 |

### 2.2 구성

```
[사용자] ─▶ Cloudflare Edge (DNS·WAF·Bot·Turnstile·Zero Trust)
              ├─▶ web: Next.js (TypeScript, Workers)
              └─▶ gateway: TypeScript Worker (토큰 검증, 라우팅, rate limit — 도메인 로직 없음)
                     │ Container binding
                     ▼
              Rust 서비스 컨테이너 (axum + tokio, 네이티브 바이너리, distroless 이미지)
                     │
                     ├─▶ PostgreSQL (관리형, 서울 리전 우선 — D-006)
                     ├─▶ Queue (Cloudflare Queues → 이전 시 SQS/Kafka, 어댑터로 추상화)
                     └─▶ KMS (토큰 봉투 암호화 KEK — 제공자는 ADR-0004 개정에서 결정)
```

### 2.3 AWS 이전 대비 (포트 & 어댑터)
| 계층 | 플랫폼 비의존 (변경 없음) | Cloudflare 어댑터 (현재) | AWS 어댑터 (이전 시) |
|---|---|---|---|
| 도메인 로직 | `crates/domain-*`, `crates/ontology-core` | — | — |
| HTTP/RPC 서버 | axum 기반 서비스 바이너리 | Cloudflare Containers | ECS/EKS (같은 이미지) |
| 큐 | `Queue` trait | Cloudflare Queues | SQS 또는 Kafka |
| DB | sqlx + PostgreSQL | 관리형 PostgreSQL | RDS/Aurora PostgreSQL |
| 시크릿·키 | `KeyProvider` trait | Secrets Store 또는 외부 KMS | AWS KMS |
| 엣지 | — | Cloudflare | Cloudflare 유지 가능(엣지만 남기는 구성) |

**AWS 이전 트리거(하나 이상 충족 시 Architect가 이전 ADR 작성)**
1. 오토스케일링이 필요한 트래픽(고정 인스턴스로 SLO 미달)
2. 기업 고객·규제 요구로 특정 클라우드·리전·인증 필요
3. 비용 역전(동일 부하 기준 AWS가 유리)
4. Cloudflare에 없는 기능 필요(사설 네트워크 메시 등)

## 3. 장기/단기 균형 원칙

### 3.1 지금 고정하는 것 (나중에 바꾸면 비용이 큰 것)
| 항목 | 결정 |
|---|---|
| 언어 | Rust + TypeScript |
| 계약 | Protobuf 단일 원천(Buf lint·breaking 검사), 외부 공개 API는 OpenAPI |
| 인증 표준 | OIDC |
| 데이터 소유 | 서비스별 DB 스키마·계정 분리, 타 서비스 DB 접근 금지 |
| Ontology 데이터 모델 | 전역 고유 ID, 이벤트 기반 변경 기록(로컬·서버 동기화 대비), Provenance 필수 |
| 보안 기본선 | BASELINE 통제, 테넌트 격리, 토큰 봉투 암호화 |
| 관측성 | OpenTelemetry, 상관관계 ID |
| 이식성 | 포트 & 어댑터 구조 |

### 3.2 지금은 최소로 구현하는 것
| 항목 | 최소 구현 |
|---|---|
| 배포 단위 | 서비스 crate는 경계대로 분리하되, 초기에는 여러 서비스를 하나의 컨테이너에 함께 올릴 수 있음(token-vault는 항상 단독). 분리는 배포 설정 변경 |
| Phase 1 | 포트폴리오는 백엔드 없이 Next.js 정적 생성으로 먼저 공개 |
| 환경 | dev / prod 2개로 시작, staging은 Phase 3(외부 연동) 전에 추가 |
| 데스크톱 | Phase 4 이후 PoC, 지금은 Ontology 코어를 데스크톱에서도 빌드 가능한 구조로만 유지 |

### 3.3 트리거가 올 때 결정하는 것
| 항목 | 결정 시점 |
|---|---|
| AWS 이전 | §2.3 트리거 |
| Kafka 등 대형 브로커 | 이벤트 처리량·보존 요구가 Queues 한도를 넘을 때 |
| 서비스 메시 | 서비스 컨테이너가 분리 배포되어 서비스 간 통신이 생길 때 |
| 그래프 DB | PostgreSQL 기반 그래프 질의가 성능 목표 미달일 때 |

### 3.4 Phase별 서비스 도입 순서
| Phase | 배포되는 것 |
|---|---|
| 0 | 저장소 골격(Cargo workspace + pnpm workspace), CI 보안 게이트, Cloudflare 배포 파이프라인 |
| 1 | web(Next.js, 정적 포트폴리오) |
| 2 | gateway(TS Worker), identity, audit (Rust 컨테이너 1개로 시작 가능) |
| 3 | connector, sync-worker, **token-vault(단독 컨테이너)** |
| 4 | ontology, search, assistant / 데스크톱 컴패니언 PoC |
| 5 | 부하·요구에 따라 서비스 분리 배포, AWS 이전 여부 판단 |

## 4. 확인 필요
- Rust용 Connect 프로토콜 구현체(`connectrpc` crate 0.10.0)의 공식성·성숙도 — 미흡 시 tonic(gRPC) + 외부 REST
- Cloudflare Containers 콜드 스타트 시간, 배치 지역과 서울 리전 DB 간 지연 — Phase 0 PoC로 측정
- Worker 크기 한도 공식 수치

## 5. Owner 결정 필요
1. 언어 구성 **Rust(백엔드) + TypeScript(UI·Cloudflare 연결 계층)** 확정 여부
2. §3 균형 원칙(지금 고정 / 최소 구현 / 트리거 기반 연기) 동의 여부

## 출처
- Cloudflare Containers FAQ: https://developers.cloudflare.com/containers/faq/
- Workers 한도: https://developers.cloudflare.com/workers/platform/limits
- Hyperdrive 바인딩: https://developers.cloudflare.com/workers/runtime-apis/bindings/hyperdrive/
- workers-rs 소스(RPC 실험적 지원 기술): https://docs.rs/crate/worker/0.8.0/source/src/lib.rs
- 버전: crates.io API (2026-12-12 조회)
