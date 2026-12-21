# ADR-0004 인증 및 3rd-party 토큰 보안: OIDC, Rust token-vault, KMS 봉투 암호화

- 상태: **Accepted** — §1 원칙(OIDC 표준, token-vault 단독 서비스·별도 DB 클러스터, 봉투 암호화, PKCE)(Owner 결정 D-001a·D-001f) — **§1 KEK 보관 위치는 개정 3(D-018, 2026-12-13)으로 "Cloudflare Secrets Store + WebCrypto, 외부 KMS 전환 트리거"로 변경** / **Proposed** — §4 IdP 제품(D-007 미결), `Proposed` 표기 세부값
- 일자: 2026-12-12 (개정 2 — v2 Better Auth + Workers Secret KEK 안 대체), 2026-12-13 (**개정 3** — D-018 KEK 위치, D-024 R3 실행 형태)
- 결정자: Owner (Architect 초안, PM 리뷰)
- 관련 Duet: D-001a(v3: OIDC 표준, KMS KEK), D-001f(token-vault Rust), **D-007(IdP 제품 — 미결)**, **D-006(KMS 제공자 연동 — 미결)**
- 관련: ADR-[0003](0003-data-storage.md), [0006](0006-server-boundary-no-rsc.md), [0007](0007-runtime-platform.md), [0009](0009-local-compute-l1-hybrid.md), BASELINE SEC-10~14, SEC-16·17, SEC-21~23

## 1. 결론 (Accepted)

| 영역 | 결정 |
|---|---|
| 사용자 인증 | **OIDC 표준**(Authorization Code + PKCE S256). IdP 제품은 교체 가능해야 하며 애플리케이션은 표준 클레임·발견 문서(Discovery)·JWKS만 사용 |
| 세션 | 브라우저에는 **불투명 세션 쿠키만**. IdP 토큰(access/refresh/id)은 브라우저 JavaScript에 노출하지 않는다(token handler 패턴, §2) |
| 서비스 간 인증 | 모든 내부 호출에 단기 서명 토큰(대상 서비스 `aud` 한정), 네트워크 위치를 신뢰하지 않음. 분리 배포 시 mTLS 추가(SEC-16·17) |
| 3rd-party 토큰 | **token-vault 단독 서비스**(개정 3: 전용 vault Worker — TS 껍데기 + Rust 도메인 wasm, D-024 R3), **별도 DB 클러스터**(PG `vault`, 전용 Hyperdrive 구성·캐시 끔 — [AP-007](../architecture/proposals/AP-007-managed-postgres-hyperdrive.md) §2.1). refresh token은 vault 밖으로 나가지 않는다 |
| 암호화 | **봉투 암호화**: 연결별 DEK(AES-256-GCM) + KEK. **개정 3(D-018)**: KEK = **Cloudflare Secrets Store**(GA 전에는 vault Worker 전용 Secret) + 분할 키(HKDF(Secrets Store 비밀 ‖ vault Worker Secret)), vault Worker가 WebCrypto로 `extractable=false` 가져오기 후 래핑. **HSM 아님** — 잔여 위험·완화는 [AP-006](../architecture/proposals/AP-006-cloudflare-native-data-identity.md) §5. **외부 KMS(HSM) 전환 트리거**: (1) restricted scope 커넥터(Gmail 등) 도입 — 전환 전 도입 금지, (2) 기업 고객·인증 요구, (3) 사용자 1만 명. 전환은 `KeyProvider` 포트 교체 + DEK 재래핑 |
| 3rd-party OAuth | Authorization Code + PKCE, `state`·`nonce` 검증, redirect URI 정확 일치, 최소 scope·읽기 전용 기본 |
| 관리자·preview | Cloudflare Access(Zero Trust) 추가 보호 |

## 2. 사용자 인증 흐름 (Proposed 세부)

```
브라우저 ──(1) /auth/login──▶ Gateway Worker ──302──▶ IdP(OIDC, Passkey/소셜)
브라우저 ◀──(2) callback?code──────────────────────── IdP
Gateway ──(3) code + PKCE verifier 교환──▶ IdP (confidential client)
Gateway ──(4) 세션 생성──▶ identity 서비스(세션 저장, 사용자 매핑)
브라우저 ◀──(5) Set-Cookie: __Host-sid=<불투명 ID>; HttpOnly; Secure; SameSite=Lax; Path=/
이후 요청: 쿠키 → Gateway가 세션 확인 → 내부 서비스 토큰 발급 → Rust 서비스
```

| 항목 | 초안 값 |
|---|---|
| 세션 만료 | 유휴 30분, 절대 12시간, 권한 상승 작업(연결 추가·삭제·내보내기)은 재인증(최근 인증 ≤ 5분) |
| CSRF | SameSite=Lax + `Origin` 검증 + 변경 요청은 `Content-Type: application/json`/`application/proto` 강제(단순 폼 요청 차단) |
| 로그아웃 | 세션 폐기 + IdP RP-initiated logout |
| MFA·Passkey | IdP 기능으로 제공. Passkey RP ID가 자사 도메인이어야 IdP 교체 시 재등록 부담이 줄어듦 → IdP 커스텀 도메인 지원 확인 필요 |

## 3. 3rd-party 토큰 금고 (token-vault)

### 3.1 구조 (원칙 Accepted, 세부 Proposed)
| 항목 | 내용 |
|---|---|
| 배포 | **항상 단독 컨테이너**(다른 서비스와 같은 프로세스에 올리지 않음, AP-002 §3.2) |
| 저장소 | 별도 PostgreSQL 클러스터 `vault`, 전용 계정. 다른 서비스는 네트워크·계정 모두 접근 불가 |
| 키 계층 | KMS KEK(HSM 기반, 자동 연 1회 회전) → 연결별 DEK(256-bit, 무작위) → 토큰 암호문(AES-256-GCM, 96-bit 무작위 nonce) |
| AAD | `user_id ‖ connection_id ‖ provider ‖ key_version` — 암호문을 다른 사용자·연결로 옮겨 복호화하는 공격 차단 |
| 코드 교환 | OAuth authorization code 교환과 refresh는 **vault가 직접 수행**(초안). connector는 흐름 상태만 관리하고 토큰 평문을 받지 않는다 |
| 사용 | sync-worker 등은 vault에 "단기 access token 발급"만 요청. 요청 주체는 서비스 토큰의 `sub`(서비스 ID) 허용 목록 + `user_id` 일치 검사 |
| 메모리 | 복호화된 DEK 캐시 ≤ 5분, `zeroize`로 해제 시 소거, 코어 덤프 비활성 |
| 해제·삭제 | 연결 해제·계정 삭제 시 provider revoke 호출 → 암호문·DEK 삭제 → 감사 로그(SEC-14) |
| 로그 | 토큰·코드·DEK는 로그·트레이스 속성에 기록 금지(타입 수준 `Secret<T>` 래퍼, Debug 출력 마스킹) |

### 3.2 KMS 제공자 (개정 3: **D-018로 결정** — Secrets Store + WebCrypto, §1. 아래 표는 외부 KMS 전환 시 후보로 보존)
| 후보 | 장점 | 리스크 |
|---|---|---|
| **AWS KMS(권고)** | HSM 기반, 키 정책·감사(CloudTrail), AWS 이전 경로와 정합, D-006 권고(RDS)와 동일 제공자 | Cloudflare Containers에서 AWS 자격 증명 획득 방식: 워크로드 ID 연동(OIDC 페더레이션·IAM Roles Anywhere) 가능 여부 **확인 필요**. 불가 시 장기 액세스 키를 Cloudflare 시크릿에 두게 됨 → 단일 키 `kms:Decrypt`·`kms:GenerateDataKey` 최소 권한, 90일 회전, 이상 사용 알림으로 완화 |
| Cloudflare Secrets Store | 동일 플랫폼 | KEK를 애플리케이션이 직접 읽는 구조라면 "키 원본이 애플리케이션 밖" 원칙 미충족 — 봉투 암호화 연산 API 제공 여부 확인 필요 |
| GCP Cloud KMS | HSM 옵션 | AWS 이전 경로와 불일치 |

> 2026-12-13 갱신 3(D-028 Cloudflare 네이티브): 현재 Phase 권고는 **IdP = 전용 IdP Worker(Better Auth + OAuth provider + Passkey, D1 `idp`, 표준 OIDC 연동)**, **vault = vault Worker + D1 `vault` + KEK Secrets Store(WebCrypto)** — [AP-006](../architecture/proposals/AP-006-cloudflare-native-data-identity.md) §4·§5. **§1 "KMS 보관 KEK(HSM)" 원칙의 개정이 필요**(Owner 결정, D-018). 아래 갱신 2·1은 이전 검토용.
>
> 2026-12-13 갱신 2(D-026 AWS 보류): 현재 Phase 권고는 **token-vault = Cloud Run 서울 + 연결 서비스 계정, KEK = Cloud KMS**, IdP = **ZITADEL 자체 운영(서울)** — [AP-005](../architecture/proposals/AP-005-non-aws-data-identity.md) §5·§6. 아래 K4(AWS)는 이전 시점 기준안.
>
> 2026-12-13 갱신: Cloudflare 워크로드 OIDC 발급 근거를 찾지 못해 Architect 권고를 **token-vault AWS 배치(K4)** 로 구체화 — [AP-004](../architecture/proposals/AP-004-data-identity-providers.md) §3, D-018.
>
> 리스크 메모: 자격 증명 연동이 불가하면 Phase 3에서 **token-vault만 먼저 AWS에 배치**하는 혼합 구성을 대안으로 검토한다(ADR-0007 이전 트리거 4 "Cloudflare에 없는 기능" 해당). Owner 결정 사항.

## 4. IdP 제품 (Proposed — D-007)

평가 기준(우선순위 순): OIDC 표준 준수·인증 이력 → Passkey/MFA → 데이터 보관 위치(서울 또는 고지 가능) → 커스텀 도메인 → 사용자 데이터 내보내기(이식성) → 기업 SSO(SAML/OIDC 페더레이션) 확장 → 운영 부담 → 비용.

| 후보 | 형태 | 장점 | 단점·확인 필요 |
|---|---|---|---|
| 관리형 IdP(예: AWS Cognito, Auth0/Okta) | SaaS | 패치·가용성 운영 부담 최소, 보안 기능 성숙 | 비용·사용자 내보내기 제한(비밀번호 해시 등) 확인 필요, PII 외부 보관 |
| Keycloak | 자체 운영(OCI) | OIDC/SAML 성숙, 데이터 자체 보관, 표준 내보내기 | JVM 운영·보안 패치 책임, Containers 오토스케일링 부재(ADR-0007) |
| Ory(Kratos/Hydra) / Zitadel | 자체 운영 또는 관리형 | 경량, API 중심 | 라이선스·관리형 리전 확인 필요 |

**현재 Architect 권고(2026-12-13, D-006·D-024 반영)**: 전용 IdP Worker(Better Auth + OAuth provider + Passkey) + PG `idp` DB(Hyperdrive, 캐시 끔), 표준 OIDC로만 연동, PoC C2(OIDC 적합성) 게이트 — [AP-007](../architecture/proposals/AP-007-managed-postgres-hyperdrive.md) §4. 이전 권고(보류): Architect 권고(2026-12-13, [AP-004](../architecture/proposals/AP-004-data-identity-providers.md) §6): **Amazon Cognito Essentials(서울) + `auth.<도메인>`**, 비밀번호 미사용. 이전 경향: 보안 패치 운영 부담이 가장 작은 **관리형 IdP + 자사 커스텀 도메인**을 우선 검토하되, Passkey 이식성·내보내기 제한을 D-007 PoC에서 확인한다. v2의 Better Auth(TS 라이브러리 내장형)는 OIDC 제공자 분리 원칙과 맞지 않아 **Superseded**.

## 5. 결정의 결과
| 구분 | 내용 |
|---|---|
| 장점 | 키 원본이 애플리케이션 밖(KMS). 토큰 처리 코드가 메모리 안전 언어의 단일 서비스에 집중 → 감사 범위 최소. IdP 교체 가능(표준) |
| 비용 | 별도 클러스터·KMS 호출 비용, 서비스 1개 추가 운영, IdP 비용 또는 운영 |
| 되돌리기 | IdP 교체: OIDC 표준이므로 설정 교체 + 사용자 재연결(Passkey 재등록 가능성) — 중간. KMS 교체: 전 DEK 재래핑 작업 — 중간 |
| 대체된 안 | v2: Better Auth(D1) + Workers Secret KEK — **Superseded**(D-001a: KMS KEK, OIDC 제공자 분리) |

## 6. 확인 필요 사항
- Google OAuth 앱 검증 및 restricted scope 보안 평가 현행 요건(ROADMAP R1)
- Cloudflare Containers에서 외부 KMS 자격 증명 획득 방식(워크로드 ID 페더레이션 가능 여부)
- 후보 IdP의 Passkey·커스텀 도메인·서울 리전·내보내기 지원 현황과 요금(D-007)

## 7. 변경 이력
| 일자 | 내용 |
|---|---|
| 2026-12-13 | AP-004 연결(Architect): §3.2 D-018 권고 K4, §4 D-007 권고 Cognito. 상태 변경 없음(Proposed 유지) |
| 2026-12-13 | AP-005 연결(Architect, D-026): §3.2 vault = Cloud Run 서울·Cloud KMS, §4 IdP = ZITADEL 자체 운영 권고, AWS안 보류. 상태 변경 없음 |
| 2026-12-13 | AP-006 연결(Architect, D-028): IdP Worker·vault Worker 권고, §1 HSM 원칙 개정 필요 표시. 상태 변경 없음 |
| 2026-12-13 | **개정 3(Architect, Owner 결정 D-018·D-024)**: §1 KEK = Secrets Store + 분할 키 + WebCrypto(HSM 아님, 외부 KMS 전환 트리거 3개), token-vault = 전용 Worker(R3) + PG `vault` 클러스터, §3.2 결정 표기. 상태: §1 Accepted(개정) |
