# AP-005 AWS 제외 조건의 데이터·키·IdP·token-vault·DB 연결 재제안 (HP-026, D-026)

> ⚠ **보류(2026-12-13, D-028 "Cloudflare 연동 DB 우선, GCP도 차후")** — 현재 Phase 권고는 [AP-006](AP-006-cloudflare-native-data-identity.md). 향후 GCP 검토용으로 보존.
>
> Architect agent, 2026-12-13. 상태: **제안(Proposed)**. 리소스 생성·가입 없음(CLAUDE.md §3 정지 조건).
> 전제: **D-026** — 현재 Phase에서 AWS 리소스를 쓰지 않는다. D-001c(Cloudflare 우선, 향후 AWS 검토)는 유지 → **AWS 이전 경로를 막지 않는 선택**만 권고한다.
> 대체 관계: [AP-004](AP-004-data-identity-providers.md)의 D-006·D-007·D-018·D-024 권고는 **보류**(D-026). AP-004의 원칙(Cloudflare에 장기 자격 증명 최소화, DB 인터넷 비공개 우선, 표준 OIDC)과 조사 사실(F1~F15)은 그대로 승계한다.
> 가격·기능은 **2026-12-13 웹 조회**. 2차 출처는 "(2차)", 미확인은 **확인 필요**.

## 0. 결론

| # | 항목 | 권고 | 확신도 |
|---|---|---|---|
| 1 | **D-006 DB** | **Google Cloud SQL for PostgreSQL, 서울(asia-northeast3)**. 인스턴스 2개(`main`, `vault`), 초대 단계 단일 영역 + PITR, 공개 Beta 전 HA | 중상 |
| 2 | **D-006 KMS** | **Google Cloud KMS(서울)** — Cloud SQL CMEK + token-vault KEK | 중상 |
| 3 | **D-024 Containers ↔ DB** | **Cloud SQL Auth Proxy(컨테이너 내 사이드카 프로세스) + 커넥터 강제(connector enforcement) + 허용 네트워크 0개**. 공개 IP지만 Cloud SQL이 **IAM 인증된 커넥터 외 직접 연결을 거부** → 고정 egress IP·Tunnel 없이 DB를 사실상 비공개로 운영 | 중 — **PoC Q1 필수** |
| 4 | **Containers의 GCP 자격 증명** | **Workload Identity Federation(WIF) + JWKS 직접 업로드**: Gateway Worker가 서명한 단기 JWT(≤ 10분)를 컨테이너가 STS로 교환. 컨테이너에는 장기 키가 없다(서명 키는 Worker 시크릿) | 중 — PoC Q1 |
| 5 | **D-018 token-vault 위치** | **Google Cloud Run(서울) + 연결된 서비스 계정** — KMS·Cloud SQL 접근에 **정적 키 0개**. 호출자는 서비스 토큰(SEC-16)으로 인증 | 중상 |
| 6 | **D-007 IdP** | **자체 운영 ZITADEL**(OIDC, Passkey) on Cloud Run 서울, DB = Cloud SQL `main`의 `identity_idp` DB → **사용자 식별 데이터 국내(서울) 보관**. 대안 Keycloak | 중 — PoC Q3 |
| 7 | 신규 가입 | **GCP 계정·결제 개설은 외부 서비스 가입 → Owner 결정(신규 D-027)** | — |

**AP-004 대비 변화:** AWS 안에서는 Containers → DB 사설 경로가 없어 "DB 사용 서비스 전체 AWS 배치(N4)"가 fallback이었다. Cloud SQL의 **커넥터 강제**는 "네트워크 위치가 아닌 IAM 신원으로 DB 접근을 통제"하므로, 업무 서비스는 **Cloudflare Containers에 그대로 두고**(D-001c 유지) 비밀 키가 걸린 두 구성요소(token-vault, IdP)만 Cloud Run에 둔다.

## 1. 확인한 사실 (2026-12-13)

| # | 사실 | 출처 | 영향 |
|---|---|---|---|
| G1 | Cloud SQL 커넥터 강제를 켜면 **직접 연결을 거부**하고 Auth Proxy·언어 커넥터만 허용. 커넥터 강제와 **읽기 복제본은 공존 불가** | [Cloud SQL language connectors](https://cloud.google.com/sql/docs/postgres/language-connectors), [AlloyDB connector enforcement](https://docs.cloud.google.com/alloydb/docs/enforce-connectors)(유사 제품 — Cloud SQL 원문 **확인 필요**) | D-024 해법. 읽기 복제본은 Phase 5 이후 재검토 |
| G2 | 자동 IAM DB 인증은 커넥터 필요(Auth Proxy·Go·Java·Python). **Rust 공식 커넥터 없음** → Auth Proxy 바이너리를 사이드카로 | [IAM DB 로그인](https://docs.cloud.google.com/sql/docs/postgres/iam-logins) | 컨테이너 이미지에 Auth Proxy(Go, Google 공식) 포함 — 버전·체크섬 고정 |
| G3 | Cloud SQL pgvector **0.8.1**(2025-11 릴리스 노트), 확장 카탈로그 업데이트는 사용자 책임 | [Cloud SQL release notes](https://docs.cloud.google.com/sql/docs/postgres/release-notes) | ADR-0003 §3.3 `hnsw.iterative_scan`(0.8+) 충족 |
| G4 | 서울(asia-northeast3) Enterprise 에디션: 공유 코어·전용 코어·N4 지원 | [Region availability](https://docs.cloud.google.com/sql/docs/postgres/region-availability-overview) | |
| G5 | 가격(2차): 서울 `db-g1-small` 약 US$0.0455/h(≈ US$33/월), 지역 미상 기준 `db-custom-1-3840` 약 US$51/월(HA 약 US$102) | [instance-pricing](https://www.instance-pricing.com/provider=gcp/region=asia-northeast3)(2차), [Exodus](https://exodus.elim.io/blog/cloud-sql-smallest-instances-and-what-they-cost)(2차) | 공유 코어는 SLA 대상 아님(**확인 필요**) → 운영은 전용 코어 권고 |
| G6 | Cloud KMS: 키 버전·보호 수준별 과금, 연산 US$0.03/1만 건(소프트웨어), HSM 키 버전 예시 US$1 | [Cloud KMS pricing](https://cloud.google.com/kms/pricing) | 서울 HSM 제공 여부 **확인 필요** |
| G7 | CMEK 재암호화 무중단 지원(2026-07 릴리스 노트). KMS 키와 인스턴스 동일 리전 요건은 **확인 필요** | 위 릴리스 노트 | |
| G8 | GCP WIF(OIDC): 발급자 URI·`exp`·`iat` 필요, **공개 엔드포인트가 없으면 JWKS를 풀에 직접 업로드 가능**, 맞춤 audience·속성 조건 지원 | [WIF with other providers](https://docs.cloud.google.com/iam/docs/workload-identity-federation-with-other-providers) | Cloudflare에 워크로드 OIDC가 없어도(AP-004 F5) 자체 서명 JWT로 페더레이션 가능 |
| G9 | Hyperdrive·Workers VPC는 **Worker** 바인딩. Containers에서 직접 쓰는 방법은 확인 못 함 | [Hyperdrive private DB](https://developers.cloudflare.com/hyperdrive/configuration/connect-to-private-database-vpc/) | Rust 서비스 경로로 부적합(TS Worker에서만) |
| G10 | ZITADEL v3부터 **PostgreSQL 전용**, OpenID Certified·Passkey(2차), 최소 1 vCPU·1 GB(2차). Keycloak은 JVM 기본 메모리 약 1.25 GB+(2차) | [Authgear 비교](https://www.authgear.com/post/keycloak-vs-zitadel)(2차), [ZITADEL 최소 사양](https://help.zitadel.com/what-are-zitadel-minimum-self-hosted-specs) | 경량·PG 일원화 측면에서 ZITADEL 우위 |
| G11 | NCP Cloud DB for PostgreSQL: pgvector 설치 가능. **Rocky 8.10 OS(2024-10-17~) 기반 신규 클러스터는 데이터 저장 암호화 미제공** | [NCP 확장 관리](https://guide.ncloud-docs.com/docs/en/clouddbforpostgresql-postgresqlextension), [NCP 서버 가이드](https://guide.ncloud-docs.com/docs/en/clouddbforpostgresql-postgresqlserver) | 저장 암호화(SEC 기준) 미충족 → 현재 비권고 |
| G12 | Supabase 서울 리전 = AWS ap-northeast-2. PlanetScale Postgres GCP 서울(beta). Neon 서울 계획 미확인 | [Supabase regions](https://supabase.com/docs/guides/platform/regions), [PlanetScale changelog](https://planetscale.com/changelog/gcp-asia-northeast3-region) | Supabase는 AWS 인프라(D-026 해석 필요), PlanetScale은 beta |

## 2. D-006 — 관리형 PostgreSQL·KMS

| 기준(우선순위 순) | **GCP Cloud SQL 서울 (권고)** | Azure PG Flexible 한국 중부 | NCP Cloud DB for PG | 서버리스(Supabase·PlanetScale) |
|---|---|---|---|---|
| 보안: 고정 IP 없는 클라이언트(Containers)의 DB 보호 | **커넥터 강제 + IAM 인증 mTLS**(G1) | 사설 액세스(VNet) 또는 방화벽 IP 허용 → Containers에 부적합(확인 필요) | VPC 사설·ACG IP 허용 → 부적합 | 제품별, 대개 공개 + 비밀번호 |
| 보안: 저장 암호화·CMEK | CMEK(Cloud KMS) | CMK(Key Vault) | **신규 클러스터 저장 암호화 미제공**(G11) | 확인 필요 |
| 안정성: HA·PITR | 지원 | 지원 | 지원 | 제품별 |
| 국내 데이터 상주 | 서울 | 한국 중부 | 국내 | Supabase 서울(AWS), PlanetScale 서울(beta) |
| pgvector | 0.8.1(G3) | 확인 필요 | 지원(G11) | 지원 |
| AWS 이전 경로 | 표준 PG → RDS(논리 복제·DMS) | 동일 | 동일 | 동일 |
| 고정비(최소, 인스턴스당) | 약 US$33(공유)~51(전용)(2차) | 확인 필요 | 확인 필요 | 낮음 |

**권고 구성**
| 단계 | 구성 |
|---|---|
| Phase 2~4(초대) | Cloud SQL Enterprise, 서울, 인스턴스 2개: `main`(서비스별 DB·계정 분리 — ADR-0003 §2, `identity_idp` 포함), `vault`. 전용 코어 1 vCPU, SSD 10~20GB, 자동 백업 + PITR, **커넥터 강제 ON, 허용 네트워크 0개, 사설 IP 없음**, CMEK, `cloudsql.iam_authentication=on` |
| 공개 Beta 전 | `main`·`vault` HA(지역 내 다중 영역) |
| 읽기 복제본 필요 시 | 커넥터 강제와 충돌(G1) → 그 시점에 사설 연결(PSC/VPC) 또는 AWS 이전(ADR-0007 이전 트리거) 재평가 |

**Cloud KMS 키**: `dk-vault-kek`(vault 봉투 암호화 KEK, 자동 회전 연 1회), `dk-sql-main`·`dk-sql-vault`(CMEK). 서울 키링. 보호 수준은 HSM 우선(서울 제공 확인 필요, 미제공 시 SOFTWARE + Owner 확인).

## 3. D-024 — Cloudflare Containers → Cloud SQL

```
[Cloudflare Container: Rust service]
   ├─ app ──TCP localhost:5432──▶ cloud-sql-proxy (사이드카, 동일 컨테이너)
   │                                  │ ① GCP 단기 토큰(WIF, §4)으로 Cloud SQL Admin API에서 임시 클라이언트 인증서 발급
   │                                  └─ ② mTLS(TLS 1.3) ─ 공개 IP:3307 ─▶ Cloud SQL(서울, 커넥터 강제)
   └─ DB 계정: 서비스별 계정 + 비밀번호(또는 IAM DB 인증) — 2차 인증 요소
```
| 통제 | 내용 |
|---|---|
| 네트워크 노출 | 공개 IP지만 **허용 네트워크 0개 + 커넥터 강제** → 일반 PostgreSQL 클라이언트(5432)는 연결 불가. 3307 커넥터 경로는 Cloud SQL Admin API의 IAM 인가(`cloudsql.instances.connect`)를 통과해야 함 |
| 인증 2요소 | (1) GCP IAM(WIF 단기 토큰) (2) DB 계정 자격 증명. 서비스별 GCP 주체·DB 계정 분리 → 한 서비스 침해가 다른 DB로 번지지 않음(ADR-0003 SEC-18) |
| 사이드카 공급망 | `cloud-sql-proxy` 정확 버전 + SHA-256 검증(gitleaks·cargo-deny와 같은 방식, ADR-0013), 이미지 스캔 대상 |
| 장애 | 프록시 비정상 종료 시 컨테이너 헬스체크 실패 → 재시작. 연결 풀은 앱(sqlx) 측 |
| 대안(Q1 실패 시) | (a) Cloud SQL 사설 IP + Cloudflare Tunnel(GCE 소형 VM에 `cloudflared`) — Containers에서 Tunnel 접근 방법 **확인 필요**(AP-004 F2), (b) DB 사용 서비스를 Cloud Run 서울로 이전(같은 OCI 이미지 — ADR-0007 §4 "같은 이미지" 원칙). **DB 직접 공개(허용 네트워크 0.0.0.0/0)는 어떤 경우에도 기본안 아님** |

## 4. Containers의 GCP 자격 증명

| 안 | 구성 | 보안 | 판정 |
|---|---|---|---|
| C1 | 서비스 계정 키(JSON)를 Cloudflare 시크릿 → 컨테이너 환경 변수 | 장기 키가 컨테이너 메모리·환경에 존재. 컨테이너 침해 = 키 유출 | 비권고(Q1 실패 시 임시, 90일 회전) |
| **C2 (권고)** | **WIF + JWKS 업로드**(G8). Gateway Worker(또는 컨테이너 시작 훅)가 Worker 시크릿의 서명 키로 서비스별 JWT 발급(`iss=https://dokyeong.internal/wif`, `sub=svc:<name>`, `aud=<WIF provider>`, 수명 ≤ 10분) → 컨테이너가 STS 교환 → 서비스 계정 가장(impersonation) | 컨테이너에는 **단기 토큰만**. 장기 비밀(서명 키)은 Worker 시크릿에 1개 — 컨테이너 침해 시 피해는 토큰 수명으로 제한. WIF 속성 조건으로 `sub`별 서비스 계정 매핑 고정 | **권고** — Auth Proxy가 WIF 자격 증명 구성(external_account)을 받는지 **확인 필요**(Q1) |
| C3 | 진정한 무비밀(플랫폼 워크로드 ID) | 최상 | Cloudflare 미제공(AP-004 F5) |

C2의 잔여 위험(서명 키 유출 = 모든 서비스 가장 가능)을 줄이는 규칙: 서명 키 Ed25519, 90일 회전(JWKS에 신·구 키 공존), WIF 속성 조건으로 허용 `sub` 목록 고정, **token-vault와 IdP 주체는 이 풀에 매핑하지 않음**(§5·§6에서 Cloud Run 연결 서비스 계정 사용), Cloud Audit Logs 경보(비정상 시간·비정상 주체).

## 5. D-018 — token-vault 위치

| 안 | 구성 | 정적 비밀 | 판정 |
|---|---|---|---|
| V1 | Cloudflare Containers + C2 | Worker 서명 키(간접) | 차선 |
| **V2 (권고)** | **Cloud Run 서울 + 연결된 서비스 계정**: KMS(`dk-vault-kek`)·Cloud SQL `vault`(Cloud Run 내장 Cloud SQL 연결, 커넥터 강제 호환) 접근 | **0개** | **권고** — KEK 접근 주체가 Cloudflare 측 비밀과 무관 |

- 호출 경로: Cloudflare Containers(sync-worker 등) → HTTPS → Cloud Run vault. 인증 = 서비스 토큰(SEC-16, `aud=token-vault`, 짧은 수명) + vault 내부 허용 목록·`user_id` 일치(SEC-23). Cloud Run ingress는 공개(앱 계층 인증) — Cloud Run IAM 호출자 인증을 추가하려면 호출자에 GCP 신원이 필요(C2 재사용, 선택).
- 비용: 최소 인스턴스 0(콜드 스타트 허용 — 동기화 작업 경로) 기준 소액, 정확한 값 **확인 필요**.
- AWS 이전: 같은 OCI 이미지 → ECS(AP-004 K4) 전환, KEK는 `KeyProvider` 포트 교체 + DEK 재래핑(ADR-0004 §5).

## 6. D-007 — IdP (OIDC, 국내 보관 또는 자체 호스팅)

| 기준(ADR-0004 §4 순) | **ZITADEL 자체 운영 (권고)** | Keycloak 자체 운영 | GCP Identity Platform | ZITADEL Cloud·Auth0 |
|---|---|---|---|---|
| OIDC 표준·인증 | OpenID Certified(2차, **확인 필요**) | 성숙(SAML 포함) | OIDC | OIDC |
| Passkey·MFA | 지원(G10) | 지원 | 확인 필요 | 지원 |
| 데이터 보관 | **서울 Cloud SQL**(자체 DB) | 서울(자체 DB) | 리전 선택 여부 **확인 필요** | 한국 리전 없음(AP-004 F13·F14) |
| 커스텀 도메인 | 자체(`auth.<도메인>`) | 자체 | 지원 | 지원 |
| 이식성(사용자 내보내기) | **완전**(자체 DB) | 완전 | 제한 확인 필요 | 제한 |
| 운영 부담 | 중(Go 단일 바이너리, PG 전용) | 중상(JVM 메모리·튜닝) | 최소 | 최소 |
| 자원(최소) | 1 vCPU·1 GB(2차) | 2 GB 권장(2차) | — | — |
| AWS 이전 | 같은 이미지 → ECS, DB → RDS | 동일 | 재연동 필요 | — |

**권고 구성**: ZITADEL을 Cloud Run 서울(최소 인스턴스 1 — 로그인 지연 방지, 비용 **확인 필요**)에 배치, DB = Cloud SQL `main`의 `identity_idp` 전용 DB·계정, 마스터 키는 Secret Manager(Cloud Run 연결 서비스 계정만 접근). 비밀번호 미사용(Passkey + Google/GitHub 소셜), 호스트명 `auth.<도메인>` = Passkey RP ID(AP-004 §6 원칙 유지), 이미지 digest 고정 + Renovate. 애플리케이션은 표준 OIDC만 사용(ADR-0004 §1).
- 자체 운영의 대가: **보안 패치 책임**. 완화: 보안 권고 감시(Renovate `vulnerabilityAlerts`), 패치 SLO(Critical 72시간), 관리 콘솔은 Cloudflare Access 뒤(SEC-12).
- Keycloak을 고를 조건: 기업 고객 SAML 연동이 Phase 5 전에 필수가 되면(ZITADEL도 SAML 지원 — 깊이 비교는 Q3에서).

## 7. 통합 배치도 (현재 Phase)

| 구성요소 | 위치 | 비고 |
|---|---|---|
| 정적 웹, Gateway Worker(BFF, D-017), Access, WAF | Cloudflare | D-001c |
| 업무 Rust 서비스(identity·audit·connector·sync·ontology·search·assistant) | **Cloudflare Containers** | DB는 Auth Proxy + C2 |
| token-vault | **Cloud Run 서울** | V2 |
| IdP(ZITADEL) | **Cloud Run 서울** | §6 |
| PostgreSQL ×2, KMS, Secret Manager | **GCP 서울** | §2 |
| 큐 | Cloudflare Queues(ADR-0007) | 변경 없음 |

ADR-0007 §4 이전 대응표의 "DB: 관리형 PostgreSQL(D-006)", "키: (D-006)"를 이 안이 채택되면 "Cloud SQL / Cloud KMS → (이전 시) RDS / AWS KMS"로 개정한다.

## 8. 비용 개략 (월, USD, 2026-12-13, 초기)

| 항목 | 추정 | 근거 |
|---|---|---|
| Cloud SQL 전용 코어 1 vCPU ×2, 단일 영역 | 약 100(지역 미상 기준) | G5(2차) — **서울 단가 확인 필요** |
| Cloud SQL 스토리지·백업 | 약 5 | 확인 필요 |
| Cloud KMS 키 3개 + 연산 | 약 1~5 | G6 |
| Cloud Run(vault 최소 0, IdP 최소 1) | **확인 필요** | — |
| Secret Manager, 네트워크 egress | **확인 필요** | — |

→ 확인된 항목만 약 US$105~110/월 + 미확인. 공유 코어(`db-g1-small`)로 시작하면 약 US$70대(2차)지만 SLA 대상 아님(확인 필요) — 초대 단계 한정 허용 여부는 Owner 판단. **PM의 GCP 요금 계산기 견적이 D-006 답변 선행 조건**(HP-023 대체).

## 9. PoC 계획 (Owner 승인 후, GCP 유료 리소스 — D-027 선행)

| ID | 목적 | 통과 기준 |
|---|---|---|
| Q1 | Containers → Cloud SQL(Auth Proxy 사이드카, 커넥터 강제, C2 WIF) | (1) 일반 `psql` 공개 IP 직접 연결 **거부 확인**, (2) 컨테이너에서 sqlx 연결 성공, (3) 컨테이너에 장기 키 없음, (4) 토큰 만료 후 자동 갱신, (5) 서울 왕복 p95 기록 |
| Q2 | Cloud Run vault → KMS·Cloud SQL(무비밀), Containers → vault 서비스 토큰 인증 | 정적 키 0개, 비인가 호출 거부, KMS 감사 로그 기록 |
| Q3 | ZITADEL on Cloud Run + Cloud SQL, Passkey(`auth.<도메인>`), Gateway OIDC 연동 | Discovery·JWKS·PKCE 흐름, Passkey 등록·로그인, 사용자 내보내기 |

PoC 리소스는 종료 후 삭제하고 측정값을 이 문서 §12에 기록.

## 10. DUET 등록 문안 (PO 등록, D-026 조건)

**D-006 (재제안)** · Phase 2 전 · 근거 AP-005 §2
> 권고: **Google Cloud SQL PostgreSQL(서울) 2개 + Cloud KMS(서울)**, 초대 단계 단일 영역 + PITR, 공개 Beta 전 HA. 국내 데이터 상주. 개략 약 US$105/월 + 미확인(PM 견적 필요). NCP는 신규 클러스터 저장 암호화 미제공으로 비권고. — 답변 예: "GCP 권고대로, 견적 후 확정" / "국내 CSP 우선" / "보류"

**D-007 (재제안)** · Phase 2 전 · 선행 D-003 · 근거 AP-005 §6
> 권고: **ZITADEL 자체 운영(Cloud Run 서울, DB 서울)** — 사용자 식별 데이터 국내 보관·완전 이식성. 대가는 보안 패치 운영. 대안 Keycloak. — 답변 예: "ZITADEL PoC" / "Keycloak"

**D-018 (재제안)** · Phase 3 전 · 근거 AP-005 §5
> 권고: **token-vault를 Cloud Run 서울(연결 서비스 계정)에 배치** — KMS 접근에 정적 키 0개. — 답변 예: "V2로" / "V1(Containers 유지)"

**D-024 (재제안)** · Phase 2 전 · 근거 AP-005 §3·§4
> 권고: **Cloud SQL 커넥터 강제 + Auth Proxy 사이드카 + WIF 단기 토큰**으로 업무 서비스는 Cloudflare Containers 유지(D-001c 유지). PoC Q1 실패 시 Tunnel 또는 Cloud Run 배치로 전환, DB 직접 공개는 하지 않음. — 답변 예: "Q1 PoC 승인"

**D-027 (신규)** · D-006 답변과 함께 · 정지 조건(외부 서비스 가입·유료)
> GCP 조직·결제 계정 개설 및 PoC(Q1~Q3) 예산 승인. 권고: 프로젝트 2개(`dk-poc`, `dk-prod`), 예산 경보(월 한도) 설정, Owner 계정 2단계 인증. 에이전트에 GCP 자격 증명을 주지 않음(PoC 실행 방식은 승인 후 브리프).

## 11. 리스크
| 리스크 | 영향 | 완화 |
|---|---|---|
| 커넥터 강제의 Cloud SQL 원문 미확인(G1은 AlloyDB 문서 일부) | D-024 해법 전제 | Q1 첫 항목으로 확인, 실패 시 §3 대안 |
| Worker 서명 키 유출(C2) | 업무 서비스 가장 | 키 회전·속성 조건·vault/IdP 분리·감사 경보 |
| 운영 대상 3곳(Cloudflare·GCP·코드 저장소) | 운영 복잡도 | 같은 OCI 이미지, OpenTelemetry 공통, 배포 job만 분기(ADR-0013 확장) |
| 자체 운영 IdP 패치 지연 | 인증 취약점 | 패치 SLO, Renovate 보안 경보, 관리 콘솔 Access 보호 |
| Cloudflare ↔ GCP 서울 왕복 지연 | 응답 SLO | Q1·Q2 p95 측정, BFF 집계로 호출 수 최소화 |

## 12. 변경 이력
| 일자 | 내용 |
|---|---|
| 2026-12-13 | 신규(Architect, HP-026, D-026 반영). AP-004의 AWS 권고 보류·대체 |
