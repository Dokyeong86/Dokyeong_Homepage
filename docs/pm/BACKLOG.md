# BACKLOG

> 단일 진실 원천. PM agent가 매 실행마다 갱신한다.
> 상태: `Ready`(착수 가능) · `Blocked`(결정/선행 대기) · `In Progress` · `In Review`(PR 열림 또는 Owner 확인 대기) · `Done`
> 우선순위: P0(현 Phase 필수) ~ P3(아이디어)
> 최종 갱신: 2026-12-13 Run #3 검수 반영. 이번 세션 브리프: [`briefs/RUN-03.md`](briefs/RUN-03.md), 검수: [`reviews/REVIEW-RUN03-acceptance.md`](reviews/REVIEW-RUN03-acceptance.md)
> D-013 운영 메모: 이번 세션 산출물은 세션 브랜치 `claude/tender-ramanujan-e9yruj`에만 있다(PR 없음). 아래 `Done`은 "AC 충족, Owner 머지 대기"를 뜻한다.

## Phase 0 — Foundation

| ID | 제목 | 담당 | 우선 | 상태 | 의존 | 수용 기준(요약) |
|---|---|---|---|---|---|---|
| HP-001 | 운영 헌장·에이전트 정의·초기 계획 문서 | PM | P0 | In Review | — | CLAUDE.md, `.claude/agents/*`, `docs/pm/*`, ADR 초안 존재 |
| HP-002 | Legacy 코드 정리 | dev | P0 | Done (Run #3, `3c807be`) | — | 기준 SHA `ddad6bb` 기록(`docs/dev/LEGACY.md`), 레거시 경로 0, 제거 커밋 분리. `legacy-v0` 태그·Vercel 연동 해제는 Owner(D-020) |
| HP-003 | 모노레포 스캐폴드 (pnpm + Cargo workspace) | dev | P0 | Done (Run #3, `60be930`) | — | AC 1~6 충족(PM 재실행: typecheck/lint/test/build/e2e, cargo fmt/clippy/test, 도메인 의존성 검사 exit 0). 기록: `docs/dev/SCAFFOLD.md` |
| HP-004 | CI 품질·보안 게이트 (TS + Rust) | dev | P0 | In Review (GitLab CI로 대체 구현 HP-020 — 원격 첫 실행은 HP-020 첫 MR에서 마감) | HP-019 | SHA 고정·최소 권한 충족. 잔여: `deploy.yml` 시크릿 참조(C3-1 충돌, 별도 커밋 조건 미충족), 원격 CI 실행 이력 0 → HP-019에서 마감 |
| HP-005 | Cloudflare 배포 파이프라인 | dev | P0 | Blocked | D-003, HP-016, HP-006 | PR → preview URL, main → prod; API 토큰 최소 권한; 배포 시크릿은 GitHub Environment Secrets. **선행 조건**: C3-13(wrangler lockfile 편입·CI 성공 후 배포), C3-14 / ADR-0007 §3.4 G1–G5(배포 job이 `DK_CONTENT_MODE=production` 강제, `out/`에 preview 띠·`{{TBD`·noindex·`Disallow: /` 없음을 모드와 무관하게 검사, preview 배포는 `X-Robots-Tag: noindex` + Cloudflare Access) |
| HP-006 | 보안 헤더 — 잔여분 (경로별 CSP 본체는 HP-103a `67139c1`에서 구현, ADR-0007 §3.2 R1–R7) | dev | P0 | In Review (코드 측 구현 완료 4826d39 — M1·m2·m3·n1 반영. 잔여: Cloudflare 실배포 동작 확인 ADR-0007 §5, D-003 대기) | HP-103a ✅ | REVIEW-HP-103a M1: `/*`에 404 정책 CSP를 두고 경로 규칙이 `! Content-Security-Policy`로 해제 후 재설정(모든 경로 CSP 정확히 1개, 단위 테스트), m2 serve-static를 Cloudflare 동작과 맞추고 비정규 경로·404 CSP e2e, m3 출력 검사(on*= / javascript: / 절대 URL / 이미지 메타데이터), n1 `/_next/static/*` immutable 캐시. Cloudflare 실제 동작 확인 항목은 ADR-0007 §5 |
| HP-007 | PR 템플릿·CODEOWNERS·브랜치 보호 가이드 | dev | P1 | Done (Run #3, `60be930`) | — | 템플릿 5항목+HP-ID, CODEOWNERS 오류 0, `docs/dev/BRANCH_PROTECTION.md`. 설정 수행은 Owner(D-020) |
| HP-008 | 디자인 원칙·토큰 v0 | design | P1 | Done | D-011 | `docs/design/PRINCIPLES.md`, 색·타이포·간격 토큰 초안(라이트/다크), 대비 AA 확인 |
| HP-010 | Architect agent 정의 및 역할 분리 | PM | P0 | Done | D-010 | `.claude/agents/architect.md`, CLAUDE.md 역할·프로토콜 갱신 |
| HP-011 | AP-002 확정 반영 ADR 정리 | architect | P0 | In Review (Owner 확인: Accepted 범위) | D-016 | 내용 AC 2~6 충족. AC1 부분: ADR-0003/0004 원칙부·ADR-0007 §3.1이 Accepted로 표기됨(브리프는 0003/0004 Proposed 유지, 0007 §3.1은 D-016 Queued) → Owner 확인 |
| HP-012 | 디자인 시스템 v1 — Instrument + Quest | design | P0 | Done (v1.1.0, d32d4e0 — 재작업·HP-103a 후속 반영) | — | AC 1~4·6 충족(178쌍 대비, 컴포넌트 15종). 재작업: CONCEPT §10.2 본문의 "Owner 인물 사진"·"라이선스 스톡" 문구 정리(AC5), CHANGELOG Known gaps 갱신, `contrast-check.mjs` lint 경고 |
| HP-013 | Design System 시각 레퍼런스 — (a) Claude Design System 아티팩트 발행 **완료**(6cfab85, 토큰 3테마·서체·에셋·가이드라인), (b) 컴포넌트 상태 그리드는 **HP-017 갤러리로 통합**(PO 결정 2026-12-13, REVIEW-HP-014 #3) — Design은 HP-017 착수 전 갤러리 레이아웃 스펙 제공 | design | P2 | Done ((a) 아티팩트, (b) HP-017 갤러리) | HP-012, HP-017 | (b): 세 테마 토큰 견본·컴포넌트 상태 그리드, 외부 서비스·CDN 0, 값은 `tokens.css`에서만 |
| HP-014 | `tokens.ts` 생성기 — 완료(PO 브랜치 병합, design-tokens 테스트 12건·전체 검사 통과). 설계 결정 6항목은 DEV-HANDOFF-2026-12-13-HP-014 | dev (클라우드 세션) | P1 | Done | HP-003 ✅ | design-tokens README §4 계약대로 JSON → TS 타입·상수 생성, 생성 결과 테스트, CSS와 이름 일치 검사 |
| HP-015 | cargo-audit 보조 실행 | dev | P2 | Done (HP-034에 포함 — cargo-audit 0.23.0, audit:weekly) | — (HP-019 대체로 해소) | ADR-0011 §6: 버전 고정 설치, 일 1회 또는 PR, cargo-deny advisories와 중복 경보 처리 기준 |
| HP-016 | 툴체인 상향(HP-005 전) | dev | P1 | Done (Rust 1.100.1, pnpm 10.34.10 +sha512, PO 재검증 — 잔여: Dev Container 빌드·GitLab 첫 실행 확인, ADR-0011 §3 표 갱신은 Architect) | — | ADR-0011 §3: Rust 최신 stable, pnpm 10 라인 최신, `packageManager` `+sha512` 검토, 전체 CI 통과. 별도 PR |
| HP-017 | `packages/ui` 컴포넌트 + 접근성 자동 테스트 + 상태 갤러리(HP-013(b) 겸함) — 브리프 RUN-05 B2·DEV-LOCAL-01 T4, 디자인 조건 REVIEW-HP-014 | dev + design | P1 | Done (Design 확인 2026-12-13 — REVIEW-HP-017 M-1·m-1~m-4 해소, 갤러리 e2e 30/30) | HP-014 ✅ | 키보드 조작·ARIA 역할·focus-visible·reduced-motion을 COMPONENTS.md 기준으로 테스트 / **m1** `cssVar`는 타입 있는 `cssVar(TokenName)`으로 통일, fallback 인자 제거, design-tokens README 갱신 / **m2** 공통 컴포넌트는 `GlobalTokenName \| ThemeTokenName<"instrument">`만 허용(quest 토큰 차단) / `var()` fallback·리터럴 값 금지(GOVERNANCE §4 예외만, 리터럴 검사 테스트) / Quest 전용 컴포넌트는 quest 테마·reduced-motion·라이트/다크(+Quest) 스크린샷 증빙 / combobox는 Known gaps |
| HP-019 | CI 첫 실행 검증 + `deploy.yml` 처리 | dev + architect | P0 | Superseded (GitHub Actions 전제 — GitLab 이전 HP-020으로 대체. 첫 실행 검증은 HP-020 첫 MR 파이프라인 §12-2) | Owner PR 생성 요청(D-013) 또는 D-020 | 첫 PR에서 7개 필수 체크 결과 기록, `codeql (rust)` 지원·비공개 저장소 GHAS 요건 확인, cargo-deny-action 이미지 다이제스트, `deploy.yml` 분리 또는 C3-1 개정(Architect) |
| HP-020 | GitLab 전환: ADR-0001·0005 개정·CI/CD ADR, `.gitlab-ci.yml`(검사 이식·변경 영역별 실행·캐시·MR 미리보기·수동 승인 배포), Renovate, MR 템플릿·CODEOWNERS, PC 개발 가이드 + Dev Container, Owner 이전·설정 가이드 | architect + dev | P0 | In Review (Owner 가져오기·첫 MR 실측 대기) | D-021 | GitHub 전용 설정 제거 또는 보관 표시, 로컬에서 `.gitlab-ci.yml` 문법 검증, 월 400분 예산 추정 |
| HP-021 | Ontology 코어 설계 명세 AP-003 (+ADR-0012 필요 시) | architect (클라우드 세션 `arch/session-intake`, D-023) | P1 | Done (AP-003 + 부록 A, ADR-0012 Accepted D-033) | ADR-0003 원칙 Accepted | 브리프 `docs/pm/briefs/RUN-05-handoff.md` B1, AC-O-xx 포함 |
| HP-022 | ontology-core 구현(AC-O-01~11) — PO 브랜치 병합(dee1738), Architect 조건부 승인(REVIEW-HP-022: blocker 0, major 2는 명세 결함으로 AP-003 개정). 후속은 HP-033 | dev (클라우드 세션) | P1 | Done (조건부 승인) | AP-003 §10, ADR-0012(Proposed, D-033) | `crates/ontology-core`, 속성 기반 테스트, native·wasm32 빌드 |
| HP-024 | REVIEW-HP-020 후속: M1 fork MR + heavy runner 처리(PC runner 등록 전), m1~m4 Access 검사 강화·롤백 입력 검증·운영 검증 재시도·G4-post 실패 절차(HP-005 전) — 브리프 DEV-LOCAL-01 | dev (Owner PC) | P1 | Done (754258f — M1, m1~m4, 정책 규칙 10·11, 변이 시험 10/10) | REVIEW-HP-020 §3 | — |
| HP-025 | 데이터·IdP PoC Q1~Q3 (GCP: Cloud SQL 커넥터·WIF, ZITADEL, token-vault) — AWS PoC 대체(D-026) | architect + dev | P1 | Deferred (D-028: GCP 차후) | D-006, D-007, D-024, D-027 | AP-004 §5 |
| HP-023 | GCP 비용 견적 확정(Cloud SQL·Cloud KMS·Cloud Run 서울) — AWS 견적 대체(D-026) | PM | P1 | Deferred (D-028: GCP 차후) | D-006 방향(GCP 여부) 확인 | D-006 답변 전 Owner에게 제시 |
| HP-026 | D-006·D-007·D-018·D-024 재제안 — **AWS 제외 조건**(D-026): 관리형 PostgreSQL(서울 리전 또는 국내 데이터 상주 가능 제공자)·KMS 대안·IdP(OIDC, 한국 리전 또는 자체 호스팅)·token-vault 위치·Cloudflare Containers↔DB 사설 연결 경로를 Cloudflare 우선(D-001c)·엔터프라이즈 기준으로 비교, 향후 AWS 이전 경로는 유지 | architect (클라우드 세션) | P1 | Done (AP-005 보관 — 향후 GCP 검토 시 재사용) | D-026 | AP-004 개정 또는 AP-005, DUET 문안 갱신 |
| HP-027 | Phase 2 데이터·인증 **Cloudflare 네이티브 재설계**(D-028): D1·Durable Objects SQLite(사용자별 Ontology 저장 단위 포함)·KV·R2·Vectorize·Secrets Store로 D-006/007/018/024 재제안. 반드시 다룰 것 — ① ADR-0003(PostgreSQL·pgvector) 개정 범위와 SQLite 제약(D1·DO 각 10 GB, 쿼리 한도), ② Rust 서비스(Containers)에서 D1·DO 접근 경로(바인딩은 Worker 전용 → Gateway/DO 경유 RPC 또는 Rust→Wasm Workers 재검토, AP-002 영향), ③ IdP 대안(Workers 위 OIDC 자체 구현·라이브러리, Cloudflare Access는 사내용이라 고객 인증 대체 불가), ④ KMS 대안(Secrets Store + WebCrypto 봉투 암호화, HSM 부재 리스크), ⑤ 국내 데이터 상주(Cloudflare 데이터 위치 지정 기능·Jurisdiction 확인 필요), ⑥ 향후 GCP/AWS PostgreSQL로의 이전 경로(Hyperdrive) | architect (클라우드 세션) | P1 | Done (AP-006 부분 채택: D-018·D-024 승인, 저장소안은 D-006에 따라 불채택) | D-028 | AP-006 + ADR-0003 개정안, DUET 문안 |
| HP-028 | Owner 결정 반영(D-006·D-018·D-024): ① Cloudflare 연동(Hyperdrive) 관리형 PostgreSQL 제공자 비교·선정안 — 서울 리전·저장 암호화·pgvector·백업/PITR·연결 방식·비용·이전성, 제공자의 하부 클라우드(AWS/GCP) 사용 여부를 D-026·D-028 해석과 함께 명시 ② ADR-0003에서 AP-006 §9 개정 3 초안을 '불채택'으로 정리, 사용자별 Ontology 저장 위치(PostgreSQL vs DO SQLite 캐시) 재정리 ③ ADR-0004 §1 개정(Secrets Store KEK + WebCrypto, 외부 KMS 전환 트리거) ④ AP-002·ADR-0007 개정(R3) ⑤ D-007 IdP·D-029 국내 상주를 PostgreSQL 기준으로 재제안 | architect (클라우드 세션) | P1 | Done (AP-007 — D-006·D-030·D-031·D-007 결정 근거로 사용됨) | D-006, D-018, D-024 (2026-12-13) | 개정 ADR + DUET 문안 |
| HP-029 | PoC D1(PlanetScale 서울 게이트 5개)·C1′·C2(IdP OIDC 적합성)·C3 — AP-007 §8 + **G1**(사용자 단위 그래프 규모·3홉 지연 실측, AP-008). G2(AuraDB Free 비교)는 외부 가입이라 Owner 승인 시에만 | architect + dev | P1 | Blocked (D-003 Cloudflare 계정만 남음 — D-007·D-030·D-031 결정 완료) | D-003(Cloudflare 계정), D-030, D-031 | 게이트별 통과/실패 기록 |
| HP-030 | Architect 소규모 후속: ADR-0011 R3 배치 규칙(TS 껍데기·Rust Wasm 패키지 구조), BASELINE SEC-21·25 문구(Secrets Store KEK) | architect (클라우드 세션) | P2 | Done (ADR-0011 §2/§2.1, BASELINE v0.4.1 반영) | D-018, D-024 | — |
| HP-031 | Ontology 그래프 저장소 비교 제안(D-032): ① Neo4j 원본 ② PostgreSQL 원본 + Neo4j 읽기 프로젝션 ③ PostgreSQL + Apache AGE — 사용자 격리(SEC-20)·Cloudflare 연결(Workers/R3, Hyperdrive)·서울 리전·L1 로컬 이식성·원본 이중화·표준성(GQL/Cypher, RDF/JSON-LD)·그래프 질의/알고리즘/GraphRAG·비용·운영·이전성 비교, 실측 가능한 항목은 PoC 설계 포함 | architect (클라우드 세션) | P1 | Done (D-032 ② 확정) | D-032 | AP 문서 + DUET 문안 |
| HP-032 | PoC G1a — 로컬 PostgreSQL 17 + 합성 그래프(10⁴·10⁵·10⁶ 노드)로 1~3홉·최단 경로 p50/p95, Rust 메모리 내 알고리즘 시간·메모리 — 완료(0d7c53a): 10⁵ 노드 2홉 p95 1.26 ms·3홉 7.20 ms, 10⁶ 노드 3홉 p95 7.0 ms(INCLUDE 인덱스), 알고리즘 20만 노드 119 ms·97 MiB. T1 판정은 G1b(Worker→Hyperdrive→서울 PG, HP-029) 후. 잔여: RLS 정책 식(NULLIF) Architect 확인 | dev (클라우드 세션) | P1 | Done | D-032 | `docs/dev/POC-G1A.md`, `poc/g1/` |
| HP-033 | HP-022 후속(REVIEW-HP-022 §5) — **①②③ 구현 완료**(PO 병합 ce0f623 — `plan()` + PG17 차분 시험 P-D1~P-D5 통과, PO 재실행 확인. Architect 확인 4건 대기: Graph 내부 표현 변경·`merge_edge.actor_policy_version`·P-D1 diagnostics 제외·resolve_* 추출 C1′ 연기)(PO 병합, workspace 테스트 81건 통과, 변이 4건 검출 / Architect 확인: MatchEvidence 직렬화 변경, schema_version 1 유지): ① M1 매칭 총점 = 적용 가능 특징만 분모, `MatchEvidence.applicable` 기록, 예시 4개 테스트 ② M2 거부 쌍이 포함된 연결 요소의 Auto 병합 간선 전부 비활성 + 속성 테스트 ③ `plan(event) -> Vec<RegisterOp>` + PG 차분 시험(레지스터 스키마는 Architect) — 차분 시험 하네스 (a) 확정(Architect, AP-003 부록 A §6·ADR-0011 §4.2: `crates/ontology-pgdiff` + dev `tokio-postgres` 0.7.19 + PG17 서비스 컨테이너, CI 별도 job `rust:pgdiff`) — RLS는 `app.current_user_id()`(미설정·빈 값이면 오류 42501, ADR-0003 §3.3) 사용, G1a 질의를 이 함수로 재실행해 계획·지연 변화 기록 | dev + architect | P1 | Done (REVIEW-HP-033-PGDIFF 승인, m1 런타임 역할 단언 반영 완료) | AP-003 개정(REVIEW-HP-022), AP-003 부록 A, ADR-0003 §10 | 코드·테스트, 갱신된 ONTOLOGY-CORE.md |
| HP-034 | CI·의존성 보강 묶음(리뷰 잔여 대조 2026-12-14): ① REVIEW-RUN03 m4 — ADR-0006 E2 `apps/web` 금지 의존성(DB 드라이버·ORM·KMS SDK·OAuth 토큰 라이브러리) CI 검사 스크립트 + 테스트 ② HP-015 cargo-audit 보조 실행(버전 고정·체크섬, `audit:weekly`에 추가, cargo-deny advisories와 중복 경보 기준) ③ RUN03 n1 — `tokens.json` 누락 시 CI 실패(로컬은 경고 유지 가능) ④ RUN03 n5 — `tower` 버전 표기 `0.5.3` 통일 | dev (클라우드 세션) | P2 | In Review (REVIEW-HP-034 승인 — minor 2건 Dev 처리 중: m1 @supabase/*·better-auth·@better-auth/*·@cloudflare/workers-oauth-provider 규칙 추가, m2 cargo-audit 고정값을 GitHub 릴리스 digest와 교차 확인 — 불가·불일치 시 cargo install --locked) | — | check-ci-policy 규칙 갱신, CI 시간 증가 기록(D-022) |
| HP-035 | 공개 홈 성능 개선(PERF-HP-108 §5): P1 첫 화면 웹폰트 축소 — Design 확정 `FONT-LOADING.md`(v1.3.0): 4파일 시험 106.9 KB, AC A1~A6. 라이선스: Pretendard만 OFL Reserved Font Name 명시(저장소 LICENSE.txt) → 서브셋은 이름 변경(예: "DK Sans Site") 필수로 적용, Barlow Condensed·JetBrains Mono는 저작권 행에 RFN 없음(패키지 LICENSE 확인, 2026-12-14). 서브셋 도구(fonttools 등)는 새 의존성 규칙 적용, P2 폰트 메트릭 보정 또는 `font-display: optional`로 CLS 억제, P3 키 아트 이미지 preload, P4 LCP 후보(해달 초상) 우선순위 조정, P5 `srcset`에서 2560w 제거(안 A 확정 — Design 화질 수용 KEYART-1920-QUALITY-2026-12-14, 1920w AVIF 277.9 KB), P6 `apps/web/perf-budget.json`(예산 단일 원천) + 측정 도구 `apps/web/perf/` 이전·테스트 + `e2e:web` 성능 게이트(slow4g·390·DPR1.75·5회, CLS는 preview 띠 제외), 폰트 로딩 규칙(자체 호스팅·첫 화면 서브셋만 preload·장식 서체 optional/메트릭 보정) | dev + design | P1 | Ready (HP-034 후 착수 — 착수 조건 모두 충족) | HP-108 실측, ADR-0010 §3 개정 1(Lighthouse 미도입) | slow4g 조건에서 LCP·CLS·전송량 재측정 표, Design 확인 |
| HP-009 | 자율 실행 루프 가동 | PM | P0 | Blocked | D-002 (부분: D-013 세션 연속 실행 운영 중) | 합의된 주기로 자율 실행, RUNLOG 기록, 정지 조건 동작 확인 |

## Phase 1 — Portfolio MVP

| ID | 제목 | 담당 | 우선 | 상태 | 의존 |
|---|---|---|---|---|---|
| HP-101 | 포트폴리오 IA·콘텐츠 인벤토리 | PM + design | P0 | Blocked | D-004 |
| HP-102 | 콘텐츠 모델(YAML, ADR-0007 §3.1 — MDX는 ADR 개정으로만 재도입) 및 페이지 템플릿 | dev | P0 | Done | HP-103a에 포함(`apps/web/content/*.yaml` + 검증기) |
| HP-103a | 공개 홈 골격·검증: 라우트(SSG), Quest/빠른 보기(`/cv`) 전환, 콘텐츠 스키마 검증(스킬 해금 규칙, `{{TBD:}}` 차단), 접근성·모션 일시정지 — SPEC-001 AC 기준 | dev + design | P0 | Done (4826d39 round 2, REVIEW-HP-103a M1·M2·m1~m3·n1 반영 — m1 잔여는 HP-103b AC) | HP-003 ✅, HP-012(재작업은 비차단), D-015 O-3·O-7 가역 기본안 |
| HP-103b | 공개 홈 실콘텐츠 반영 | dev + PM | P0 | Blocked | D-004, D-015, HP-103a ✅ | AC 추가(REVIEW-HP-103a m1): CI의 `DK_CONTENT_MODE=preview` 제거, CI에서 production 빌드 통과 |
| HP-107 | Quest 에셋 v1: 「별이 빛나는 밤」 오마주 키 아트(자체 생성), Owner 3D 해달, 에이전트 3D 동물 4종, 출처 기록, 모션 가이드 | design (+ orchestrator 렌더) | P1 | In Review (D-014 Owner 확인) | AC 1·4·5 충족, 2·3·6 부분 → 잔여 갭은 HP-018 |
| HP-108 | 공개 홈 3D 표현 방식: 1단계 정적 렌더 이미지, 2단계 라이브 WebGL은 별도 ADR | architect + design | P1 | In Progress (LCP 실측 완료 2026-12-14 — PERF-HP-108: slow4g LCP 5.2~6.0초 실패, 주원인 웹폰트 384.9 KB. 예산안 Architect 합의 대기, 개선은 HP-035) | ADR-0010 작성(§1 Accepted, §3 성능 예산 Proposed). 반응형 키 아트 세트 960~2400w 완료. LCP 실측은 HP-103a 이후 |
| HP-109 | 에셋 출처·라이선스 기록부 | design | P1 | Done (Run #3) | `docs/design/assets/quest/PROVENANCE.md` — 생성 방식·시드·도구 버전·SHA-256·퍼블릭 도메인 판단(확인 필요) |
| HP-018 | Quest 에셋 v1.1: 렌더 소스 `tools/render/quest` 이전(pnpm workspace·lockfile), `pnpm render:quest` 단일 명령·2회 해시 비교, 모바일 세로 크롭 ≥ 1080×1920, 와이드 ≥ 2560 또는 AC 조정, 마스터 PNG 보관 위치, AVIF 파이프라인, 단일 미리보기 시트 — v1.1 생성 완료: 와이드 2560·모바일 세로 1080×1920·캐릭터 2x, AVIF/WebP 반응형, 단일 명령+lockfile (PROVENANCE §7) | design + dev | P1 | In Review | HP-003 ✅, D-014(캐릭터 교체 시 함께) |
| HP-104 | SEO·OG 이미지·sitemap·RSS | dev | P1 | Blocked | HP-103a (OG 기본 이미지 `og-default.jpg` 준비됨) |
| HP-105 | Contact 폼 스팸 방어(Turnstile) + 알림 | dev | P1 | Blocked | HP-103b, D-003 |
| HP-106 | 커스텀 도메인 연결 | Owner + dev | P0 | Blocked | D-003 |

## Phase 2 이후 (에픽 수준)

| ID | 에픽 | Phase |
|---|---|---|
| HP-E2 | 계정·인증·세션·계정 삭제/내보내기·개인정보 처리방침 | 2 |
| HP-E3 | Connector 프레임워크·토큰 금고·동기화 잡·첫 커넥터 2종 | 3 |
| HP-E4 | Ontology 스키마·Identity resolution·의미 검색·비서 Q&A·일일 브리핑 | 4 |
| HP-E5 | 초대 기반 Beta·운영 모니터링·앱 심사 대응 | 5 |
