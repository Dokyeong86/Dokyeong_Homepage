# 시스템 아키텍처 개요

> Architect agent, 2026-12-12 (HP-011). 결정 근거는 ADR-0002~0011. 이 문서는 요약이며 ADR과 충돌하면 ADR이 우선한다.
> 판단 우선순위: 보안 > 안정성 > 확장성 > 성능 > 개발 속도.

## 1. 한눈에 보기

| 항목 | 결정 | ADR |
|---|---|---|
| 언어 | Rust(백엔드·Ontology 코어·token-vault·데스크톱 코어) + TypeScript(Next.js 웹, Gateway Worker, 데스크톱 UI) | 0002 |
| 구조 | 마이크로서비스(경계·계약은 처음부터 분리, 배포 단위는 Phase별) | 0002, 0007 |
| 실행 | Cloudflare 엣지 + TS Gateway Worker + Cloudflare Containers(Rust), AWS ECS/EKS 이전 경로 | 0007 |
| 데이터 | 관리형 PostgreSQL(서비스별 소유) + pgvector, 이벤트 기반 Ontology | 0003 |
| 인증·토큰 | OIDC, 불투명 세션 쿠키, Rust token-vault(별도 DB 클러스터), KMS KEK 봉투 암호화 | 0004 |
| 서버 경계 | 도메인 변경은 백엔드 API로만, Server Actions 금지, Next.js는 UI + BFF | 0006 |
| 계약 | Protobuf 단일 원천 + Buf + ConnectRPC | 0008 |
| 로컬 연산 | L1 하이브리드(선택형 Tauri 컴패니언, E2EE 동기화) | 0009 |
| 공개 홈 미디어 | 사전 렌더 정적 이미지(AVIF/WebP), 라이브 WebGL은 후속 선택 | 0010 |
| 저장소 | pnpm + Cargo workspace, 포트 & 어댑터, 버전·lockfile 고정 | 0011 |
| 형상관리·CI/CD | gitlab.com(원본·CI/CD), Owner PC(개발·에이전트 실행), Cloudflare(서빙). 배포는 GitLab CI의 wrangler, 운영은 수동 승인, MR 미리보기는 Access 뒤 | 0001, 0005, 0013 |

## 2. 컨텍스트 다이어그램

```
                         ┌──────────────────────────────── 외부 ────────────────────────────────┐
   방문자·사용자(브라우저)   데스크톱 컴패니언(Tauri, P4+)      IdP(OIDC, D-007)     3rd-party API(Google·GitHub·Notion…)
            │                       │                          ▲                          ▲
 ═══════════╪═══════════════════════╪══════════ TB1 인터넷 ↔ 엣지 ═╪══════════════════════════╪═══════
            ▼                       ▼                          │                          │
   ┌─────────────────── Cloudflare Edge: DNS · WAF · Bot/Turnstile · Rate limit · Access ─────────┐
   │   web (Next.js 정적 산출물, P1)          gateway (TS Worker, P2) ─────────────────────┘ (OIDC 교환)│
   └───────────────────────────────────────────────┬──────────────────────────────────────────────┘
 ══════════════════════════════════ TB2 엣지 ↔ 서비스 (내부 서비스 토큰) ═══════════════════════════
                                                   ▼  Container 바인딩
   ┌──────────────────────── Rust 서비스 컨테이너 (Cloudflare Containers) ─────────────────────────┐
   │ identity · audit (P2)   connector · sync-worker (P3)   ontology · search · assistant (P4)     │
   │                                                                                               │
   │ ║ TB3 ║  token-vault (P3, 단독 컨테이너) ──────── TB5 ───────▶ KMS (KEK, D-006)                │
   └──────────┬──────────────────────────┬─────────────────────────────┬──────────────────────────┘
 ═════════════╪═══════════ TB4 서비스 ↔ 데이터 (서비스별 계정, TLS) ═══╪══════════════════════════════
              ▼                          ▼                             ▼
   PostgreSQL 클러스터(서비스별 DB)   PostgreSQL vault 클러스터(분리)   Queue(Cloudflare Queues) · R2(객체)
```

## 3. 서비스 맵

| 서비스/구성요소 | 언어 | 책임 | 소유 데이터 | 도입 Phase | 배포 단위(초기) |
|---|---|---|---|---|---|
| web | TS (Next.js) | 공개 홈(Quest)·포트폴리오, 로그인 후 UI(Instrument) | 없음 | 1 | Workers 정적 자산 |
| gateway | TS (Worker) | 세션 확인, OIDC 콜백, 내부 서비스 토큰 발급, 라우팅, rate limit, 보안 헤더, 상관관계 ID | 없음(세션은 identity) | 2 (P0 `/healthz` 스캐폴드) | Worker |
| identity | Rust | 사용자·프로필·동의·세션, IdP 주체 매핑 | `identity` DB | 2 | 컨테이너 A(audit와 공동 가능) |
| audit | Rust | 감사 이벤트 수집·보존(append-only) | `audit` DB | 2 | 컨테이너 A |
| connector | Rust | 커넥터 카탈로그, 연결·해제 흐름, scope 관리 | `connector` DB | 3 | 컨테이너 B |
| token-vault | Rust | OAuth 코드 교환·refresh, 토큰 봉투 암호화, 단기 access token 발급 | `vault` DB(**별도 클러스터**) | 3 | **항상 단독** |
| sync-worker | Rust | 소스별 증분 동기화, 재시도, Outbox 발행 | `sync` DB | 3 | 컨테이너 B |
| ontology | Rust(`ontology-core`) | 이벤트 로그, Entity/Relation 프로젝션, Identity resolution, 질의 | `ontology` DB | 4 | 부하에 따라 |
| search | Rust | 임베딩·벡터 검색(pgvector) | `search` DB | 4 | 부하에 따라 |
| assistant | Rust | LLM 오케스트레이션, 도구 호출(읽기 전용 기본), 브리핑 | `assistant` DB | 4 | 부하에 따라 |
| desktop | Rust 코어 + TS UI (Tauri) | 로컬 Ontology·인덱싱·추론, E2EE 동기화 | PC 로컬 | 4 PoC | 설치형 |

## 4. 주요 데이터 흐름

| # | 흐름 | 경로 | 핵심 통제 |
|---|---|---|---|
| F1 | 공개 홈 조회 | 브라우저 → Edge 캐시 → 정적 HTML/AVIF/WebP | 해시 기반 CSP, 동일 출처 자산만(SEC-05·40) |
| F2 | 로그인 | 브라우저 → gateway → IdP(PKCE) → gateway 코드 교환 → identity 세션 생성 → `__Host-sid` 쿠키 | 토큰 브라우저 미노출, state/nonce/PKCE(SEC-10·11) |
| F3 | 인증된 API 호출 | 브라우저(쿠키) → gateway(세션 확인, 내부 토큰 발급, `traceparent`) → Rust 서비스(토큰 검증, `UserScope`) → 자기 DB | SEC-16·20·25, 상관관계 ID |
| F4 | 3rd-party 연결 | 브라우저 → gateway → connector(흐름 상태) → provider 동의 → 콜백 → **token-vault가 코드 교환·암호화 저장** | 최소 scope, 토큰 평문은 vault 밖으로 나가지 않음(SEC-21~23) |
| F5 | 증분 동기화 | 스케줄 → sync-worker → token-vault(단기 access token) → 3rd-party API → 원본 정규화 → Outbox → Queue → ontology(이벤트 기록 + Provenance) → search(임베딩) | 멱등 처리, 3rd-party 콘텐츠는 데이터로 취급(SEC-31) |
| F6 | 질의·브리핑 | 브라우저 → gateway → assistant → ontology/search(사용자 스코프) → LLM → 출처 포함 답변 | 도구 읽기 전용 기본, 쓰기는 사용자 확인(SEC-30) |
| F7 | 로컬 모드 동기화 | desktop ↔ gateway ↔ ontology(암호문 이벤트 저장·중계) | E2EE, 서버 복호화 불가(SEC-34) |
| F8 | 계정 삭제 | identity → 삭제 이벤트 → 전 서비스 삭제 + token-vault revoke → 완료 집계 → audit | SEC-14, crypto-shredding(ADR-0003 §3.4) |

## 5. 신뢰 경계

| ID | 경계 | 위협 | 통제 |
|---|---|---|---|
| TB1 | 인터넷 ↔ Cloudflare 엣지 | DDoS, 봇, 웹 공격 | WAF 관리형 규칙, Turnstile, rate limit, HSTS, Access(관리자·preview) |
| TB2 | 엣지(web·gateway) ↔ Rust 서비스 | 내부 엔드포인트 직접 호출, 사용자 사칭 | 컨테이너 공개 엔드포인트 없음, gateway 발급 단기 서비스 토큰(`aud`·`exp`), 서비스에서 재검증 |
| TB3 | 일반 서비스 ↔ token-vault | 토큰 대량 유출 | 호출 주체 허용 목록, `user_id` 일치, 단독 컨테이너·별도 DB 클러스터 |
| TB4 | 서비스 ↔ 데이터 저장소 | 교차 서비스·교차 테넌트 접근 | 서비스별 DB 계정, TLS verify-full, RLS, `UserScope` |
| TB5 | token-vault ↔ KMS | KEK 오남용 | KMS 키 정책(vault 주체만 Decrypt), 감사 로그, 회전 |
| TB6 | 서버 ↔ 데스크톱 | 기기 탈취, 악성 업데이트 | E2EE, 기기 키, 서명된 업데이트, OS 키체인 |
| TB7 | 서비스 ↔ 3rd-party API·LLM | 응답 내 prompt injection, 과도한 권한 | 최소 scope, 콘텐츠-지시 분리, 외부 URL 호출 제한 |
| TB8 | CI(gitlab.com)·에이전트(Owner PC) ↔ 저장소·배포 | 공급망 오염, 시크릿 유출, MR 브랜치의 CI 정의 변조 | lockfile, cargo-deny, pnpm 스크립트 차단, digest 고정 이미지·체크섬 검증 도구, gitleaks, GitLab SAST gate, per-Worker 토큰(운영/미리보기 분리), 수동 운영 배포, Owner만 머지(ADR-0013, SEC-43) |

## 6. 관측성 기본값
- OpenTelemetry(트레이스·메트릭·로그), W3C `traceparent`를 gateway에서 시작해 모든 서비스·큐 메시지에 전파. 로그는 구조화(JSON)하고 `trace_id` 포함.
- 로그·트레이스 속성에 토큰·쿠키·원문 콘텐츠·이메일 금지(SEC-13). 사용자는 내부 UUID로만 식별.
- 서비스별 SLO는 Phase 2 PoC 측정 후 정의. 수집 백엔드(벤더)는 OTLP 호환 조건으로 Phase 2에 선택.

## 7. Phase별 도입 순서 (AP-002 §3.4)

| Phase | 배포되는 것 |
|---|---|
| 0 | 저장소 골격(pnpm + Cargo workspace), CI 보안 게이트, 배포 파이프라인(D-003 후) |
| 1 | web(정적 포트폴리오, 공개 홈 정적 에셋) |
| 2 | gateway, identity, audit(Rust 컨테이너 1개로 시작 가능), PostgreSQL(D-006), IdP(D-007) |
| 3 | connector, sync-worker, token-vault(단독), KMS, staging 환경 |
| 4 | ontology, search, assistant / 데스크톱 컴패니언 PoC |
| 5 | 부하·요구에 따른 분리 배포, AWS 이전 여부 판단, 외부 공개 API(OpenAPI) |

## 8. 미결 결정 (Owner)

| ID | 주제 | 막는 Phase | Architect 권고 |
|---|---|---|---|
| D-006 | PostgreSQL·KMS 제공자 | 2 | AWS RDS for PostgreSQL(서울) + AWS KMS (ADR-0003 §5) |
| D-007 | IdP 제품 | 2 | 관리형 IdP + 자사 커스텀 도메인 우선 검토, PoC로 Passkey·내보내기 확인 (ADR-0004 §4) |
| D-003 | Cloudflare 계정·도메인 | 0(배포) | — (PM 항목) |
| (신규 후보) | Phase 2 BFF 실행 방식: Gateway BFF(B2) vs OpenNext(B1) | 2 | B2 우선 검토 (ADR-0006 §5) |
