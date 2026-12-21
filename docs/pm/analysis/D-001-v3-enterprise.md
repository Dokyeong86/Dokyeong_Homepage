# D-001 v3 — 엔터프라이즈 표준 구성 제안

> 2026-12-12 PM agent. Owner 기준 변경: "가볍고 빠른 개발"보다 **엔터프라이즈급 보안·성능·안정성·확장성을 갖춘 전형적 구성**.
> 이 문서가 v2(`D-001-stack-evaluation.md`, Cloudflare 서버리스 중심안)를 대체하는 권고안이다. v2는 비교 기준으로 유지.

## 1. 결론

**Cloudflare를 엣지(보안·전송)와 컨테이너 실행 기반으로 쓰고, 애플리케이션은 업계 표준 구성(Spring Boot + PostgreSQL + Next.js + OIDC)으로 만든다.**
모든 구성요소를 표준 규격(OCI 컨테이너, PostgreSQL, OIDC, OpenAPI, OpenTelemetry)에 맞춰 특정 벤더 없이도 이전 가능하게 한다.

```
[사용자] ─▶ Cloudflare Edge: DNS · CDN · WAF · Bot/Turnstile · Rate limit · Zero Trust(관리자)
              │
              ├─▶ Web: Next.js (UI + BFF, 도메인 로직·DB 자격증명 없음)
              │        │ OAuth2 Access Token
              ▼        ▼
           API: Spring Boot (Modular Monolith, Spring Security, OpenAPI)
              │            │                 │
              ▼            ▼                 ▼
        PostgreSQL      Redis           Queue / Worker
     (+pgvector, RLS,  (캐시·세션·     (3rd-party 동기화,
      Ontology)         rate limit)      Outbox 패턴)
              │
        KMS(봉투 암호화 KEK) · IdP(OIDC) · OpenTelemetry(관측)
```

## 2. 계층별 권고

| 계층 | 권고 | 엔터프라이즈 근거 | 대안 |
|---|---|---|---|
| 엣지 | Cloudflare DNS·CDN·WAF·Bot 관리·Turnstile·Zero Trust Access | 대규모 DDoS·봇 방어, 관리자 영역 SSO 보호 | — (ADR-0001 확정) |
| 백엔드 언어/프레임워크 | **Java 25(LTS) + Spring Boot 4.x** (Maven 2026-12 최신 4.2.0, Spring Security 7.2.0) | 국내외 엔터프라이즈 표준, Spring Security(인증·인가·OAuth2 Client) 성숙도, LTS 정책, 인력 풀 최대 | Kotlin + Spring Boot(간결성·null 안전), NestJS(TS 단일 언어) |
| 아키텍처 스타일 | **Modular Monolith** (Spring Modulith) → 필요 시 서비스 분리 | 초기 마이크로서비스의 운영 복잡도 회피, 모듈 경계는 강제 → 이후 분리 가능 | 처음부터 마이크로서비스 |
| 프론트엔드 | **Next.js (App Router)**, 역할은 UI + BFF로 한정 | React 엔터프라이즈 사실상 표준, SSR/SSG, 생태계·인력 최대 | React Router(v2 권고안) |
| 서버 경계 | 변경 작업은 **Spring API로 일원화**, Next.js Server Actions로 도메인 변경 금지 | ADR-0006의 보안 원칙(명시적 경계) 유지 | — |
| 주 DB | **PostgreSQL (관리형, HA + PITR)** + pgvector | 가장 전형적인 엔터프라이즈 RDBMS, 트랜잭션·백업·복제 성숙 | — |
| Ontology 저장 | PostgreSQL 내 Entity/Relation 모델(JSONB 속성, 재귀 CTE) + RLS. 스키마 어휘는 schema.org 정렬, JSON-LD 내보내기 | 단일 DB로 트랜잭션 일관성·백업 일원화, 표준 어휘로 이식성 | 그래프 질의 요구가 커지면 Neo4j 별도 ADR |
| 캐시/세션 | Redis(관리형) | 표준 | Cloudflare KV |
| 비동기 처리 | Transactional Outbox + 메시지 큐(초기 관리형 큐, 규모 증가 시 Kafka 검토) | 데이터 정합성 보장 패턴 | Temporal(워크플로 엔진) |
| 인증(IdP) | **OIDC 표준** 준수. 제품은 D-007에서 결정(Keycloak 자체 운영 vs 관리형 IdP) | 표준 프로토콜이면 IdP 교체 가능, 향후 기업 고객 SSO(SAML/OIDC) 대응 | Better Auth(v2) |
| 3rd-party 토큰 | Spring Security OAuth2 Client + 봉투 암호화, **KEK는 클라우드 KMS(HSM 기반)** | 키 원본이 애플리케이션 밖에 있음 | Workers Secret(v2) |
| 실행 환경 | **OCI 컨테이너**. 1안 Cloudflare Containers(2026-04 GA), 2안 AWS/GCP 컨테이너 서비스 | 표준 이미지라 실행 환경 교체 시 코드 변경 없음 | — |
| IaC / 환경 | Terraform(Cloudflare + DB/KMS 제공자), dev / staging / prod 분리 | 재현 가능한 인프라, 변경 이력 | — |
| 관측성 | OpenTelemetry(트레이스·메트릭·로그) + 오류 추적, SLO 정의 | 벤더 중립 표준 | — |
| 보안 프로그램 | OWASP ASVS Level 2 목표, SAST(CodeQL), SCA·컨테이너 스캔, SBOM, 이미지 서명, DAST(staging), Beta 전 외부 모의해킹 | 감사 대응 가능한 통제 체계 | — |
| 테스트 | JUnit + Testcontainers(PostgreSQL), OpenAPI 계약 테스트, Playwright E2E, k6 부하 테스트 | 실제 DB로 통합 테스트 | — |

## 3. 3개 안 비교

| 기준 | v2 Cloudflare 서버리스 (이전 권고) | **v3 Cloudflare 엣지 + 표준 구성 (권고)** | v3′ 하이퍼스케일러 전면(AWS/GCP + Kubernetes) |
|---|---|---|---|
| 보안 | 상 (표면 최소) | **상** (표준 보안 프레임워크 + KMS + 엣지 방어) | 상 |
| 성능 | 상 (엣지 실행) | 상 (엣지 캐시 + DB 근접 배치 필요) | 상 |
| 안정성 | 중 (신생 구성요소 비중: Hono v5 출시 4일, D1/DO 비전형) | **상** (LTS·성숙 구성요소) | 상 |
| 확장성 | 상 (자동) / 데이터 모델 제약 | 상 (수평 확장 + DB 확장 경로 명확) | 최상 |
| 전형성·인력 | 중 | **상** | 상 |
| 이식성 | 중 (DO·D1 종속) | **상** (OCI·PostgreSQL·OIDC) | 중 (K8s는 이식성 높으나 클라우드 서비스 종속 발생) |
| 운영 부담 | 낮음 | 중 | 높음 |
| 고정비 | 낮음 | 중 (DB·Redis·관측 도구 월 고정비) | 높음 |
| 개발 속도 | 빠름 | 중 | 느림 |

## 4. 추천 이유
1. **보안**: 인증·인가·OAuth2 클라이언트를 직접 조합하지 않고 Spring Security 같은 감사 이력이 긴 표준 프레임워크에 맡긴다. 웹 계층(Next.js)에는 DB 자격증명과 도메인 로직을 두지 않아, 웹 계층이 뚫려도 데이터 계층까지 바로 가지 못하게 계층 방어를 구성한다. 키 원본은 KMS에 둔다.
2. **안정성**: Java LTS, Spring Boot, PostgreSQL은 장기 지원과 하위 호환 정책이 명확하다. v2의 핵심 구성요소 중 일부(Hono v5, D1·Durable Objects 기반 데이터 모델)는 신생이거나 비전형적이다.
3. **확장성**: Modular Monolith로 시작해 모듈 경계를 강제하므로, 부하가 생기는 모듈(예: 동기화 워커)만 서비스로 분리할 수 있다. PostgreSQL은 읽기 복제·파티셔닝·관리형 확장 경로가 검증되어 있다.
4. **전형성**: 이 구성은 국내외 엔터프라이즈에서 가장 흔한 조합이어서 포트폴리오로서의 설득력, 외부 개발자 합류, 보안 감사 대응에 유리하다.
5. **비용·속도 트레이드오프를 수용**: 운영 부담과 고정비는 v2보다 크다. Owner가 명시한 우선순위(엔터프라이즈 품질 > 개발 속도)에 따라 수용한다.

## 5. 리스크와 확인 필요
| 항목 | 내용 | 대응 |
|---|---|---|
| Cloudflare Containers 성숙도 | 2026-04 GA. 네이티브 오토스케일링·로드밸런싱 대신 프로그래밍 방식 확장이라는 제3자 평가 있음(공식 확인 필요). 컨테이너 배치 지역·DB 근접성 확인 필요 | Phase 0에서 PoC. 미흡하면 2안(AWS/GCP 컨테이너 서비스)으로, 이미지는 동일 |
| JVM 기동 시간 | scale-to-zero 환경에서 콜드 스타트 지연 | 최소 인스턴스 유지 또는 GraalVM native image / CRaC 검토 |
| DB 위치 | 개인정보 국외 이전 이슈 및 지연 시간 | 서울 리전 관리형 PostgreSQL 우선 검토(D-006), 법률 검토 필요 |
| Next.js 보안 패치 | 2025년 Critical CVE 이력 | Critical 패치 SLA(예: 48시간), WAF 관리형 규칙, BFF 역할 한정 |
| Next.js 실행 방식 | Workers(OpenNext 어댑터) vs 컨테이너(standalone Node) | PoC 후 결정. 공급망 규모는 어댑터 방식이 큼(v2 문서 §2) |
| 고정비 | DB·Redis·관측 도구 | Phase 0에서 PM이 견적표 작성 후 Duet 승인 |

## 6. Owner 결정 필요
1. 방향 전환(v2 → v3) 동의 여부
2. 백엔드: Java 25 + Spring Boot(권고) / Kotlin + Spring Boot / NestJS
3. 프론트엔드: Next.js(권고) / React Router
4. 실행 환경: Cloudflare Containers 우선 + PoC(권고) / 처음부터 AWS·GCP

## 출처
- Cloudflare Containers GA: https://developers.cloudflare.com/changelog/post/2026-04-13-containers-sandbox-ga/
- Cloudflare Containers 가격: https://developers.cloudflare.com/containers/platform/pricing/
- Containers 확장 방식에 대한 제3자 평가: https://northflank.com/blog/top-cloudflare-containers-alternatives
- Hyperdrive 사설 DB 연결(Workers VPC): https://developers.cloudflare.com/changelog/post/2026-04-29-hyperdrive-vpc-private-databases/
- Spring Boot / Spring Security / Kotlin 버전: Maven Central `maven-metadata.xml` (2026-12-12 조회)
