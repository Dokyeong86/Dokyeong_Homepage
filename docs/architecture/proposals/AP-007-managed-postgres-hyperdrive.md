# AP-007 Hyperdrive 연동 관리형 PostgreSQL 선정 · Ontology 저장 위치 · D-007/D-029 재제안 (HP-028)

> Architect agent, 2026-12-13. 상태: **제안(Proposed)**. 리소스 생성 없음.
> 전제(Owner 결정): **D-006 = PostgreSQL**(ADR-0003 PostgreSQL 중심 유지, AP-006 저장소안 불채택), **D-018 = Secrets Store KEK + WebCrypto 승인**, **D-024 = R3 승인**(Workers/DO = TS 껍데기 + Rust wasm, 데이터 접근은 Worker 경유). D-026(AWS 직접 운영 보류)·D-028(Cloudflare 연동 우선) 유지.
> 해석 주의: D-006 원문 "posture 사용"을 PO가 PostgreSQL로 해석해 기록했다 — **Owner 이의가 없으면 이 해석을 전제로 한다**.
> 가격·기능은 **2026-12-13 웹 조회**. 2차 출처 "(2차)", 미확인 **확인 필요**.

## 0. 결론

| # | 항목 | 권고 | 확신도 |
|---|---|---|---|
| 1 | **PostgreSQL 제공자** | **1순위 PlanetScale Postgres(GCP 서울 `gcp-asia-northeast3`), Cloudflare 계정으로 생성·청구**. 2순위(대안) Supabase(AWS 서울 `ap-northeast-2`). 클러스터 2개(`main`, `vault`) | 중 — 서울 리전 beta·저장 암호화·pgvector 버전이 **확인 필요** → PoC D1 게이트 |
| 2 | **D-026·D-028 해석** | 두 후보 모두 하부 인프라가 AWS/GCP다. **"우리 AWS/GCP 계정·리소스를 직접 운영하지 않는 관리형 SaaS는 허용"**으로 해석하는 안을 Owner 판단 요청(신규 **D-030**) | — |
| 3 | **연결 방식** | Workers → **Hyperdrive**(서비스별 구성, 사용자 데이터 구성은 **캐시 끔**) → 공개 엔드포인트 **TLS `verify-full`** + 서비스별 DB 계정. 제공자가 지원하면 mTLS·IP 제한(Hyperdrive IP 대역) 추가. Containers는 DB에 직접 붙지 않음(R3) | 중상 |
| 4 | **Ontology 저장 위치** | **PostgreSQL이 원천**(이벤트 로그 + 프로젝션, ADR-0003 §3.2·RLS 그대로). DO SQLite는 **도입하지 않고**, 성능 트리거 충족 시에만 "재구성 가능한 읽기 캐시"로 추가 | 중상 |
| 5 | **D-007 IdP** | **전용 IdP Worker(Better Auth + OAuth provider + Passkey) + PostgreSQL `idp` DB(Hyperdrive, 캐시 끔)**. 앱은 표준 OIDC로만 연동. 자체 운영 IdP(ZITADEL·Keycloak)는 컨테이너의 DB 직접 연결이 필요해 R3와 충돌 → 제외 | 중 — PoC C2 |
| 6 | **D-029 국내 상주** | **저장 원본(PostgreSQL)은 서울**에 둔다. 잔여 국외 경로(엣지 처리·Queues·R2·로그)는 §5 규칙으로 최소화하고, 해당 경로의 국외 이전 해당 여부는 **법률 확인 필요** | 중(기술) / 법률 확인 필요 |

## 1. 확인한 사실 (2026-12-13)

| # | 사실 | 출처 |
|---|---|---|
| P1 | Cloudflare에서 **PlanetScale Postgres·MySQL DB를 생성하고 Cloudflare 계정으로 청구**(종량제 고객, 2026-06 changelog). Hyperdrive로 Workers 연동 | [Cloudflare changelog 2026-06-18](https://developers.cloudflare.com/changelog/post/2026-06-18-planetscale-databases-cloudflare-billing/), [Cloudflare 블로그](https://blog.cloudflare.com/deploy-planetscale-postgres-with-workers/) |
| P2 | PlanetScale Postgres 최저 노드 **US$5/월**, Metal **US$50/월~**. 리전 미지정 시 us-east | 위 블로그, [PlanetScale Postgres pricing](https://planetscale.com/docs/postgres/pricing) |
| P3 | PlanetScale **서울 = GCP `gcp-asia-northeast3`**(changelog에 beta 표기), AWS 서울 없음 | [PlanetScale regions](https://planetscale.com/docs/plans/regions), [changelog](https://planetscale.com/changelog/gcp-asia-northeast3-region) |
| P4 | PlanetScale Postgres: 12시간 주기 자동 백업, **PITR 기본 보존 2일**(최근 5분 전까지), **pgvector 0.7**·pgvectorscale | [Backups](https://planetscale.com/docs/postgres/backups), [PITR](https://planetscale.com/docs/postgres/backups/point-in-time-recovery), [Extensions](https://planetscale.com/docs/postgres/extensions) |
| P5 | Supabase 서울 = **AWS ap-northeast-2**. Pro **US$25/월~**(컴퓨트 크레딧 US$10 포함), **PITR 애드온 7일 약 US$100/월**(14일 US$200) | [Supabase regions](https://supabase.com/docs/guides/platform/regions), [Pricing](https://supabase.com/pricing), [PITR usage](https://supabase.com/docs/guides/platform/manage-your-usage/point-in-time-recovery) |
| P6 | Aiven: Hobbyist US$12~(PITR 없음, 리전 제한), Startup US$75~(PITR 2일), Business(PITR 14일), pgvector 전 등급. **서울 리전 제공 여부 확인 필요** | [Aiven pricing](https://aiven.io/pricing?product=pg) |
| P7 | Neon 서울 리전 계획 미확인(커뮤니티). NCP는 신규 클러스터 저장 암호화 미제공(AP-005 G11) | [Neon community](https://community.neon.tech/t/eta-on-northeast-asia-regions/541) |
| P8 | Hyperdrive: 사용자 지정 CA·**`verify-full`**, **클라이언트 인증서(mTLS)**, Cloudflare 공개 IP 대역 허용 목록 방식 제공 | [TLS/SSL](https://developers.cloudflare.com/hyperdrive/configuration/tls-ssl-certificates-for-hyperdrive), [Firewall](https://developers.cloudflare.com/hyperdrive/configuration/firewall-and-networking-configuration/) |
| P9 | Hyperdrive 쿼리 캐시: **구성 단위로 끔**(`--caching-disabled`), 기본 max_age 60초, 가장 가까운 캐시에서 응답, 쓰기 후 무효화 없음. Cloudflare 문서도 인증·세션·권한은 신선한 데이터 필요로 안내 | [Query caching](https://developers.cloudflare.com/hyperdrive/concepts/query-caching) |

## 2. 제공자 비교

| 기준(우선순위 순) | **PlanetScale Postgres 서울 (1순위)** | **Supabase 서울 (2순위)** | Aiven | Neon | 국내 CSP(NCP 등) |
|---|---|---|---|---|---|
| 보안: 저장 암호화 | **확인 필요** | 확인 필요(일반적으로 제공 — 문서 확인 대상) | 확인 필요 | — | NCP 신규 클러스터 미제공 |
| 보안: 연결 | Hyperdrive 1급 연동(P1), TLS·mTLS 여부 확인 필요 | 공개 엔드포인트 TLS, 네트워크 제한 기능 확인 필요 | TLS, IP 허용 목록 | — | VPC·ACG IP 허용 → Hyperdrive IP 대역 허용 가능성 |
| 안정성: 백업·PITR | 12시간 백업 + PITR 2일(P4) | 일일 백업 + **PITR 애드온 US$100/월(7일)**(P5) | Startup PITR 2일 | — | 지원 |
| 안정성: 리전 성숙도 | **서울 beta**(P3) | 서울 GA(일반) | 서울 확인 필요 | 서울 없음 | 국내 |
| 확장성: pgvector | **0.7**(+pgvectorscale) — ADR-0003 §3.3의 0.8 `iterative_scan` 미충족 | 버전 확인 필요 | 지원(버전 확인 필요) | — | NCP 지원 |
| 국내 상주 | 서울(GCP) | 서울(AWS) | 확인 필요 | 불가 | 국내 |
| Cloudflare 통합 | **Cloudflare 계정 생성·청구**(별도 결제 계약 불필요) | 별도 가입·결제 | 별도 | — | 별도 |
| 비용(최소, 클러스터 2개) | 약 US$10/월(US$5 ×2, P2) + 사용량 | 약 US$25 + 추가 프로젝트 컴퓨트 + PITR 애드온 시 +US$100 이상 | US$150(Startup ×2) | — | 확인 필요 |
| 이전성(AWS/GCP 표준 PG로) | 표준 PG(덤프·논리 복제) | 표준 PG(+Supabase 전용 기능 미사용 조건) | 표준 PG | — | 표준 PG |
| 하부 클라우드 | **GCP** | **AWS** | 선택 | AWS/Azure | 자체 |

**선정 근거:** 보안·안정성에서 결정적 차이는 아직 확인 필요 항목에 있다(저장 암호화, 서울 beta). 확인된 범위에서는 **Cloudflare 통합(생성·청구·Hyperdrive)과 비용**이 PlanetScale이 우월하고, Supabase는 서울 GA·생태계 성숙도가 우월하다. 따라서 **PlanetScale을 1순위로 PoC D1에서 게이트 항목을 확인**하고, 하나라도 미충족이면 Supabase로 전환한다.

**PoC D1 게이트(PlanetScale)** — 하나라도 실패 시 Supabase:
1. 서울 리전 beta 상태의 SLA·지원 범위 문서 확인(초대 단계 허용 여부는 Owner)
2. 저장 데이터 암호화 확인(제공자 문서 또는 보안 백서)
3. Hyperdrive `verify-full` 연결 성공, mTLS 또는 IP 제한 중 하나 이상 적용 가능
4. PITR 복원 실측(보존 2일 → 늘릴 수 있는지, 비용)
5. pgvector 0.8 제공 일정 또는 대체(§3.3)

### 2.1 클러스터·DB 배치
| 클러스터 | DB(서비스별 소유, ADR-0003 §2) | 비고 |
|---|---|---|
| `main` | `identity`, `idp`, `audit`, `connector`, `sync`, `ontology`, `search`, `assistant` | 서비스별 DB + 런타임/마이그레이션 계정 분리(SEC-18) |
| `vault` | `vault` | **별도 클러스터 유지**(ADR-0004 §1) — 계정·네트워크 경로 분리 |

### 2.2 연결 규칙 (Workers → Hyperdrive → PG)
| 규칙 | 내용 |
|---|---|
| Hyperdrive 구성 | **서비스(=DB 계정)별 1개**. 바인딩은 소유 Worker에만 → 다른 Worker는 그 DB에 닿을 수단이 없음(ADR-0003 "서비스별 소유"의 강제 수단) |
| 캐시 | 사용자 데이터·인증·vault 구성은 **캐시 끔**(P9). 캐시는 공개·비개인 읽기 전용 구성에서만 허용 |
| TLS | `sslmode=verify-full` + 제공자 CA 업로드(P8). mTLS 지원 시 적용 |
| 네트워크 | 제공자가 IP 제한을 지원하면 Hyperdrive IP 대역만 허용 |
| RLS | Hyperdrive는 트랜잭션 단위 풀링 → `SET LOCAL app.user_id`를 **매 트랜잭션 안에서** 실행(세션 수준 `SET` 금지 — 다음 트랜잭션에 새는 것을 방지). ADR-0003 §3.3 유지 |
| 자격 증명 | DB 비밀번호는 Hyperdrive 구성에 저장(Cloudflare 측), 코드·저장소에 없음 |
| Containers | DB 직접 연결 금지(R3). 필요 시 outbound Worker → 소유 서비스 Worker RPC |

### 2.3 pgvector 0.7 대응(PlanetScale 선택 시)
ADR-0003 §3.3은 공유 HNSW + `user_id` 필터의 재현율 문제를 0.8 `iterative_scan`으로 해결할 계획이었다. 0.7이면: (a) `search` DB에서 **사용자 해시 파티셔닝**(파티션별 HNSW), (b) pgvectorscale(StreamingDiskANN) 필터 동작 확인, (c) 0.8 제공 시 전환. Phase 4 착수 전 결정(검색 기능은 Phase 4).

## 3. Ontology 저장 위치 (PostgreSQL vs DO SQLite 캐시)

| 안 | 구성 | 판정 |
|---|---|---|
| **O1 (권고)** | **PG `ontology` DB가 원천**: `events`(append-only) + `entities`·`relations`·`provenance` 프로젝션(ADR-0003 §3.2). Ontology Worker(TS 껍데기)가 `ontology-core`(wasm)로 이벤트를 검증·적용하고, **한 트랜잭션에서** 이벤트 삽입 + 프로젝션 갱신. 사용자별 직렬화는 `pg_advisory_xact_lock(hash(user_id))` | **권고** — 단일 원천, RLS 이중 방어, 국내 상주(서울), 이전 시 그대로 |
| O2 | 사용자별 DO SQLite = 읽기 캐시(PG 이벤트로 재구성 가능, 원천 아님) | **트리거 시에만**: `neighbors`·`facts` 조회 p95가 SLO(Phase 4 정의) 미달, 또는 Hyperdrive 왕복이 병목. 도입 시 D-029 영향(캐시는 국외 저장 가능) 재평가 |
| O3 | DO SQLite 원천 + PG 비동기 복제 | 불채택(D-006: PG 원천) |

ADR-0012·AP-003의 이벤트 모델·접기 의미론은 변경 없음(저장소 비의존으로 설계됨). AP-003의 순서 무관 결정성 덕분에 O1의 동시 쓰기에서도 프로젝션 재구성이 가능하다.

## 4. D-007 — IdP (PostgreSQL 기준)

| 안 | 구성 | 판정 |
|---|---|---|
| **I1 (권고)** | 전용 IdP Worker(`auth.<도메인>`) = Better Auth 1.7.30 + `@better-auth/oauth-provider` + `@better-auth/passkey`(AP-006 C10), 저장 = PG `idp` DB(Hyperdrive, **캐시 끔**). Gateway·앱은 표준 OIDC Discovery·JWKS·Code+PKCE로만 연동(ADR-0004 §1) | 권고. **OIDC 적합성(id_token·`nonce`·Discovery) PoC C2 게이트** — Better Auth OIDC 플러그인은 deprecated, `oauth-provider`의 OIDC 범위 확인 필요(AP-006 C11) |
| I2 | ZITADEL·Keycloak 자체 운영(Containers) | 제외 — 컨테이너가 PG에 직접 TCP 연결해야 해 R3(데이터 접근은 Worker 경유) 위반, 고정 egress IP 없음(AP-004 F4). 예외가 필요하면 Owner 결정 |
| I3 | 외부 관리형 IdP(Auth0·Zitadel Cloud 등) | 제외 — 한국 리전 없음(AP-004 F13·F14), 외부 가입 |

C2 실패 시: I1의 OIDC 계층을 직접 구현하지 않는다(보안 위험). 대신 I2를 "IdP 컨테이너만 DB 직접 연결 예외"로 재상정한다.

## 5. D-029 — 국내 데이터 상주 (PostgreSQL 기준)

| 데이터 경로 | 위치 | 규칙 |
|---|---|---|
| 저장 원본(사용자·Ontology·토큰 암호문) | **서울 PG** | — |
| Hyperdrive 캐시 | 엣지 전역 | 사용자 데이터 구성 **캐시 끔**(§2.2) → 저장 없음 |
| Workers 처리(요청 중 메모리) | 사용자 근처 엣지(전역) | 일시 처리. 국외 이전 해당 여부 **법률 확인 필요** |
| Queues 메시지 | Cloudflare(위치 확인 필요) | **본문에 개인정보 금지 — ID만**, 소비자가 PG에서 조회 |
| R2(첨부·내보내기) | 위치 힌트 APAC(보장 아님) | 사용자 DEK로 암호화 저장, 내보내기 파일은 짧은 만료 후 삭제. 암호화된 국외 저장의 법적 의미 **확인 필요** |
| 로그·트레이스 | Cloudflare/관측 도구 | 개인정보·토큰 기록 금지(ADR-0004 §3.1 로그 규칙), 사용자 ID는 가명 처리 |
| KV | 전역 | 비개인 설정만(ADR-0003 §2 유지) |

권고안 **(a′)**: "저장 원본은 서울, 처리·일시 전송은 Cloudflare 전역 네트워크" + 위 규칙 + 개인정보 처리방침에 처리 위탁·전송 경로 고지. 엣지 처리와 암호화된 국외 저장이 국외 이전에 해당하는지는 **법률 확인 필요**.

## 6. 신규 결정 D-030 — 하부 클라우드 해석

> PostgreSQL 후보는 하부 인프라가 GCP(PlanetScale 서울) 또는 AWS(Supabase 서울)다. D-026(AWS 보류)·D-028(GCP 차후)을 **"우리 계정으로 AWS·GCP 리소스를 직접 운영하지 않는다"**로 해석하면 두 후보 모두 허용된다. 이 해석을 승인하는지 Owner 판단이 필요하다. 권고: **승인** — 운영 책임·자격 증명·청구가 SaaS 제공자(PlanetScale은 Cloudflare 청구)에 있고, 표준 PG라 이전성이 유지된다.

## 7. DUET 문안 (PO 등록)

**D-030 (신규)** · D-006 후속 · 근거 AP-007 §6
> Hyperdrive 연동 관리형 PG 후보는 하부가 GCP(PlanetScale 서울) 또는 AWS(Supabase 서울)입니다. D-026·D-028을 "우리 AWS/GCP 계정을 직접 운영하지 않음"으로 해석해 관리형 SaaS를 허용할까요? 권고: 허용. — 답변 예: "허용" / "국내 CSP만"

**D-006 후속 — 제공자** · Phase 2 전 · 근거 AP-007 §2
> 권고: **PlanetScale Postgres 서울(Cloudflare 계정 생성·청구) 클러스터 2개(main·vault), 약 US$10/월 + 사용량**. PoC D1 게이트(서울 beta·저장 암호화·verify-full·PITR·pgvector) 실패 시 **Supabase 서울**. — 답변 예: "PlanetScale PoC" / "Supabase로"

**D-007 (재제안 4)** · Phase 2 전 · 선행 D-003 · 근거 AP-007 §4
> 권고: **전용 IdP Worker(Better Auth) + PG `idp` DB(Hyperdrive, 캐시 끔)**, 표준 OIDC로만 연동. OIDC 적합성 PoC C2 실패 시 IdP 컨테이너 예외(ZITADEL)를 재상정. — 답변 예: "C2 PoC 진행"

**D-029 (재제안)** · Phase 2 공개 전 · 근거 AP-007 §5
> 권고 **(a′)**: 저장 원본은 서울 PG, 엣지 처리·큐·R2는 규칙(캐시 끔, 큐에 ID만, R2 암호화)으로 최소화 + 처리방침 고지. 엣지 처리·암호화 국외 저장의 국외 이전 해당 여부는 법률 확인. — 답변 예: "(a′), 법률 검토 요청"

## 8. PoC (Cloudflare 계정 필요 — D-003 선행. PlanetScale은 Cloudflare 청구)

| ID | 목적 | 통과 기준 |
|---|---|---|
| D1 | PlanetScale 서울 + Hyperdrive | §2 게이트 1~5, 서울 왕복 p95(엣지 → Hyperdrive → PG) |
| C1′ | Ontology Worker(TS + `ontology-wasm`) → PG | 이벤트 삽입 + 프로젝션 갱신 단일 트랜잭션, advisory lock, `SET LOCAL` RLS 동작, AP-003 P1 재확인 |
| C2 | IdP Worker(Better Auth) + PG `idp` | OIDC Discovery·id_token(`nonce`)·JWKS·PKCE, Passkey(RP ID = `auth.<도메인>`) |
| C3 | Container → outbound Worker → 서비스 Worker RPC | 왕복 p95, 시크릿 비노출 |

## 9. 리스크
| 리스크 | 영향 | 완화 |
|---|---|---|
| PlanetScale 서울 beta | 안정성 | 게이트 + Supabase 대안, 초대 단계 한정 |
| pgvector 0.7 | 검색 재현율 | §2.3, Phase 4 전 결정 |
| Hyperdrive 트랜잭션 풀링과 세션 상태 | RLS 누수 | `SET LOCAL` 전용, 통합 테스트로 교차 사용자 누수 0 확인 |
| 하부 클라우드 해석(D-030) | 정책 일관성 | Owner 명시 결정 |
| Better Auth OIDC 범위 | IdP 표준성 | C2 게이트 |

## 10. 변경 이력
| 일자 | 내용 |
|---|---|
| 2026-12-13 | 신규(Architect, HP-028). Owner 결정 D-006(PG)·D-018·D-024 반영 |
