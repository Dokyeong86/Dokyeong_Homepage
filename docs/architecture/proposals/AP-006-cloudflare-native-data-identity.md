# AP-006 Cloudflare 네이티브 데이터·인증 재설계 (HP-027, D-028)

> ⚠ **Owner 결정 반영(2026-12-13)**: §2 저장소안(D1·DO 중심)은 **불채택**(D-006 = PostgreSQL), §3 R3는 **채택**(D-024), §5 KEK(Secrets Store + WebCrypto)는 **채택**(D-018), §4 IdP·§6 상주는 PostgreSQL 기준으로 [AP-007](AP-007-managed-postgres-hyperdrive.md)에서 재제안.
>
> Architect agent, 2026-12-13. 상태: **제안(Proposed)**. 리소스 생성 없음.
> 전제: **D-028** — Phase 2 데이터·인증은 Cloudflare 연동 DB 우선(D1, Durable Objects SQLite, KV, R2, Vectorize, Secrets Store, 외부 PostgreSQL은 필요 시 Hyperdrive). AWS(D-026)·GCP는 **이전 경로로만** 유지.
> 대체 관계: [AP-004](AP-004-data-identity-providers.md)(AWS)·[AP-005](AP-005-non-aws-data-identity.md)(GCP)는 보류, 향후 이전 검토용으로 보존. ADR-0003 개정안은 [ADR-0003 §9](../../adr/0003-data-storage.md)(Proposed 초안).
> 가격·한도·기능은 **2026-12-13 웹 조회**. 2차 출처 "(2차)", 미확인 **확인 필요**.

## 0. 결론

| # | 항목 (요청 번호) | 권고 | 확신도 |
|---|---|---|---|
| 1 | **D-006 저장소** (①) | **서비스별 D1**(identity·connector·audit·idp·vault 각각 별도 DB) + **사용자별 Durable Object(SQLite) = 개인 Ontology**(이벤트·프로젝션·Provenance) + **Vectorize(사용자 = namespace)** + **R2**(원문·내보내기). PostgreSQL·pgvector는 **이전 대상**으로 강등 | 중상 |
| 2 | **D-024 Rust ↔ 데이터 경로** (②) | **R3: Workers/DO는 TypeScript 껍데기 + Rust 도메인 로직(wasm32)**. `ontology-core`를 Ontology DO 안에서 실행(데이터 옆 연산). Containers는 무거운 배치 전용, 데이터 접근은 **outbound Worker → 바인딩/RPC**. Rust→Wasm 전체 Workers(workers-rs 0.9.0)는 보류 유지 | 중 — PoC C1·C3 |
| 3 | **D-007 IdP** (③) | **전용 IdP Worker(`auth.<도메인>`) = Better Auth 1.7.x + `@better-auth/oauth-provider` + `@better-auth/passkey`, 전용 D1 `idp`**. 앱·Gateway는 **표준 OIDC로만** 연동(ADR-0004 §1 유지). OIDC 적합성(id_token·Discovery)은 **확인 필요** → PoC C2 | 중 |
| 4 | **D-018 token-vault·KEK** (④) | **vault Worker + 전용 D1 `vault` + KEK = Secrets Store(또는 Worker Secret) + WebCrypto AES-GCM 봉투 암호화**. **HSM 부재 → ADR-0004 §1(Accepted) "KMS 보관 KEK" 원칙 개정이 필요한 Owner 결정**. 외부 KMS(HTTPS) 전환 트리거 명시 | 중 — 원칙 변경 |
| 5 | **국내 데이터 상주** (⑤) | Cloudflare 저장소에 **한국 jurisdiction 없음**(DO jurisdiction = eu·fedramp, `us`는 미리보기 문서). `apac-ne`(일본·한국) 위치 힌트는 **최선 노력**이며 보장 아님 → **국외 보관 가능성을 전제로 개인정보 처리방침·국외 이전 고지가 필요한지 법률 확인 필요** → 신규 **D-029** | 상(사실) / 법률 판단은 확인 필요 |
| 6 | **이전 경로** (⑥) | 저장소 포트 + D1/DO 어댑터, **이벤트 로그가 원천**(ADR-0003 §3.1 유지) → PostgreSQL로 재생(replay). 전환기 읽기·쓰기는 **Hyperdrive**로 Workers → 외부 PG | 중상 |
| 7 | D-027(GCP 계정) | **종료 제안**(불필요) | — |

**핵심 판단:** 사용자별 Ontology는 "한 사용자의 데이터를 한 저장 단위에"라는 구조라 **DO SQLite가 오히려 PostgreSQL+RLS보다 격리가 강하다**(교차 사용자 질의가 물리적으로 불가). 반면 HSM 기반 KMS와 국내 상주는 Cloudflare만으로 충족되지 않는다 — 이 두 가지는 **명시적 Owner 수용 또는 외부 연동 트리거**로 다룬다.

## 1. 확인한 사실 (2026-12-13)

| # | 사실 | 출처 |
|---|---|---|
| C1 | D1: DB당 최대 **10 GB**(Paid)/500 MB(Free), Worker 호출당 쿼리 **1,000**(Paid)/50(Free), 테이블 행 수 무제한(스토리지 한도 내). 각 D1 DB는 **단일 DO 기반 → 쿼리 직렬 실행** | [D1 limits](https://developers.cloudflare.com/d1/platform/limits) |
| C2 | D1 문장 100 KB·바인딩 파라미터 100·컬럼 100·행/BLOB 2 MB(2차). 결과 크기 50 MB 상한(2026-11-04 시행 — 2차, **확인 필요**) | [D1 limits](https://developers.cloudflare.com/d1/platform/limits), 2차 블로그 |
| C3 | DO SQLite: **객체당 10 GB**(Paid)/1 GB(Free), 컬럼 100, 행·문자열·BLOB 2 MB, SQL 문장 100 KB, 바인딩 100. SQLite DO GA(2025-04-07) | [DO limits](https://developers.cloudflare.com/durable-objects/platform/limits), [GA changelog](https://developers.cloudflare.com/changelog/2025-04-07-sqlite-in-durable-objects-ga/) |
| C4 | DO **jurisdiction = `eu`, `fedramp`**(미리보기 문서에 `us`). 위치 힌트는 최선 노력. **`apac-ne`(일본·한국)·`apac-se` 힌트 2026-06 추가**. D1은 DO와 같은 힌트·jurisdiction 전달 | [DO data location](https://developers.cloudflare.com/durable-objects/reference/data-location/), [apac-ne changelog](https://developers.cloudflare.com/changelog/post/2026-06-19-apac-ne-apac-se-location-hints/), [D1 control plane 블로그](https://blog.cloudflare.com/d1-control-plane) |
| C5 | Vectorize: 인덱스당 벡터 **1,000만**, **namespace 50,000**(Paid)/1,000(Free), 차원 ≤ **1,536**(32-bit), 메타데이터 인덱스 10개, 필터는 **namespace 먼저 → 메타데이터** | [Vectorize limits](https://developers.cloudflare.com/vectorize/platform/limits), [metadata filtering](https://developers.cloudflare.com/vectorize/reference/metadata-filtering/) |
| C6 | Secrets Store: 계정 수준 시크릿, Worker 바인딩 `get()`, 2단계 키 계층(루트 키는 보안 시스템 밖으로 나가지 않음 — 베타 발표). **최신 changelog 기준 베타, 계정당 100개** — GA 여부 **확인 필요** | [Secrets Store Workers](https://developers.cloudflare.com/secrets-store/integrations/workers/), [베타 발표](https://blog.cloudflare.com/secrets-store-beta/) |
| C7 | Containers **outbound Worker 핸들러는 Worker 바인딩 사용 가능**(HTTP 가로채기). 컨테이너는 시크릿을 보지 못함 | [Containers outbound traffic](https://developers.cloudflare.com/containers/platform-details/outbound-traffic) (AP-004 F1) |
| C8 | Hyperdrive: Worker 바인딩으로 외부 PG 연결·풀링, Workers VPC로 사설 DB 연결 권장 | [Hyperdrive private DB](https://developers.cloudflare.com/hyperdrive/configuration/connect-to-private-database-vpc/) |
| C9 | workers-rs `worker` **0.9.0**(2026-11-11, crates.io). 0.8.x 문서에 DO SQLite(`state.storage().sql()`) 지원. Rust 측 DO RPC 지원은 **확인 필요** | crates.io API, [workers-rs DO](https://developers.cloudflare.com/durable-objects/api/workers-rs) |
| C10 | npm(2026-12-13): `better-auth` 1.7.30·`@better-auth/oauth-provider` 1.7.30·`@better-auth/passkey` 1.7.30(MIT, 2026-12-07), `@cloudflare/workers-oauth-provider` 1.4.2(MIT, OAuth 2.1/MCP 인가 중심), `@openauthjs/openauth` 0.4.3(최종 2025-03-04 — 유지보수 정체) | registry.npmjs.org |
| C11 | Better Auth: OIDC provider 플러그인은 **deprecated → `@better-auth/oauth-provider`(OAuth 2.1·PKCE·JWT) 권장**(2차). id_token·Discovery 발급 범위 **확인 필요**. D1 직접 지원(1.5.0+, 2차) | [Better Auth Cloudflare](https://better-auth.com/docs/authentication/cloudflare), 2차 가이드 |

## 2. ① 저장소 배치와 ADR-0003 개정 범위

### 2.1 배치

| 데이터 (ADR-0003 §2 소유 맵 승계) | 저장소 | 소유 Worker(바인딩 보유) | 근거 |
|---|---|---|---|
| identity: 사용자 내부 ID, 프로필, 동의 이력, 서버 세션, IdP 주체 매핑 | D1 `identity` | identity Worker | 소량·관계형 |
| IdP: 자격 증명(Passkey 공개키), 소셜 계정 연결, OAuth 클라이언트·코드·키 | D1 `idp` | IdP Worker(§4) | IdP 경계 분리 |
| audit: 감사 이벤트(append-only) | D1 `audit` | audit Worker | 10 GB 도달 시 월별 DB 회전 + R2 보관 |
| connector: 연결 메타데이터·scope·OAuth 진행 상태 | D1 `connector` | connector Worker | |
| token-vault: 래핑 DEK, 토큰 암호문, 키 버전 | D1 `vault` | **vault Worker만** | §5 |
| sync: 소스별 커서·작업 상태 | **사용자별 DO**(`UserSync`) 또는 Ontology DO 내 테이블 | sync Worker | 사용자 단위 직렬화가 자연스러움 |
| **Ontology**: 이벤트 로그, 엔터티·관계 프로젝션, Provenance | **사용자별 DO `UserOntology`(SQLite)** | ontology Worker | §2.3 |
| search: 임베딩 | **Vectorize**, namespace = `user_id` | search Worker | C5 |
| assistant: 대화 기록·브리핑 | 사용자별 DO(`UserAssistant`) 또는 `UserOntology` 내 별도 테이블 | assistant Worker | Phase 4 확정 |
| 원본 첨부·내보내기 | R2, 키 접두 `u/<user_id>/` + 사용자별 DEK 암호화 | 소유 서비스 | crypto-shredding |
| 설정·feature flag | KV(시크릿·PII 금지) | — | ADR-0003 §2 유지 |

서비스별 DB 분리(ADR-0003 §1 "서비스별 소유")는 **D1 DB 단위 + 바인딩 보유 Worker 단위**로 그대로 강제된다: 바인딩이 없는 Worker는 그 DB에 접근할 수단 자체가 없다(DB 계정 분리보다 강함).

### 2.2 SQLite 제약과 판단

| 제약 | 영향 | 대응 |
|---|---|---|
| D1 DB 10 GB(C1) | identity·connector는 수백만 사용자 규모 전까지 여유(추정 — 사용자당 수 KB). audit는 누적 | audit: 월별 DB 회전 + 30일 경과분 R2(Parquet/JSONL) 이관. 그 외: 사용자 해시 샤딩(`identity_00..0f`) 설계를 포트 뒤에 준비만 |
| D1 단일 writer·직렬 쿼리(C1) | 쓰기 많은 경로 병목 | 쓰기 많은 데이터(Ontology·sync)는 **사용자별 DO로 분산** — D1에는 저빈도 메타데이터만 |
| Worker 호출당 쿼리 1,000·바인딩 100(C1·C2) | 대량 upsert | 배치 API·청크(≤ 100 파라미터) — 저장소 어댑터에서 일괄 처리 |
| 행·BLOB 2 MB(C2·C3) | 큰 원문 | 원문은 R2, DB에는 참조만. Ontology 텍스트 속성은 이미 16 KiB 상한(AP-003 §2.3) |
| SQLite 타입(UUID·JSONB 없음) | 스키마 변환 | UUID = `BLOB(16)`(정렬·크기) 또는 정규 `TEXT`(가독성) — **BLOB 권고**, JSON = `TEXT` + `json_*` 함수. ADR-0003 §3.2 스키마를 SQLite 방언으로 번역 |
| RLS 없음 | SEC-25(DB 계층 이중 방어) 대체 필요 | D1: 저장소 포트의 `UserScope` 강제 + 쿼리 빌더 규칙(모든 사용자 테이블 질의에 `user_id = ?` 필수, 정적 검사·테스트). DO: **구조적 격리**(객체 = 사용자) → RLS보다 강함 |
| 백업·복원 | | D1 Time Travel·DO PITR(30일 — **확인 필요**). 삭제 후 최대 30일 백업 잔존 → 처리방침 고지 + 원문은 DEK crypto-shredding(ADR-0003 §3.4 유지) |
| 그래프·벡터 질의 | pgvector 제거 | 그래프: DO 내 SQLite 재귀 CTE(사용자 단위라 규모 작음). 벡터: Vectorize namespace(§2.4) |

### 2.3 사용자별 Ontology = DO SQLite — 적합성

| 기준 | 평가 |
|---|---|
| 격리(SEC-20) | **최상** — 사용자 1명 = 객체 1개 = SQLite 파일 1개. 교차 사용자 질의는 API 수준에서 불가능. AP-003 T2(그래프 = 단일 OwnerId)와 1:1 대응 |
| 일관성 | 객체 단위 직렬 실행 → 이벤트 적용 경쟁 조건 없음. AP-003 접기 의미론(순서 무관)과 결합해 재시도·중복에 안전 |
| 용량 | 10 GB/사용자(C3). 이벤트 1 KB 평균 가정 시 약 1,000만 건 — 개인 데이터로 충분(추정). 초과 트리거: 사용자 저장량 7 GB 경보 → 원문 R2 이관·스냅숏 압축 |
| 성능 | 연산이 데이터와 같은 위치(ontology-core wasm in DO). 사용자 간 병렬은 자동(객체별 분산) |
| 위치 | 사용자 첫 생성 시 `locationHint: "apac-ne"`(C4) — 지연 최적화, **상주 보장 아님**(§6) |
| 한계 | 전 사용자 집계(운영 통계)는 불가 → 집계용 익명 지표는 별도 이벤트로 Analytics Engine/D1에 내보냄(개인정보 제외) |
| AWS/GCP 이전 | 이벤트 로그 = 원천 → PG `events` 테이블로 재생(§7) |

판정: **적합. 권고.**

### 2.4 Vectorize 테넌트 격리
- namespace = `user_id`(정규 UUID 36자 ≤ 64바이트). 질의는 항상 namespace 지정(검색 Worker 포트에서 강제) → 다른 사용자 벡터가 후보에 들어오지 않는다(C5 "namespace 먼저").
- 인덱스당 namespace 50,000 → **사용자 5만 초과 시 인덱스 샤딩**(`search-00..`, 사용자 해시). 포트 뒤 어댑터에서 처리.
- 차원 ≤ 1,536 → 임베딩 모델 선택 제약(Phase 4 별도 결정).
- 임베딩은 원문에서 **재생성 가능**하게 유지(이전 시 재임베딩 — Vectorize 대량 내보내기 수단 **확인 필요**).

### 2.5 ADR-0003 개정 범위 (초안은 ADR-0003 §9)
| 절 | 현행(Accepted 포함) | 개정 3 초안 |
|---|---|---|
| §1 기본 저장소 | 관리형 PostgreSQL | **D1(서비스별) + DO SQLite(사용자별 Ontology) + Vectorize + R2**. PostgreSQL = 이전 대상 |
| §1 데이터 소유 | 서비스별 DB + DB 계정 | **유지** — 구현 수단만 "D1 DB + 바인딩 보유 Worker" |
| §1 클러스터 배치 | token-vault 별도 클러스터 | vault 전용 D1 + vault Worker 전용 바인딩 |
| §1 Ontology 모델 | 전역 ID·이벤트 기반·Provenance | **변경 없음**(AP-003·ADR-0012 그대로) |
| §1 벡터 | pgvector | **Vectorize** |
| §1 테넌트 격리 | 앱 강제 + RLS | 앱 강제(UserScope) + **구조적 격리(DO·namespace)**. SEC-25는 BASELINE에서 "D1: 정적 규칙 + 테스트, DO: 구조적 격리"로 개정 |
| §3.2 스키마 | PostgreSQL 방언 | SQLite 방언(UUID BLOB, JSON TEXT) |
| §5 제공자 | D-006 Proposed | D-006 = Cloudflare 네이티브 |
| §6 "대체된 안" | v2(D1+DO) Superseded — Cloudflare 종속·AWS 이전 불가 | 재채택 사유 기록: **포트·어댑터 + 이벤트 원천 모델(AP-003)로 이전 경로 확보**, v2와 달리 PG 이전 절차(§7)를 명시 |

**주의:** §1~§4는 Owner 결정(D-001a 등)으로 Accepted다. 개정 3은 **Accepted 원칙(PostgreSQL 중심)을 바꾸는 것이므로 Owner의 명시적 승인**이 필요하다(DUET D-006 문안에 포함).

## 3. ② Rust 서비스의 D1·DO 접근 경로 (AP-002 영향)

| 안 | 구성 | 장점 | 단점 | 판정 |
|---|---|---|---|---|
| R1 | Rust 서비스는 Containers 유지, D1·DO 접근은 **outbound Worker 핸들러 → 바인딩/RPC**(C7) | AP-002·ADR-0007 현행 유지 | 매 호출 HTTP 직렬화 + 홉 추가, DO 옆 연산 불가, Containers 고정 인스턴스(오토스케일 부재) | 무거운 배치에만 |
| R2 | 데이터 소유 서비스를 **Rust→Wasm Workers**(workers-rs) | 단일 언어 | workers-rs 0.9.0(0.x), Rust DO RPC 미확인(C9) — AP-002의 보류 사유 유효 | 보류 유지 |
| **R3 (권고)** | **Workers·DO = TypeScript 껍데기(바인딩·I/O·RPC) + Rust 도메인 로직을 wasm32로 탑재**. `UserOntology` DO가 `ontology-core`(wasm)로 이벤트 적용·조회 | **D-001f "TS = Cloudflare 연결 계층, Rust = 도메인"과 정확히 일치**. ontology-core는 이미 wasm32 빌드 요구(AP-003 §1). 데이터 옆 연산, 사용자별 자동 분산 | TS↔wasm 경계 직렬화 비용, wasm 번들 크기(Worker 크기 한도 내 — **확인 필요**) | **권고** |

**R3 구조**
```
crates/ontology-core        (순수 Rust, 도메인 — 변경 없음)
crates/ontology-wasm        (신규 어댑터 crate: wasm-bindgen 경계, JSON/바이트 입출력 — 도메인 금지 의존성 대상 아님, ADR-0011 §5 "바인딩은 별도 crate")
workers/ontology            (TS: UserOntology DO 클래스, SQLite 저장 어댑터, RPC 메서드)
   └─ apply(events) → wasm.apply → SQLite 프로젝션 갱신 (한 트랜잭션)
```
- 서비스 간 호출: Workers **service binding + RPC**(네트워크 미경유), 서비스 토큰(SEC-16)은 Worker 경계에서 유지(심층 방어 — 바인딩 자체가 1차 통제).
- Containers 용도(축소): 대용량 파싱·네이티브 라이브러리·장시간 작업. 데이터 쓰기는 R1 경로로 **도메인 RPC만**(직접 SQL 금지).

**AP-002·ADR-0007 영향 (Owner 확인 필요)**
| 문서 | 현행 | 변경 |
|---|---|---|
| AP-002 §0 | "Rust 서비스 = Containers 네이티브, 앞단 TS Gateway" | "Rust 도메인 = **wasm으로 Workers/DO 안에서**, 네이티브 Containers는 무거운 작업만". Rust 단일 도메인 언어 원칙은 **유지** |
| ADR-0007 §2 | 서비스 실행 = Containers | 서비스 실행 = **Workers + DO(1순위)**, Containers(2순위) |
| ADR-0008 | ConnectRPC 서비스 간 | 내부 호출은 Workers RPC(service binding). Protobuf는 **외부 API·이벤트 스키마·이전 대비 계약**으로 유지 |
| ADR-0011 | — | `crates/ontology-wasm`, `workers/*`(TS) 배치 규칙 추가, wasm 빌드 도구(wasm-bindgen CLI·`wasm-opt`) 버전 고정 |

## 4. ③ 고객용 IdP (Cloudflare Access는 사내용)

| 기준 | **I1 Better Auth IdP Worker (권고)** | I2 `@cloudflare/workers-oauth-provider` | I3 OpenAuth | I4 ZITADEL/Keycloak on Containers |
|---|---|---|---|---|
| 표준 | OAuth 2.1 + PKCE + JWT, OIDC(id_token·Discovery) **확인 필요**(C11) | OAuth 2.1·MCP 인가 중심, OIDC 범위 확인 필요 | OAuth 2 발급자, 0.4.3 | OIDC 인증 |
| Passkey | `@better-auth/passkey` | 직접 구현 필요 | 확인 필요 | 지원 |
| 저장소 | D1 `idp`(Cloudflare 네이티브) | KV 중심 | KV/D1 | **PostgreSQL 필요** → D-028 위배(Hyperdrive + 외부 PG) |
| 성숙도 | 1.7.30(2026-12-07), MIT | 1.4.2(2026-12-09), Cloudflare | **2025-03 이후 갱신 없음** | 최상 |
| 운영 | Worker 배포만 | 동일 | 동일 | 컨테이너·DB 운영 |

**권고 구성**
- **전용 IdP Worker**(`auth.<도메인>`, 별도 Worker·별도 D1 `idp`·별도 배포 토큰) — ADR-0004 v2에서 Better Auth를 기각한 사유는 "앱에 내장(라이브러리)"이었다. 이번 안은 **IdP를 독립 서비스로 분리**하고 Gateway·앱은 **표준 OIDC Discovery·JWKS·Authorization Code + PKCE**로만 연동하므로 ADR-0004 §1(Accepted)을 충족한다.
- 비밀번호 미사용: Passkey + Google/GitHub 소셜. Passkey RP ID = `auth.<도메인>`의 등록 가능 도메인(AP-004 §6 원칙 — IdP 교체 시 같은 호스트명 승계).
- **PoC C2 통과 조건에 OpenID 적합성 확인 포함**: Discovery 문서, id_token 서명(RS256/ES256)·`nonce`·`at_hash`, JWKS 회전. 미충족 시 IdP Worker 안에 OIDC 계층을 얹지 말고 I4(외부 PG 필요 → Owner 결정)로.
- 서명 키: Worker Secret(또는 Secrets Store), 90일 회전, JWKS에 신·구 공존.

## 5. ④ KMS 대안 — Secrets Store + WebCrypto 봉투 암호화

| 안 | 구성 | 키 원본 위치 | 판정 |
|---|---|---|---|
| **K-cf (권고, 조건부)** | KEK(256-bit)를 **Secrets Store**(베타 — 미GA 시 vault Worker 전용 Secret)에 보관, vault Worker가 `crypto.subtle.importKey(..., extractable=false)` 후 AES-256-GCM으로 연결별 DEK 래핑(ADR-0004 §3.1 키 계층·AAD 그대로) | **Cloudflare 시크릿 저장소 + vault Worker 메모리** — HSM 아님 | Phase 3 시작 시점 기본안 |
| K-ext | 외부 KMS(AWS/GCP)를 vault Worker에서 HTTPS 호출 | HSM | D-026·D-028로 보류 — **전환 트리거**로 유지 |

**HSM 부재 리스크와 완화**
| 위협 | 영향 | 완화 |
|---|---|---|
| vault Worker에 악성 코드 배포(계정·CI 탈취) | KEK 유출 → 모든 토큰 복호화 가능 | vault 배포는 **별도 수동 job + per-Worker 토큰**(ADR-0013 패턴), vault 코드 최소화·Architect 필수 리뷰, Cloudflare 감사 로그 경보 |
| Secrets Store/Secret 열람 권한 남용 | KEK 유출 | 계정 역할 최소화(Owner만), Secrets Store 접근 감사, KEK 버전 회전(연 1회 + 사고 시 즉시) |
| 단일 저장소 유출 | KEK 직접 노출 | **분할 키**: KEK = HKDF(Secrets Store 비밀 ‖ vault Worker Secret) — 두 저장소를 모두 얻어야 함(완화 효과 중간 — 같은 계정 내) |
| HSM 감사 증적 요구(기업 고객·Google restricted scope 보안 평가) | 인증·심사 불충족 가능 | **전환 트리거**: (1) restricted scope 커넥터(Gmail 등) 도입, (2) 기업 고객 요구, (3) 사용자 1만 명 → K-ext로 이전(DEK 재래핑, `KeyProvider` 포트 교체) |

**원칙 충돌:** ADR-0004 §1(Accepted)은 "KMS가 보관하는 KEK(키 원본은 애플리케이션 밖, HSM 기반)"이다. K-cf는 이를 충족하지 않으므로 **Owner의 명시적 개정 승인**이 필요하다. 권고: Phase 3 착수 시점에 "K-cf + 전환 트리거"로 §1을 개정하되, **restricted scope 커넥터는 K-ext 전까지 도입하지 않는다**(ROADMAP R1 연계).

## 6. ⑤ 국내 데이터 상주

| 저장소 | 위치 통제 수단 | 한국 보장 |
|---|---|---|
| Durable Objects·D1 | jurisdiction `eu`·`fedramp`(+`us` 미리보기) / 위치 힌트 `apac-ne`(일본·한국, 최선 노력) | **불가** |
| R2 | jurisdiction(EU·FedRAMP 등) / 위치 힌트 | 한국 jurisdiction **확인 필요** |
| Vectorize | 위치 지정 수단 **확인 필요** | 확인 필요 |
| Data Localization Suite(Regional Services) | 2022 발표는 호주·인도·일본 — 한국 포함 여부 **확인 필요** | 확인 필요 |

결론: Cloudflare 네이티브 구성은 **국내 상주를 보장하지 못한다**(일본 등 APAC 저장 가능). 개인정보 국외 이전 고지·동의 요건 해당 여부는 **법률 확인 필요**(ROADMAP R3). 신규 결정 **D-029**:
- (a) APAC 최선 노력 + 처리방침에 국외 보관 가능성 고지(법률 검토 후) — Cloudflare 네이티브 유지
- (b) 국내 상주 필수 → 개인 데이터 저장만 외부 국내 PG(Hyperdrive) — D-028과 충돌, AP-005 일부 재가동

## 7. ⑥ 향후 PostgreSQL(GCP/AWS) 이전 경로

| 단계 | 내용 |
|---|---|
| 지금 고정 | 저장소 포트(`crates/ports`)·도메인 Rust는 저장소 비의존. Cloudflare 전용 코드는 `workers/*` 어댑터에만. 스키마는 ADR-0003 §3.2 논리 모델 기준(SQLite·PG 방언 둘 다 생성 가능하게 마이그레이션 원천을 논리 정의로 유지 — 도구는 Phase 2 브리프) |
| 이벤트 원천 | Ontology는 이벤트 로그가 원천(ADR-0012) → 이전 = **이벤트 재생**으로 PG 프로젝션 재구축. 결정성(AP-003 P1)이 이전 정합성의 근거 |
| D1 데이터 | `wrangler d1 export`(SQL 덤프) → 타입 매핑(UUID BLOB→uuid, JSON TEXT→jsonb) → PG 적재 |
| 전환기 | Workers가 **Hyperdrive**로 PG 연결(C8). 읽기 이중화 → 쓰기 전환 → 비교 검증 → D1/DO 폐기 |
| 벡터 | 원문 재임베딩 → pgvector(Vectorize 대량 내보내기 수단 확인 필요) |
| 키 | DEK 재래핑(K-cf → AWS/GCP KMS) |
| 이전 트리거 | ADR-0007 §4 기존 4개 + (5) D-029(b) 국내 상주 필수, (6) §5 KMS 전환 트리거, (7) D1 단일 writer 병목(쓰기 p95 SLO 미달) |

## 8. 비용 개략
Workers Paid 플랜(월 US$5 기본, 포함 사용량 초과분 과금 — D1·DO·Vectorize·R2 각각 사용량 기반). 초기(초대 단계) 추가 고정비는 **거의 없음**(추정). 정확한 포함량·단가는 **확인 필요**(PM, Cloudflare 요금 페이지). 외부 클라우드 고정비(AP-004 약 US$44+, AP-005 약 US$105+) 대비 최저.

## 9. PoC (Cloudflare 계정만 필요 — D-003 선행, 신규 외부 가입 없음)

| ID | 목적 | 통과 기준 |
|---|---|---|
| C1 | `UserOntology` DO + `ontology-wasm` | AP-003 P1~P5 성질을 DO 경유로 재확인, 이벤트 1만 건 적용 p95, wasm 번들 크기가 Worker 한도 내 |
| C2 | IdP Worker(Better Auth) | OIDC Discovery·id_token(`nonce`)·JWKS, PKCE, Passkey 등록·로그인(RP ID = `auth.<도메인>`), Gateway 연동 |
| C3 | Container → outbound Worker → DO RPC | 왕복 p95, 시크릿 비노출, 실패 시 재시도 의미 |

## 10. DUET 문안 (PO 등록)

**D-006 (재제안 3)** · Phase 2 전 · 근거 AP-006 §2 · **ADR-0003 Accepted 원칙 개정 포함**
> 권고: **Cloudflare 네이티브 — 서비스별 D1 + 사용자별 Durable Object(SQLite) Ontology + Vectorize(사용자 = namespace) + R2**. PostgreSQL은 이전 대상(이벤트 재생 + Hyperdrive). 사용자 데이터가 사용자별 저장 단위로 물리 분리되어 격리는 PostgreSQL+RLS보다 강함. 추가 고정비 거의 없음. ADR-0003 §9 개정안 승인 필요. — 답변 예: "개정 3 승인" / "보류"

**D-024 (재제안 3)** · Phase 2 전 · 근거 AP-006 §3 · **AP-002·ADR-0007 변경**
> 권고: **R3 — Workers/DO는 TypeScript 껍데기 + Rust 도메인(wasm)**. Containers는 무거운 작업만, 데이터 접근은 outbound Worker 경유 RPC. Rust 단일 도메인 언어 원칙은 유지. — 답변 예: "R3" / "R1(Containers 유지)"

**D-007 (재제안 3)** · Phase 2 전 · 선행 D-003 · 근거 AP-006 §4
> 권고: **전용 IdP Worker(Better Auth + OAuth provider + Passkey, D1 `idp`)**, 앱은 표준 OIDC로만 연동. OIDC 적합성은 PoC C2로 확인, 미충족 시 재논의. — 답변 예: "C2 PoC 진행"

**D-018 (재제안 3)** · Phase 3 전 · 근거 AP-006 §5 · **ADR-0004 §1(Accepted) 개정**
> 권고: **vault Worker + D1 `vault` + KEK = Secrets Store(+분할 키), WebCrypto 봉투 암호화**. HSM이 아니므로 ADR-0004 §1 개정 승인 필요. Gmail 등 restricted scope·기업 고객 요구 시 외부 KMS로 전환. — 답변 예: "K-cf + 트리거 승인" / "Phase 3 전 외부 KMS"

**D-027** — **종료 제안**: GCP 계정 불필요(D-028).

**D-029 (신규)** · Phase 2 공개 전 · 근거 AP-006 §6
> Cloudflare 네이티브 저장소는 한국 내 보관을 보장하지 못함(DO·D1 jurisdiction은 EU·FedRAMP, `apac-ne`는 최선 노력). (a) APAC 최선 노력 + 국외 보관 고지(법률 검토 후) / (b) 국내 상주 필수 → 개인 데이터만 국내 PG(Hyperdrive). 권고: **(a) + 법률 확인**. — 답변 예: "(a), 법률 검토 요청"

## 11. 리스크
| 리스크 | 영향 | 완화 |
|---|---|---|
| Cloudflare 종속 재증가 | 이전 비용 | 포트·어댑터, 이벤트 원천, 이전 절차(§7)·트리거 명시 |
| Better Auth OIDC 범위 불확실 | IdP 표준성 | PoC C2 게이트, 실패 시 대안 |
| KEK가 HSM 밖 | 토큰 금고 신뢰 수준 | §5 완화 + restricted scope 금지 + 전환 트리거 |
| 국내 상주 미보장 | 법률·영업 | D-029, 법률 확인 |
| Secrets Store 베타 | 안정성 | GA 전에는 Worker Secret으로 대체 |
| TS↔wasm 경계 성능 | 지연 | PoC C1 측정, 배치 적용 API |

## 12. 변경 이력
| 일자 | 내용 |
|---|---|
| 2026-12-13 | 신규(Architect, HP-027, D-028). AP-004·AP-005 보류 |
