# AP-004 데이터·키·IdP 제공자 선택과 Cloudflare ↔ AWS 연결 경로 (D-006 · D-007 · D-018 보강)

> ⚠ **보류(2026-12-13, D-026 "AWS는 차후 단계")** — 현재 Phase 권고는 [AP-005](AP-005-non-aws-data-identity.md). 이 문서는 AWS 이전 시점의 기준안으로 보존한다.
>
> Architect agent, 2026-12-13. 상태: **제안(Proposed)** — Owner 결정 전까지 어떤 리소스도 생성하지 않는다(CLAUDE.md §3 정지 조건: 유료 리소스·외부 서비스 가입).
> 대체: `docs/architecture/briefs/RUN-03-constraints.md`의 "D-006 보강"·"D-007 보강" 문안은 이 문서 §6으로 대체한다.
> 근거 ADR: [0003](../../adr/0003-data-storage.md) §5·§7, [0004](../../adr/0004-auth-and-token-security.md) §3.2·§4·§6, [0007](../../adr/0007-runtime-platform.md) §4 이전 트리거 4·§5.
> 모든 가격·기능은 **2026-12-13 웹 조회** 기준이다. 2차 출처 수치는 "(2차)"로, 확인하지 못한 값은 **확인 필요**로 표시했다.

## 0. 결론

| # | 주제 | Architect 권고 | 확신도 |
|---|---|---|---|
| 1 | **D-006 DB** | **Amazon RDS for PostgreSQL 17, 서울(ap-northeast-2)**. 클러스터 2개(공용 1 + `vault` 전용 1, ADR-0003 §1). Phase 2~4(초대 기반)는 **Single-AZ + 자동 백업·PITR**, 공개 Beta(Phase 5) 또는 SLO 미달 시 **Multi-AZ 전환** | 중상 — 엔진·제공자는 근거 충분, 인스턴스 규격·요금은 확인 필요 |
| 2 | **D-006 KMS** | **AWS KMS**(고객 관리형 대칭 키). vault KEK 1개 + RDS 암호화 키 클러스터별 1개 | 상 |
| 3 | **D-018 token-vault 위치** | **Phase 3부터 token-vault만 AWS(서울, ECS Fargate + IAM 태스크 역할)에 배치**. Cloudflare에 정적 AWS 키를 두지 않는다 | 중상 — §3의 근거로 ADR-0007 이전 트리거 4에 해당한다고 판단 |
| 4 | **신규 D-024 DB 연결 경로** | Containers → RDS 사설 연결을 **PoC P1로 확인**한 뒤 결정. 실패하면 RDS를 인터넷에 공개하지 않고, **DB를 쓰는 Rust 서비스도 AWS로 배치**(Cloudflare는 엣지·정적·Gateway 유지) | 중 — 공식 문서에 Containers의 비-HTTP(TCP) 사설 연결 방법이 없음 |
| 5 | **D-007 IdP** | **Amazon Cognito user pool(Essentials 플랜, 서울)** + IdP 중립 호스트명 **`auth.<도메인>`**(커스텀 도메인 = Passkey RP ID) | 중 — Passkey 이식성과 법률 검토가 남음 |

**핵심 판단:** 보안 > 안정성 우선순위(architect.md)에 따라, Cloudflare에 **장기 AWS 자격 증명을 두는 구성**과 **인터넷에 공개된 DB 엔드포인트**는 기본안으로 채택하지 않는다. 이 원칙을 지키면 token-vault(및 PoC 결과에 따라 DB 사용 서비스)는 AWS 쪽에 둘 수밖에 없다. 이는 D-001c "Cloudflare 우선"을 **엣지·정적·Gateway는 Cloudflare, 데이터 평면은 AWS 서울**로 구체화하는 것이며, Owner 결정이 필요하다.

## 1. 확인한 사실 (2026-12-13)

| # | 사실 | 출처 | 영향 |
|---|---|---|---|
| F1 | Containers의 **outbound Worker**는 컨테이너의 HTTP(S) 요청을 가로채 Worker 바인딩·시크릿으로 처리 가능. 시크릿은 컨테이너 밖(Worker 런타임)에 둔다. HTTPS 가로채기는 컨테이너가 Cloudflare 발급 CA를 신뢰해야 함 | [Containers outbound traffic](https://developers.cloudflare.com/containers/platform-details/outbound-traffic), [Changelog 2026-04-13](https://developers.cloudflare.com/changelog/post/2026-04-13-sandbox-outbound-workers-tls-auth/), [Container API](https://developers.cloudflare.com/containers/api/durable-object-container/) | KMS 등 HTTP API는 "Worker가 서명, 컨테이너는 키를 모름" 구성이 가능 |
| F2 | outbound 가로채기는 **HTTP 기준**으로 문서화됨. PostgreSQL 같은 **원시 TCP를 사설망으로 보내는 방법은 Containers 문서에서 찾지 못함** | 위 문서, [Container class](https://developers.cloudflare.com/containers/reference/container-class/) | **확인 필요** → PoC P1 |
| F3 | **Workers VPC**: Cloudflare Tunnel로 AWS 등 사설망 서비스에 Worker가 접근. VPC Network 바인딩은 TCP `connect()` 지원, **public beta** | [Workers VPC](https://developers.cloudflare.com/workers-vpc/), [Changelog](https://developers.cloudflare.com/changelog/product/workers-vpc/), [블로그](https://blog.cloudflare.com/workers-vpc-open-beta/) | Worker → 사설 RDS·vault는 가능. Containers에서 쓸 수 있는지는 확인 필요 |
| F4 | Containers 고정 egress IP: 공식 문서에서 **찾지 못함** | — | IP 허용 목록 기반 RDS 보호 불가 가정 |
| F5 | Cloudflare가 AWS가 신뢰할 수 있는 **워크로드 OIDC 토큰**을 발급한다는 문서를 찾지 못함. AWS의 outbound federation(`GetWebIdentityToken`)은 AWS → 외부 방향이며, 같은 파티션 `AssumeRoleWithWebIdentity`에는 쓰지 않음 | [AWS outbound federation](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_providers_outbound_getting_started.html) | Cloudflare에서 무비밀(secretless) AWS 접근 경로 없음 — **확인 필요**(PoC P2에서 재확인) |
| F6 | IAM Roles Anywhere: 추가 요금 없음, Private CA 요금 별도. CRL은 수동 업로드 | [IAM Roles Anywhere 발표](https://aws.amazon.com/about-aws/whats-new/2022/07/aws-identity-access-management-iam-roles-anywhere-workloads-outside-aws), [배포 계획](https://aws.amazon.com/blogs/security/planning-for-your-iam-roles-anywhere-deployment) | 인증서 개인키가 결국 Cloudflare 시크릿에 장기 보관됨 → 정적 키 대비 이득 작음 |
| F7 | RDS for PostgreSQL **pgvector 0.8.0**: PostgreSQL 17.1+ 등에서 지원, "해당 모든 리전" | [AWS 발표 2024-11](https://aws.amazon.com/about-aws/whats-new/2024/11/amazon-rds-for-postgresql-pgvector-080) | ADR-0003 §3.3 `hnsw.iterative_scan` 조건 충족. 서울 리전 실제 버전은 `describe-db-engine-versions`로 **확인 필요** |
| F8 | AWS KMS: 키당 **US$1/월**, 요청 **US$0.03/1만 건**, 무료 2만 건/월 | [KMS pricing](https://aws.amazon.com/kms/pricing/) | 초기 키 비용 월 US$3 내외 |
| F9 | Cognito **Essentials**: MAU 1만 명 무료(계정·조직 단위, 기한 없음). Passkey는 Essentials 이상. 이메일은 SES 별도 과금 | [Cognito pricing](https://aws.amazon.com/cognito/pricing/), [Feature plans](https://docs.aws.amazon.com/cognito/latest/developerguide/cognito-sign-in-feature-plans.html) | 초기 IdP 비용 ≈ 0 |
| F10 | Cognito Passkey **RP ID**: 커스텀 도메인이 있으면 RP ID는 커스텀 도메인만 가능 | [WebAuthnConfigurationType](https://docs.aws.amazon.com/cognito-user-identity-pools/latest/APIReference/API_WebAuthnConfigurationType.html), [도메인 구성](https://docs.aws.amazon.com/cognito/latest/developerguide/cognito-user-pools-assign-domain.html) | RP ID를 IdP 중립 호스트명(`auth.<도메인>`)으로 고정하면 IdP 교체 시 같은 호스트명을 이어받아 Passkey 재등록을 피할 여지 — **확인 필요**(교체 대상 IdP가 같은 RP ID로 기존 자격 증명을 검증할 수 있어야 하며, 공개키 내보내기 가능 여부 미확인) |
| F11 | Cognito: 2026-07 **비밀번호 해시 가져오기(import)** 지원. **내보내기(export)는 속성만**(해시·MFA 키 미포함 — 2차) | [AWS 발표 2026-07](https://aws.amazon.com/about-aws/whats-new/2026/07/amazon-cognito-password-hash-import/), [WorkOS 이전 가이드](https://workos.com/docs/migrate/aws-cognito.md)(2차) | 비밀번호를 쓰지 않는 구성(Passkey + 소셜)이면 잠금 효과가 작음 |
| F12 | Cognito 커스텀 도메인은 **us-east-1 ACM 인증서** 필요 | [AWS Builder Center](https://builder.aws.com/content/3KlTXfJhkIuYFkyPkM2P16amtXC/sign-in-for-10000-users-at-dollar0-with-amazon-cognito)(2차) | **확인 필요** — 설정 절차에 반영 |
| F13 | Zitadel Cloud 데이터 리전: 미국·EU·스위스·호주(한국 없음). Passkey는 도메인 종속 → 커스텀 도메인 선결정 권고 | [Zitadel data location](https://help.zitadel.com/where-is-zitadel-cloud-data-stored), [custom domains](https://help.zitadel.com/custom-domains), [pricing](https://zitadel.com/pricing/detail) | 국외 보관 → 개인정보 국외 이전 고지·동의 필요 여부 **확인 필요(법률)** |
| F14 | Auth0 public cloud 리전: US·UK·EU·AU·JP·CA(한국 없음). 한국은 Private Cloud(2024년 자료) | [Auth0 cloud](https://auth0.com/cloud), [엔드포인트](https://auth0.com/docs/troubleshoot/customer-support/operational-policies/public-cloud-service-endpoints) | 서울 보관 요건 시 고비용 플랜 |
| F15 | RDS `db.t4g.micro` PostgreSQL 서울 on-demand 약 **US$18/월**(2차). us-east-1 기준 `db.t4g.small` US$0.032/h, gp3 US$0.115/GB-월(2차) | [bytebase dbcost](https://www.bytebase.com/dbcost/rds/instance/db.t4g.micro/)(2차), [infratally](https://infratally.com/articles/aws-rds-pricing-explained-2026/)(2차) | 견적은 **AWS 요금 계산기로 확인 필요**(PM 견적 항목) |

## 2. D-006 — DB·KMS 제공자

### 2.1 선택지 비교

| 기준(우선순위 순) | **AWS RDS PostgreSQL 서울 (권고)** | GCP Cloud SQL 서울 | 서버리스 PG(Neon·Supabase 등) |
|---|---|---|---|
| 보안: KMS 동일 제공자, IAM 기반 접근 | AWS KMS·IAM DB 인증·VPC 사설 배치 | Cloud KMS | 별도 KMS 필요 |
| 안정성: HA·PITR 성숙도 | Multi-AZ·PITR(최대 35일) | HA·PITR | 제품별 상이 |
| 확장성: AWS 이전 경로(D-001c) | **동일 제공자 — 데이터 이동 없음** | 이전 시 마이그레이션 | 이전 시 마이그레이션 |
| pgvector 0.8 | 지원(F7, 서울 버전 확인 필요) | 확인 필요 | 확인 필요 |
| 서울 리전 | 있음 | 있음 | 확인 필요 |
| 고정비(최소 구성) | 약 US$18/월/인스턴스(2차) | 확인 필요 | 낮음(무료 등급 존재 가능, 확인 필요) |

### 2.2 단계별 구성 (권고)

| 단계 | 구성 | 전환 트리거 |
|---|---|---|
| Phase 2~4 (초대 기반, 개인 데이터 소량) | 클러스터 2개 Single-AZ: `main`(identity·audit·connector·sync·ontology·search·assistant DB 분리), `vault`. `db.t4g.micro`~`small`, gp3 20GB, 자동 백업 7일 + PITR, 스토리지 암호화(KMS 고객 관리형 키), `rds.force_ssl=1`, 퍼블릭 액세스 **끔** | — |
| Phase 5 (공개 Beta) 이전 | `main`·`vault` **Multi-AZ** | 공개 Beta 착수, 또는 가용성 SLO 미달, 또는 RPO/RTO 요구 확정 |
| 이후 | 읽기 복제본·Aurora 검토 | ADR-0007 이전 트리거 1·3 |

Single-AZ로 시작하는 근거: 초대 기반 단계의 가용성 요구보다 비용 절감이 크고, PITR로 데이터 손실 위험은 분 단위로 제한된다. **보안 통제는 단계와 관계없이 동일 수준으로 둔다**(사설 배치·암호화·TLS·RLS).

### 2.3 KMS 키 구성

| 키 | 용도 | 접근 주체 |
|---|---|---|
| `alias/dk-vault-kek` | token-vault 봉투 암호화 KEK(ADR-0004 §3.1), 자동 연 1회 회전 | vault 태스크 역할만 `GenerateDataKey`·`Decrypt` |
| `alias/dk-rds-main` | `main` 저장 데이터 암호화 | RDS 서비스 |
| `alias/dk-rds-vault` | `vault` 저장 데이터 암호화 | RDS 서비스 |

키 정책은 키별로 분리하고, 사람 계정은 관리 권한만 갖고 암·복호화 권한은 갖지 않는다(CloudTrail 감사).

## 3. D-018 — Cloudflare에서 AWS KMS 접근 방법

| 안 | 구성 | 보안 | 운영·비용 | 판정 |
|---|---|---|---|---|
| K1 | IAM 사용자 장기 액세스 키를 Cloudflare Secret에 보관. outbound Worker가 SigV4 서명(F1) → 컨테이너는 키를 모름 | 장기 키 존재. 유출 시 회전 전까지 KEK 사용 가능. 최소 권한 + 90일 회전 + 이상 탐지로 완화 | 저 | 차선 |
| K2 | IAM Roles Anywhere + X.509 인증서(F6) | 인증서 개인키가 Cloudflare에 장기 보관 → K1과 위험 동급, CA·CRL 운영 추가 | 중(Private CA 요금) | 비권고 |
| K3 | Cloudflare가 워크로드 OIDC를 발급하면 `AssumeRoleWithWebIdentity` | 무비밀 | 저 | **현재 불가**(F5, 확인 필요) |
| **K4 (권고)** | **token-vault를 AWS 서울 ECS Fargate에 배치, IAM 태스크 역할로 KMS 접근.** vault는 사설 서브넷, 인바운드는 `cloudflared` Tunnel(아웃바운드 전용 연결)로만 받고, 호출자는 Workers VPC 서비스 바인딩(F3) 또는 Cloudflare Access 서비스 토큰 + mTLS로 인증 | **정적 AWS 키 0개.** vault와 vault DB가 같은 VPC 사설망 → DB 공개 불필요 | 중: Fargate 태스크 + `cloudflared` 실행 위치 비용(**확인 필요**), 배포 대상 2곳 | **권고** |

- K4는 ADR-0007 §4 이전 트리거 4("Cloudflare에 없는 기능: 워크로드 ID 페더레이션")에 해당하며, ADR-0004 §3.2 리스크 메모의 대안을 기본안으로 올리는 것이다.
- Rust 바이너리·OCI 이미지는 동일(ADR-0007 §4 표의 "ECS 또는 EKS(같은 이미지)"). 코드 변경 없이 배포 설정만 달라진다(AP-002 §3.4 원칙).
- 서비스 간 인증(SEC-16)은 그대로 적용하고, Tunnel 구간은 Cloudflare 측 정책으로 vault 호스트명에 대한 접근을 서비스 토큰으로 한정한다(세부는 Phase 3 설계).

## 4. 신규 결정 후보 D-024 — Containers → RDS 연결 경로

F2·F4 때문에 Cloudflare Containers의 Rust 서비스가 **인터넷에 공개되지 않은** RDS에 접속하는 방법이 문서로 확인되지 않는다.

| 안 | 구성 | 보안 | 판정 |
|---|---|---|---|
| N1 | RDS 퍼블릭 엔드포인트 + `0.0.0.0/0` 허용(고정 IP 없음) + TLS `verify-full` + IAM DB 인증 또는 SCRAM | DB 포트가 인터넷에 노출. 인증 우회 취약점·무차별 대입 표면 | **비권고** |
| N2 | 컨테이너 안에서 `cloudflared`(WARP/Tunnel 클라이언트)로 사설망 접속 | 사설 연결 유지. 컨테이너 권한·성숙도 **확인 필요** | PoC P1 후보 a |
| N3 | Workers VPC 바인딩을 Containers의 DB 연결에 사용(F3) | 사설 연결 유지 | PoC P1 후보 b(문서상 Worker 전용) |
| **N4 (P1 실패 시 권고)** | DB를 쓰는 Rust 서비스(identity·audit·connector·sync·ontology·search·assistant)를 **AWS 서울 ECS Fargate**에 배치, RDS는 사설 서브넷. Cloudflare는 정적 웹·Gateway Worker(BFF, D-017)·Access·WAF 유지, Gateway → AWS는 Workers VPC/Tunnel | 사설 연결, 정적 키 0 | 권고 fallback |

**결정 규칙(제안):** PoC P1에서 N2 또는 N3가 §5 기준을 통과하면 ADR-0007 현행(서비스는 Containers) 유지. 통과하지 못하면 N4로 전환하고 Architect가 ADR-0007 개정안을 작성한다. **N1은 어떤 경우에도 기본안으로 쓰지 않는다.**

N4의 결과: Cloudflare 고정 인스턴스·오토스케일링 부재 리스크(ADR-0007 §2)가 해소되는 대신, AWS 컴퓨트 고정비와 배포 대상 2곳의 운영 부담이 생긴다. CI/CD(ADR-0013)에 AWS 배포 job과 OIDC 연동(GitLab → AWS, 무비밀)을 추가해야 한다 — GitLab의 AWS OIDC 연동 가능 여부는 **확인 필요**.

## 5. PoC 계획 (Owner 승인 후, 유료 리소스 사용)

| ID | 목적 | 통과 기준 | 소요 리소스 |
|---|---|---|---|
| P1 | Containers → 사설 RDS 연결(N2·N3) | (1) RDS 퍼블릭 액세스 끔 상태에서 Rust `sqlx` 연결 성공, (2) TLS `verify-full`, (3) 서울 왕복 지연 p95 측정·기록, (4) 컨테이너 재시작 후 자동 재연결 | RDS micro 1개(시간 단위), VPC, `cloudflared` 실행 위치 |
| P2 | K4: Fargate vault → KMS(태스크 역할), Worker → vault(Tunnel + 서비스 인증) | 정적 AWS 키 0개, 비인가 호출 거부, CloudTrail에 KMS 호출 기록 | Fargate 태스크 1개, KMS 키 1개 |
| P3 | Cognito Essentials Passkey + `auth.<도메인>` 커스텀 도메인 | RP ID = 커스텀 도메인, OIDC 발견 문서·JWKS로 Gateway 연동(ADR-0004 §2), 사용자 속성 내보내기 확인 | user pool 1개(무료 등급), ACM 인증서, 도메인(D-003 선행) |

PoC 리소스는 종료 즉시 삭제하고 비용·측정값을 이 문서 §8에 기록한다.

## 6. D-007 — IdP

### 6.1 비교 (ADR-0004 §4 기준 순서)

| 기준 | **Cognito Essentials (권고)** | Zitadel Cloud | Auth0 | Keycloak(자체 운영) |
|---|---|---|---|---|
| OIDC 표준·인증 이력 | 표준 OIDC | 표준 OIDC | 표준 OIDC | 표준 OIDC·SAML |
| Passkey·MFA | Essentials 이상(F9) | 지원(도메인 종속, F13) | 지원 | 지원 |
| 데이터 보관 위치 | **서울 리전 user pool** | 한국 없음(F13) | public은 한국 없음(F14) | 자체 선택(서울) |
| 커스텀 도메인 | 지원(us-east-1 ACM 필요 — 확인 필요) | 지원 | 지원 | 자체 |
| 사용자 데이터 이식성 | 속성만 내보내기(F11) | 확인 필요 | 확인 필요 | 완전 |
| 운영 부담 | 최소(관리형) | 최소 | 최소 | **높음**(JVM 패치·HA 직접 운영) |
| 비용(초기) | MAU 1만 무료(F9) | Pro US$100/월 등(F13, 지표 상충 — 확인 필요) | 확인 필요 | 컴퓨트 + DB |
| AWS 이전 경로 정합 | 상 | 중 | 중 | 중 |

### 6.2 권고 구성
- user pool: 서울 리전, Essentials, **비밀번호 미사용**(Passkey + Google/GitHub 소셜 로그인) → 해시 내보내기 제한(F11)의 영향 최소화.
- 호스트명: `auth.<도메인>` 고정(IdP 이름을 넣지 않음). Passkey RP ID = 이 호스트명(F10). D-003 도메인 확정이 선행 조건.
- 애플리케이션은 표준 OIDC(Discovery·JWKS·표준 클레임)만 사용하고, Cognito 전용 API는 identity 서비스의 어댑터에 격리한다(ADR-0004 §1).
- 법률: 서울 보관이라도 개인정보 처리 위탁(AWS) 고지 등 **확인 필요**(ROADMAP R3).

## 7. 비용 개략 (월, USD, 2026-12-13, 초기 단계)

| 항목 | 수량 | 추정 | 근거 |
|---|---|---|---|
| RDS PostgreSQL `db.t4g.micro` Single-AZ 서울 | 2 | 약 36 | F15(2차) — **확인 필요** |
| RDS gp3 스토리지 20GB | 2 | 약 5 | us-east-1 단가 기준(2차) — 서울 단가 **확인 필요** |
| AWS KMS 키 | 3 | 약 3 + 요청(무료 범위 예상) | F8 |
| Cognito Essentials | MAU < 1만 | 0 + SES 이메일 | F9 |
| ECS Fargate(vault, K4) | 태스크 1 | **확인 필요** | — |
| `cloudflared` 실행 위치(Fargate/EC2) | 1 | **확인 필요** | — |
| (N4 전환 시) Rust 서비스 Fargate | 서비스 수에 비례 | **확인 필요** | — |
| 데이터 전송(egress) | — | **확인 필요** | — |

→ 확인된 항목만 합산하면 **약 US$44/월 + 미확인 항목**. PM이 AWS 요금 계산기로 견적을 확정하는 것을 D-006 답변의 선행 조건으로 제안한다.

## 8. DUET 등록 문안 (PM이 등록 — Architect는 `docs/pm/**` 미수정)

**D-006 데이터 저장소·KMS** · Phase 2 착수 전 · 근거: AP-004 §2
> Architect 권고: **AWS RDS for PostgreSQL 17(서울) 클러스터 2개(main·vault) + AWS KMS**. 초대 기반 단계는 Single-AZ + PITR, 공개 Beta 전 Multi-AZ. 개략 비용 약 US$44/월 + 미확인 항목(PM 견적 확정 필요). — 답변 예: "권고대로, 견적 후 확정" / "GCP" / "보류"

**D-007 IdP** · Phase 2 착수 전 · 선행: D-003(도메인) · 근거: AP-004 §6
> Architect 권고: **Amazon Cognito Essentials(서울)**, 비밀번호 미사용(Passkey + Google/GitHub), 호스트명 `auth.<도메인>`. MAU 1만까지 무료. 한국 리전이 없는 Zitadel·Auth0 public은 국외 이전 검토가 필요. — 답변 예: "Cognito PoC 진행" / "Keycloak 자체 운영"

**D-018 token-vault 위치** · Phase 3 착수 전 · 근거: AP-004 §3
> Architect 권고: **token-vault만 AWS 서울(ECS Fargate + IAM 태스크 역할)**. Cloudflare에 AWS 장기 키를 두지 않기 위함(Cloudflare 워크로드 ID 페더레이션 미확인). — 답변 예: "K4로" / "K1(Cloudflare 유지, 장기 키 + 회전)"

**D-024 (신규) Containers → DB 연결 경로** · Phase 2 착수 전 · 근거: AP-004 §4
> Architect 권고: **PoC P1로 사설 연결을 확인**하고, 실패하면 DB를 쓰는 Rust 서비스를 AWS 서울로 배치(Cloudflare는 정적·Gateway·Access 유지). DB를 인터넷에 공개하는 안(N1)은 쓰지 않음. D-001c(Cloudflare 우선)의 적용 범위를 "엣지·Gateway"로 좁히는 결정이 될 수 있음. — 답변 예: "P1 PoC 승인" / "처음부터 N4"

## 9. 리스크

| 리스크 | 영향 | 완화 |
|---|---|---|
| 데이터 평면 AWS 배치(K4·N4) → 운영 대상 2곳 | 배포·관측성 복잡도 | 동일 OCI 이미지, OpenTelemetry 공통, CI에서 배포 대상만 분기 |
| Cloudflare ↔ AWS 서울 왕복 지연 | 응답 지연 SLO | P1·P2에서 p95 측정, Gateway의 호출 수 최소화(BFF 집계) |
| Workers VPC가 beta(F3) | 안정성 | 대안: Tunnel + Access 서비스 토큰(GA 기능)으로 같은 경로 구성 가능 — PoC에서 둘 다 확인 |
| Cognito 잠금 | IdP 교체 비용 | 비밀번호 미사용, 표준 OIDC만 사용, IdP 중립 호스트명 |
| 2차 출처 가격 | 예산 오차 | PM 견적 확정 전 결정하지 않음 |

## 10. 변경 이력
| 일자 | 내용 |
|---|---|
| 2026-12-13 | 신규(Architect). D-006·D-007 보강, D-018 권고 구체화(K4), D-024 후보 신설 |
