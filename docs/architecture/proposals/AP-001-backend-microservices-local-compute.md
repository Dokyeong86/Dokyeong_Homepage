# AP-001 백엔드 언어 · 마이크로서비스 · 사용자 PC 연산 활용

> Architect agent 1차 제안 (2026-12-12). 전제: D-001 v3 방향(엔터프라이즈 표준 구성) Owner 동의, 마이크로서비스 구조 Owner 확정.
> 판단 우선순위: 보안 > 안정성 > 확장성 > 성능 > 개발 속도.

## 0. 결론 요약

| 주제 | 권고 |
|---|---|
| 백엔드 언어 | **Go를 기본 언어**로 하고, 컴파일 타임 안전성이 결정적인 지정 컴포넌트(Ontology 엔진 코어, 토큰 금고·암호화)는 **Rust**로 작성 |
| 마이크로서비스 실행 기반 | **관리형 Kubernetes(서울 리전) + Cloudflare 엣지**. Cloudflare Containers는 내장 오토스케일링이 아직 없어 마이크로서비스 주력 기반으로 부적합(공식 FAQ) |
| 서비스 간 계약 | Protobuf 단일 원천 + **ConnectRPC**(gRPC·HTTP/JSON 동시 지원), 외부용 OpenAPI 생성 |
| 사용자 PC 연산 | **하이브리드(L1)**: 웹은 유지하고, 선택형 데스크톱 컴패니언(Tauri, Rust 코어)이 로컬 Ontology 처리·로컬 파일 인덱싱·로컬 모델 추론을 담당. Ontology 엔진은 서버·데스크톱 공용 Rust 코어로 설계 |

## 1. 백엔드 언어

### 1.1 비교 (버전: 2026-12-12 조회)

| 기준 | **Go 1.27** | **Rust 1.100** | Java 25 + Spring Boot 4.2 | C# / .NET 10 |
|---|---|---|---|---|
| 메모리 안전 | 안전(GC, 경계 검사). 단 데이터 레이스 시 메모리 안전성 깨질 수 있음 → race detector | **컴파일 타임 보장**(safe Rust, 데이터 레이스 포함) | 안전(JVM) | 안전(CLR) |
| 성능·지연 | 상, GC 지연 작음 | **최상**, GC 없음 → 예측 가능한 지연 | 상(워밍업 후) | 상 |
| 기동·이미지 | **ms 단위 기동, 단일 정적 바이너리, distroless/scratch 이미지** | ms 단위, 단일 바이너리 | 수 초(JVM), native image로 개선 가능 | 중간, AOT로 개선 |
| 표준 라이브러리 보안 | net/http, crypto/tls 내장. **FIPS 140-3 암호 모듈 내장(Go 1.24부터)** | rustls, aws-lc-rs(FIPS 빌드 제공) | Spring Security(가장 성숙) | ASP.NET Core Identity |
| 공급망 도구 | **checksum DB(sum.golang.org), govulncheck(호출 경로 기반 취약점 판정)** | cargo-audit(RustSec), cargo-deny, cargo-vet | OWASP Dependency-Check 등 | NuGet audit |
| 생태계 안정성 | **Go 1 호환성 약속**, 주요 라이브러리 1.x 이상(grpc v1.86, connect v1.21, pgx v5.13, otel v1.48) | 언어는 안정, **웹 핵심 라이브러리 0.x**(axum 0.8.9, tonic 0.14.10) → breaking change 가능 | 매우 안정 | 매우 안정 |
| 클라우드 네이티브 적합성 | **최상**(Kubernetes, Docker, Prometheus, etcd, gRPC 생태계의 기본 언어) | 상(프록시·인프라 영역 확대 중) | 상 | 상 |
| 학습 곡선·개발 속도 | 낮음·빠름 | 높음·느림(컴파일 시간 김) | 중간 | 중간 |
| 엔터프라이즈 인력 | 상 | 중 | 최상 | 상 |

Rust 크레이트 누적 다운로드(crates.io): tokio 13.4억, rustls 12.5억, axum 6.7억, tonic 5.2억, tauri 5,372만. 사용량은 크지만 웹 프레임워크는 아직 0.x다.

### 1.2 권고: Go 기본 + Rust 지정 컴포넌트
- **Go를 기본으로 하는 이유**: 마이크로서비스에서 중요한 것은 서비스 수가 늘어도 일관되게 운영되는 것이다. Go는 빠른 기동, 작은 이미지, 1.x 이상의 안정적 라이브러리, 클라우드 네이티브 표준 도구 체계, 내장 FIPS 암호 모듈, 호출 경로 기반 취약점 검사를 함께 갖춘다.
- **Rust를 지정 영역에만 쓰는 이유**: Ontology 엔진처럼 서버·데스크톱·(선택) 브라우저 WASM에서 같은 코드를 돌려야 하거나, 토큰 금고처럼 메모리 안전·지연 예측성이 결정적인 곳에서만 Rust의 장점이 비용(학습·컴파일·0.x 라이브러리)을 넘는다.
- **Java/Spring에서 바꾸는 이유**: 마이크로서비스 전제에서는 서비스당 JVM 메모리·기동 시간 비용이 누적된다. 보안 프레임워크 성숙도는 Spring이 앞서므로, Go에서는 인증·인가를 **표준 OIDC + 정책 엔진 + 서비스 메시 mTLS**로 프레임워크 밖에서 일관되게 강제한다.

| 대안 | 언제 유리한가 |
|---|---|
| Go 단일 | 사용자 PC 연산(§3)을 하지 않을 때. 언어 1개로 운영 단순화 |
| Rust 단일 | 최고 수준 안전·성능이 개발 속도보다 확실히 중요할 때. 0.x 라이브러리 변경을 감수 |

## 2. 마이크로서비스 구조

### 2.1 초기 서비스 맵(안)

| 서비스 | 책임 | 언어 | 데이터 소유 |
|---|---|---|---|
| gateway (BFF 앞단) | 인증 토큰 검증, 라우팅, rate limit | Go | — |
| identity | 사용자·프로필·동의 관리(IdP 연동, OIDC) | Go | identity DB |
| connector | 3rd-party OAuth 흐름, 커넥터 등록·해제 | Go | connector DB |
| token-vault | 3rd-party 토큰 봉투 암호화·복호화, KMS 연동 | **Rust** | vault DB(분리 클러스터) |
| sync-worker | 소스별 증분 동기화, 재시도 | Go | 동기화 상태 |
| ontology | Entity/Relation 저장·Identity resolution·질의 | **Rust 코어** + Go/Rust API | ontology DB |
| search | 임베딩·벡터 검색 | Go (+Python 선택) | vector index |
| assistant | LLM 오케스트레이션, 도구 호출(읽기 전용 기본) | Go | 대화 기록 |
| audit | 감사 로그 수집·보존 | Go | append-only 저장 |
| web | Next.js UI + BFF | TypeScript | — |

### 2.2 아키텍처 규칙
| 영역 | 규칙 |
|---|---|
| 계약 | Protobuf 단일 원천(Buf로 lint·breaking 검사), ConnectRPC로 내부 gRPC와 브라우저 HTTP/JSON 동시 제공, 외부 공개 API는 OpenAPI 생성 |
| 데이터 | 서비스별 데이터 소유(타 서비스 DB 직접 접근 금지). 초기 비용 통제를 위해 하나의 PostgreSQL 클러스터 안에서 서비스별 DB·계정 분리, token-vault만 별도 클러스터 |
| 비동기 | 이벤트 버스 + Transactional Outbox. 브로커는 Kafka 호환 관리형(엔터프라이즈 표준) 권고, 경량 대안 NATS JetStream — 별도 ADR |
| 서비스 간 보안 | 서비스 메시 mTLS(워크로드 ID), 서비스별 최소 권한 DB 계정, 시크릿은 KMS + External Secrets |
| 관측성 | OpenTelemetry 필수, 모든 요청에 상관관계 ID, 서비스별 SLO |
| 배포 | GitOps(선언형 배포), 서비스 템플릿(scaffold)으로 보안·관측 기본값 내장 |

### 2.3 실행 기반: 관리형 Kubernetes 권고 (v3의 "Cloudflare Containers 우선" 수정)

| 기준 | Cloudflare Containers | **관리형 Kubernetes(서울 리전: GKE/EKS/AKS)** |
|---|---|---|
| 오토스케일링 | **내장 미제공**(공식 FAQ, 향후 추가 예정) — 코드로 확장 제어 | 표준(HPA 등) |
| 서비스 간 사설 통신·메시 | Workers를 라우팅 계층으로 직접 구성, 오케스트레이션 도구 제한(제3자 평가) | 표준 서비스 디스커버리 + 메시(mTLS) |
| 데이터 상주(한국) | 배치 지역 확인 필요 | 서울 리전 선택 가능 |
| 운영 부담·비용 | 낮음 | 높음(클러스터 고정비) |

Cloudflare는 계속 **엣지(DNS·WAF·봇 방어·Zero Trust·Tunnel)** 로 앞단을 담당한다. 클러스터 진입은 Cloudflare Tunnel로 연결해 오리진 IP를 공개하지 않는다.

## 3. 사용자 PC 리소스를 활용한 Ontology 구성

### 3.1 웹만으로 가능한가 — 부분적으로만 가능

| 요구 기능 | 웹(브라우저: WASM, WebGPU, OPFS) | 데스크톱 앱(Tauri) |
|---|---|---|
| 상시 백그라운드 동기화 | 불가(탭이 열려 있어야 함) | 가능(상주 프로세스) |
| 대용량 로컬 저장 | 제한(저장 한도, 브라우저가 데이터 삭제 가능) | 가능(로컬 DB) |
| 로컬 파일·문서 인덱싱 | 제한(사용자가 고른 폴더, 일부 브라우저만 지원) | 가능 |
| 로컬 LLM·임베딩 | 제한(WebGPU, 모델 크기 제약) | 가능(GPU/NPU 활용) |
| 3rd-party 토큰 보관 | **부적합**(브라우저에 refresh token 저장은 위험) | OS 키체인 |
| 배포·업데이트 | 즉시 | 코드 서명·자동 업데이트 서명 체계 필요 |
| 멀티 디바이스·모바일 | 기본 지원 | 기기 간 동기화 설계 필요 |
| PC가 꺼져 있을 때 기능(아침 브리핑 등) | 서버가 수행 | 서버 보조 필요 |

따라서 "PC 리소스를 본격 활용하려면 웹이 아닌 CS(설치형 클라이언트)가 필요한가"에 대한 답은 **예, 상시 처리·로컬 파일·로컬 모델·안전한 토큰 보관까지 하려면 데스크톱 클라이언트가 필요하다**이다. 단, 웹을 대체하는 것이 아니라 **추가**하는 구조가 적합하다.

### 3.2 선택지

| 안 | 구조 | 장점 | 단점 |
|---|---|---|---|
| L0 클라우드 전용 | 서버가 모든 Ontology 처리 | 가장 단순, 모든 기기 동일 | 서버 비용, 데이터가 모두 서버에 존재 |
| **L1 하이브리드(권고)** | 웹 + 선택형 데스크톱 컴패니언. 사용자가 "로컬 처리 모드"를 선택하면 원본 데이터·Ontology를 PC에 두고 서버에는 종단간 암호화(E2EE)된 동기화 데이터만 저장 | 프라이버시 강화, 서버 비용 절감, 로컬 파일·모델 활용, 웹 경험 유지 | 동기화·충돌 해결 설계, 클라이언트 배포·서명 체계 |
| L2 로컬 전용 | 모든 데이터·처리를 PC에서, 서버는 계정·중계만 | 최대 프라이버시 | 모바일·상시 기능 불가, 기기 분실 시 복구 어려움, 지원 부담 최대 |

### 3.3 L1 설계 원칙 (지금 결정해야 나중에 비용이 작아지는 것)
1. **Ontology 엔진을 이식 가능한 Rust 코어로** 작성 → 서버 서비스, 데스크톱(Tauri 2.13), 필요 시 브라우저 WASM에서 같은 로직 사용.
2. **이벤트 기반 변경 기록 + 전역 고유 ID**로 Ontology 변경을 표현 → 로컬·서버 간 동기화와 충돌 해결이 가능한 구조.
3. **데이터 위치 정책을 사용자 설정으로** 명시(클라우드 / 로컬 / 하이브리드), 동의 화면과 처리방침에 반영.
4. 데스크톱 컴패니언은 Phase 4 이후 PoC로 시작. 엔터프라이즈 배포 요건(코드 서명 인증서, macOS 공증, 자동 업데이트 서명, 사내 MDM 배포)은 PoC 범위에 포함.

## 4. 리스크와 확인 필요
| 항목 | 내용 |
|---|---|
| 다중 언어 운영 | Go + Rust + TypeScript(+Python 선택). 서비스 템플릿·공통 CI로 일관성 확보 필요 |
| Kubernetes 비용·운영 | 클러스터 고정비, 업그레이드 운영. PM이 Phase 0에서 견적 |
| Cloudflare Containers 로드맵 | 오토스케일링 출시 시 일부 stateless 서비스 이전 재검토 |
| 로컬 모델 품질 | PC 사양 편차가 큼. 로컬 처리 실패 시 서버 처리로 대체하는 경로 필요 |
| 법률 | 로컬·서버 간 데이터 이동, 국외 이전 고지 — 법률 검토 필요 |

## 5. Owner 결정 필요
1. 백엔드 언어: **Go 기본 + Rust 지정 컴포넌트(권고)** / Go 단일 / Rust 단일
2. 실행 기반: **관리형 Kubernetes(서울) + Cloudflare 엣지(권고)** / Cloudflare Containers 우선
3. PC 연산 활용: **L1 하이브리드(권고)** / L0 클라우드 전용 / L2 로컬 전용
4. 이벤트 브로커 등 세부 선택은 Architect가 후속 ADR로 제안

## 출처
- Cloudflare Containers FAQ(내장 오토스케일링 미제공): https://developers.cloudflare.com/containers/faq/
- Cloudflare Containers 확장·라우팅: https://developers.cloudflare.com/containers/scaling-and-routing
- Cloudflare Containers 대안 비교(제3자): https://northflank.com/blog/top-cloudflare-containers-alternatives
- Cloudflare Containers GA: https://developers.cloudflare.com/changelog/post/2026-04-13-containers-sandbox-ga/
- 버전 정보: proxy.golang.org, static.rust-lang.org, crates.io API, Maven Central (2026-12-12 조회)
