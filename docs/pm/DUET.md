# DUET — Owner ↔ PM · Architect 결정 큐

> 답변 방법: 각 항목의 `Owner 답변`에 한 줄로 적거나(예: "A로 진행"), 채팅으로 답하면 PM이 반영한다.
> 답변된 항목은 PM이 ADR/백로그에 반영 후 하단 **Resolved**로 옮긴다. 동시에 열린 질문은 5개 이하로 유지한다.

## Open


### ⚠ D-020-1 (즉시) GitHub `main` 브랜치 보호 미설정 · 근거: Architect 인계 `docs/architecture/briefs/ARCH-HANDOFF-2026-12-13.md` §2
**현황**: GitHub API 확인 결과 `main` 보호 없음(`protected=false`, ruleset 0). 클라우드 세션 3개(PO·Architect·Design)가 push 권한을 가진 상태.
**권고**: 지금 GitHub `main` 보호를 켜거나(`docs/dev/BRANCH_PROTECTION.md`는 GitLab판으로 바뀌었으므로 GitHub에서는 "PR 필수 + force push·삭제 금지"만 설정), gitlab.com 가져오기 직후 GitHub 저장소를 보관(Archive) 처리.

**Owner 답변 (2026-12-13):** PC 사용 가능할 때 진행(gitlab.com 가져오기와 함께). 그 전까지 클라우드 세션은 GitHub `main`에 push하지 않는다(PO·Architect·Design 모두 역할 브랜치만 사용).

---

### D-014 캐릭터 세부 설정(해달·에이전트 동물 배정) · 관련 작업: HP-107 · **가역적·저비용 — 답이 없으면 권고안으로 시안 진행, 시안 확인 후 교체 가능**
**1차 렌더 완료 (2026-12-12, Orchestrator)** — 아래 구성으로 렌더해 랜딩 시안에 적용. 이미지를 보고 교정 지시 주시면 교체합니다.

| 캐릭터 | 1차 렌더 | 근거 | PM 초안 대비 |
|---|---|---|---|
| Owner | 해달 — 블루 스카프, 지표 차트 태블릿, 금색 배지 | 해달의 도구 사용 습성 + Instrument Blue | 재킷·노트북 → 스카프·태블릿(실루엣 가독성) |
| PM (Scribe) | 부엉이 — 금테 안경, 두루마리 | 조망·기록 | 동일 |
| Architect (Builder) | 비버 — 안전모, 설계도 | 구조물 건축 | 동일 |
| Dev (Smith) | 레서판다 — 고글, 망치 | 손재주, Rust 마스코트(게)와 혼동 회피 | 너구리 → 레서판다(색 대비가 커서 파티에서 구분 쉬움) |
| Design (Painter) | 토끼 — 베레모, 붓·팔레트 | 화가 원형 | 카멜레온 → 토끼(귀여움·실루엣 가독성) |

미리보기: `docs/design/assets/quest/preview/characters-sheet.jpg`, 출처 기록: `docs/design/assets/quest/PROVENANCE.md`, 컨셉 보드 "Landing v2 · Business RPG".

**Owner 답변:**

---

### D-002 자율 개발 루프 실행 방식·주기, Duet 채널 (→ ADR-0005) · 막는 작업: HP-009
**PM 권고: (c) — Claude Code 클라우드 예약 작업으로 1일 1회 시작, Phase 1에서 GitHub Actions 추가 검토**

| 선택지 | 내용 | 필요 조치 | 비용/리스크 |
|---|---|---|---|
| (a) Claude Code 예약 작업 | 정해진 시각에 새 클라우드 세션이 CLAUDE.md §3 프로토콜 실행 → PR 생성 | Owner 승인 1회. 새 세션에 저장소가 체크아웃되는지 1회 검증 필요 | 설정 간단. 구독 사용량 소모 |
| (b) GitHub Actions + Claude Code Action | cron 실행 + Issue/PR에서 `@claude` 멘션으로 대화형 Duet | 저장소 Secret에 API 키 등록(Owner) | API 사용량 별도 과금, 워크플로 권한 설계 필요 |
| (c) a로 시작 → b 추가 | 단계적 확장 | a의 조치 → Phase 1에 b | 권고 |

- 루프 파라미터 권고: 1일 1회, 런당 작업 ≤ 2개, 미머지 에이전트 PR ≥ 3이면 구현 중지, **머지는 Owner만**.
- Duet 채널 권고: Phase 0은 이 파일(DUET.md) + 채팅. (b) 도입 시 GitHub Issues `duet` 라벨로 이전.

**Owner 답변:**
> 부분 진행 (2026-12-12, D-013): 당분간 **세션 연속 실행**(Owner가 연 세션에서 PM 중심으로 토큰 소진 시까지 진행, 세션 브랜치 커밋)으로 운영. 예약 실행(a)·GitHub Actions(b) 도입 여부와 주기는 미결 — 이 항목은 Open 유지.

---

### D-003 Cloudflare 계정·도메인 (→ ADR-0001) · 막는 작업: HP-005, HP-106
**PM 권고: 보유 도메인을 Cloudflare DNS로 이전/연결, 연결 전까지는 `*.workers.dev`로 preview 운영**

확인 요청:
1. Cloudflare 계정 보유 여부 / 사용할 플랜(Free로 시작 가능 여부는 사용 기능에 따라 다름 — Queues 등 일부는 유료 플랜 필요 가능, 확인 필요)
2. 사용할 도메인 보유 여부(보유 / 신규 구매 / 당분간 workers.dev)
3. 배포용 API 토큰은 **Owner가 직접** GitHub Secrets에 등록(에이전트는 값을 열람하지 않음). 필요 권한 목록은 HP-005에서 PM이 제공.
4. 현재 Vercel 프로젝트 연동은 제거해도 되는지

**Owner 답변:**

---

### D-004 포트폴리오 콘텐츠 원천과 공개 범위 · 막는 작업: HP-101
**PM 권고: 이력서/경력기술서 원본을 제공받아 PM이 구조화 초안 작성 → Owner 교정**

현 legacy About 페이지는 더미 데이터로 확인됨. 확인 요청:
1. 원천 자료 형태(이력서 파일, LinkedIn, 기존 제안서/보고서 중 공개 가능 부분 등)
2. 현 재직사(Dental AI SW) 관련 공개 범위 — 회사명·제품명·성과 수치 공개 가능 여부(NDA/사내 규정 확인 필요)
3. 연락처 노출 방식 — 권고: 이메일 직접 노출 대신 Contact 폼(스팸 방어 포함)
4. 포트폴리오에 Platform(이 제품) 개발 과정을 "Build in public" 형태로 공개할지

**Owner 답변:**

---

### D-005 사이트 언어
**PM 권고: Phase 1은 한국어 우선 + i18n 구조만 준비, About·Works 영문판은 Phase 1 후반**

| 선택지 | 장점 | 비용 |
|---|---|---|
| 한국어 단일 | 콘텐츠 작업 최소 | 해외 파트너·채용 대응 제한 |
| 한국어 + 핵심 페이지 영문 | 해외 영업·파트너 대응 | 콘텐츠 2배(핵심만) |
| 전면 이중 언어 | 일관성 | 콘텐츠·유지보수 비용 큼 |

**Owner 답변:**

---

## Queued (Open 슬롯이 비면 순차 등록)

| ID | 주제 | 필요 시점 | PM 초기 권고(요지) |
|---|---|---|---|
| D-006 | 데이터 저장소 — 근거 **AP-006 §2**(D-028) · ⚠ **ADR-0003 Accepted 원칙(PostgreSQL 중심) 개정 → Owner 명시 승인 필요** — ✅ **2026-12-13 Owner 결정 → Resolved 참조** | Phase 2 착수 전 | **Architect 재제안 3**: 서비스별 D1 + 사용자별 Durable Object(SQLite) Ontology + Vectorize(사용자 = namespace) + R2. PostgreSQL은 향후 이전 대상(이벤트 재생 + Hyperdrive). 사용자별 물리 분리로 격리 강화, 추가 고정비 거의 없음. 답변 예: "개정 3 승인" / "보류" |
| D-007 | IdP — 근거 **AP-006 §4**, 선행 D-003 — ⏳ 미결. D-006이 PostgreSQL로 정해져 IdP 저장소도 PostgreSQL 기준으로 Architect 재조정(HP-028) — ✅ **2026-12-13 Owner 결정 → Resolved** | Phase 2 착수 전 | **Architect 재제안 4**(AP-007 §4): 전용 IdP Worker(Better Auth) + PostgreSQL `idp` DB(Hyperdrive, 캐시 끔), 표준 OIDC로만 연동. OIDC 적합성 PoC C2 실패 시 IdP 컨테이너 예외(ZITADEL) 재상정. 답변 예: "C2 PoC 진행" |
| D-008 | 첫 3rd-party 커넥터 우선순위 | Phase 3 착수 전 | Google Calendar, GitHub 우선(Restricted scope 회피), Gmail은 앱 심사 요건 확인 후 |


### Queued 추가 (2026-12-12, Orchestrator)
| ID | 주제 | 필요 시점 | 권고 |
|---|---|---|---|
| D-015 | 공개 홈 SPEC-001 결정 O-1~O-9 (`docs/specs/SPEC-001-public-home.md` §8) | HP-103b 착수 전 | O-3 빠른 보기 경로 `/cv`, O-7 canonical `/quests/[slug]`은 가역 항목이라 권고안으로 진행. 나머지(콘텐츠 원천·언어·분석 도구·Contact 폼·연차/지역 공개 등)는 D-004·D-005와 함께 결정 |
| D-022 | CI 예산(D-036으로 GitHub Actions 기준 재정의): 저장소 공개 범위에 따라 달라짐 — 공개 저장소는 표준 runner 무료로 알려짐, 비공개는 계정 플랜별 월 한도(확인 필요). 기본안: PR 미리보기 배포는 수동 실행, 무거운 job은 변경 경로 조건. 유료 분 구매는 Owner 결정 | 첫 GitHub Actions 실행 실측 후 + 공개 범위 결정 후 | ADR-0013(GitHub Actions판) |
| D-016 | Phase 1 웹 실행 방식: 정적 export (ADR-0007) | HP-003 | 가역 항목 — 답이 없으면 권고안(정적 export)으로 진행 |
| D-017 | Phase 2 BFF 위치: Gateway Worker가 BFF 담당(B2) — v3의 "Next.js = UI + BFF" 정의 변경 (ADR-0006) | Phase 2 착수 전 | Architect 권고 B2, Owner 확인 필요 |
| D-018 | token-vault·키 관리 — 근거 **AP-006 §5** · ⚠ **ADR-0004 §1 Accepted 원칙(HSM 기반 KMS) 개정 → Owner 명시 승인 필요** — ✅ **2026-12-13 Owner 결정 → Resolved 참조** | Phase 3 착수 전 | **Architect 재제안 3**: vault Worker + D1 `vault` + KEK = Secrets Store(+분할 키), WebCrypto 봉투 암호화. HSM 아님. Gmail 등 restricted scope·기업 고객 요구 시 외부 KMS로 전환(트리거 명시) |
| D-019 | Phase 4 전: 로컬 모드 기기·복구 키 동시 분실 시 복구 불가 정책 수용 여부, 코드 서명 인증서(유료) 승인 시점 (ADR-0009) | Phase 4 착수 전 | — |
| D-024 | Rust 서비스 실행·데이터 접근 경로 — 근거 **AP-006 §3** · ⚠ **AP-002·ADR-0007 변경 수반** — ✅ **2026-12-13 Owner 결정 → Resolved 참조** | Phase 2 착수 전 | **Architect 재제안 3 — R3**: Workers/Durable Objects = TypeScript 껍데기 + Rust 도메인(Wasm), Containers는 무거운 작업만, 데이터 접근은 Worker 경유 RPC. Rust 단일 도메인 언어 원칙 유지. 대안 R1(Containers 유지) |
| D-027 | ~~GCP 계정·PoC 예산~~ — **종료 제안**(D-028로 GCP 불필요) | — | Owner 확인 시 Resolved로 이동 |
| D-029 | 국내 데이터 상주 — 근거 **AP-006 §6** — ⏳ 미결. PostgreSQL 제공자의 서울 리전 여부(HP-028)에 따라 선택지 변동 가능 | Phase 2 공개 전 | **Architect 재제안 (a′)**(AP-007 §5): 저장 원본은 서울 PostgreSQL, 엣지 처리·큐·R2는 규칙(캐시 끔, 큐에 ID만, R2 암호화)으로 최소화 + 처리방침 고지. 엣지 처리·암호화 국외 저장의 국외 이전 해당 여부는 **법률 확인 필요**. 답변 예: "(a′), 법률 검토 요청" |
| D-032 | Ontology 그래프 저장소 — 근거 **AP-008**(Architect 비교, HP-031) — ✅ **2026-12-13 Owner 결정: ②, G1 PoC 진행** → Resolved | Phase 4 착수 전 | **Architect 권고 ②**: PostgreSQL 원본 + 트리거 충족 시 Neo4j 읽기 프로젝션. 지금은 그래프 DB 미도입, 그래프 알고리즘은 사용자 단위로 Rust(Wasm) 메모리 내 계산(추가 비용 0). 근거: ① 사용자 격리 — Neo4j 다중 DB는 Enterprise·Aura Business Critical 이상에서만 GA, 단일 DB 접근 제어는 fail-open이고 벡터·전문 인덱스에 보안 필터 공백(공식 문서) ② 데스크톱 로컬 모드와 원본 모델 일원화 ③ 그래프가 사용자 단위로 작아 그래프 DB 이점 제한(가정 → PoC G1 실측) ④ 추가 비용 0. Apache AGE는 후보 PG 제공자에서 제공 미확인으로 현재 불가. 범용성: GQL·JSON-LD는 저장소와 독립. 트리거 T1~T4: 3홉 질의 지연, 사용자 노드 10⁶ 초과, GDS급 알고리즘 요구, GraphRAG 품질 미달. 답변 예: "②, G1 PoC 진행" / "① Neo4j 원본 검토 계속(Aura 가입 승인)" |
| D-030 | 관리형 PostgreSQL 허용 범위 — 근거 AP-007 §6 — ✅ **2026-12-13 Owner 결정 → Resolved** | D-006 후속 | Hyperdrive 연동 관리형 PostgreSQL 후보는 하부가 GCP(PlanetScale 서울) 또는 AWS(Supabase 서울). D-026·D-028을 "우리 AWS/GCP 계정을 직접 운영하지 않음"으로 해석해 **관리형 SaaS는 허용**할지. Architect 권고: 허용. 답변 예: "허용" / "국내 CSP만" |
| D-031 | D-006 후속 — PostgreSQL 제공자 — 근거 AP-007 §2 — ✅ **2026-12-13 Owner 결정 → Resolved** | Phase 2 착수 전 | **Architect 권고**: PlanetScale Postgres 서울(Cloudflare 계정에서 생성·청구), 클러스터 2개(main·vault), 약 US$10/월 + 사용량. PoC D1 게이트(서울 beta·저장 암호화·verify-full·PITR·pgvector) 실패 시 Supabase 서울. 답변 예: "PlanetScale PoC" / "Supabase로" |
| D-034 | **Dev 실행 위치 — 클라우드 세션 운영 확정 여부**(D-023 개정) — 장단점: [`analysis/D-034-dev-cloud.md`](analysis/D-034-dev-cloud.md) | Cloudflare 실환경 PoC(HP-029) 착수 전 | **PM·PO 권고: 하이브리드 — Architect 동의**(D-034-architect-opinion: CI PoC 조건 C1~C5) — 코드·테스트·로컬 PoC는 클라우드 Dev 세션(현행), Cloudflare 실환경 배포는 GitLab CI 경유(토큰은 CI 변수에만, 클라우드 세션에 두지 않음 — ADR-0005 §4.1), Owner PC는 Dev Container·데스크톱(L1) 확인만. 답변 예: "하이브리드" / "Dev 클라우드 전용" / "PC 복귀" |

### Queued 추가 (2026-12-13, PM — Run #3 검수)
| ID | 주제 | 필요 시점 | PM 권고 |
|---|---|---|---|
| D-020 | **Owner GitHub 수동 작업 4건** (에이전트는 저장소 설정·외부 계정 권한 없음). 근거: [`REVIEW-RUN03-acceptance.md`](reviews/REVIEW-RUN03-acceptance.md) §3·§6 | 첫 PR 머지 전 | 1) **브랜치 보호**: [`docs/dev/BRANCH_PROTECTION.md`](../dev/BRANCH_PROTECTION.md) 옵션 A(PR 필수, 승인 수 0, 필수 체크 7개, force push·삭제 금지)로 설정 — 권고: 지금 수행. 2) **Vercel 프로젝트 연동 해제**(D-003-4와 동일 사안) — 권고: 해제. `vercel.json`은 이미 제거됨. 3) **`legacy-v0` 태그** 생성 yes/no — 권고: yes(명령은 `docs/dev/LEGACY.md`, 기준 SHA `ddad6bb`; 태그 없이도 SHA로 복원 가능하므로 가역·저비용). 4) **에이전트용 별도 GitHub 계정(또는 App)** yes/no — 권고: 지금은 no(옵션 A로 시작, HP-009 자율 루프 확정 시 재검토). yes면 외부 계정·권한 생성이 필요해 정지 조건 해당. 한 줄 답변 예: "1·2 완료, 3 yes, 4 no" |

> 2026-12-13 PM 메모: D-006·D-007의 "PM 초기 권고"(D1·Durable Objects / Better Auth)는 ADR-0003·0004 개정 2(PostgreSQL 중심 / OIDC 표준 IdP)로 대체되었다. Open 등록 시 Architect 보강안(`docs/architecture/briefs/RUN-03-constraints.md` "DUET 등록용 문안": D-006 = AWS RDS for PostgreSQL(서울) + AWS KMS, 비용 견적 후 결정 / D-007 = 관리형 OIDC IdP + 커스텀 도메인, PoC로 확인)을 기준으로 다시 쓴다.
> 2026-12-13 PM 메모: ADR-0007 §3.1(정적 export)은 ADR 상태가 Accepted로 표기되어 있으나 D-016으로 Owner 확인이 남아 있다. D-016 답변 시 ADR-0003/0004 원칙부 Accepted 범위도 함께 확인 요청한다(HP-011 AC1).

## Resolved

| ID | 결정 | 일자 | 반영 위치 |
|---|---|---|---|
| D-000 | 호스팅 Cloudflare, 형상관리 GitHub, Zero-base 재구축, PM/Dev/Design 에이전트 분리 | 2026-12-12 | ADR-0001, CLAUDE.md |
| D-001a | 스택 방향 v3(엔터프라이즈 표준 구성: 보안·안정성·확장성 우선) 동의 | 2026-12-12 | analysis/D-001-v3-enterprise.md |
| D-001b | 구조는 마이크로서비스 | 2026-12-12 | AP-001 §2 |
| D-010 | Architect agent를 PM과 독립 구성 | 2026-12-12 | `.claude/agents/architect.md`, CLAUDE.md §2 |
| D-001c | 실행 환경 Cloudflare 우선, 향후 AWS 이전 검토(포트폴리오 → 본격 서비스 대응) | 2026-12-12 | AP-002 §2 |
| D-001d | 사용자 PC 연산 L1 하이브리드 | 2026-12-12 | AP-001 §3 |
| D-001e | 장기 지향 + 단계적 균형을 설계 원칙으로 | 2026-12-12 | AP-002 §3 |
| D-011 | 디자인 컨셉 A(Instrument) 채택. 단, 공개 홈(랜딩·포트폴리오)은 그래픽·애니메이션·캐릭터 중심의 RPG 월드 → 2차 지시로 **실사 기반 시네마틱 비즈니스 RPG**(픽셀 v1 보관), 로그인 후 업무툴은 Instrument. 디자인 시스템은 Design agent가 소유·발전 | 2026-12-12 | `docs/design/CONCEPT.md` §10, 컨셉 보드 |
| D-021 | ~~형상관리·CI/CD를 **gitlab.com**으로 전면 이전(A안). PC = 개발 환경(에이전트는 PC의 Claude Code로 운영), gitlab.com = 원본·CI/CD, Cloudflare = 운영 서빙~~ **→ D-036으로 취소/대체(2026-12-15)**: GitHub 저장소 + GitHub Actions 유지 | 2026-12-13 | ADR-0001 개정, CI/CD ADR 신규(HP-020) |
| D-021a | ~~배포는 GitLab CI에서 wrangler로(Workers Builds 미사용), 운영 배포는 main 파이프라인 성공 후 **수동 승인 버튼**~~ **→ D-036으로 취소/대체(2026-12-15)**: 배포는 GitHub Actions + wrangler, 운영 배포는 Environment `production` Required reviewers = Owner | 2026-12-13 | HP-020 |
| D-021b | ~~MR 미리보기 URL은 Cloudflare Access 뒤(허용: Owner 계정 — 이메일은 Cloudflare Access 정책에만 설정, 저장소 미기록), noindex~~ **→ D-036으로 취소/대체(2026-12-15)**: PR 미리보기로 명칭만 변경, Access·noindex 유지 | 2026-12-13 | HP-020, HP-005 |
| D-021c | ~~GitLab 예약 파이프라인으로 Claude 자율 실행 **하지 않음** — 에이전트는 PC Claude Code에서만 실행~~ **→ D-036으로 취소/대체(2026-12-15)**: 원칙 유지 — GitHub Actions에서 에이전트 실행 금지 | 2026-12-13 | ADR-0005 개정 |
| D-021d | ~~GitHub → gitlab.com 저장소 이전은 Owner가 직접 진행("GitHub에서 가져오기")~~ **→ D-036으로 취소/대체(2026-12-15)**: 불필요(가져오기 없음) | 2026-12-13 | 이전 가이드(HP-020) |
| D-023 | 에이전트 실행 위치 변경(D-021c의 "PC 전용" 대체): **Dev만 Owner PC**(개발 환경 구성 목적), **Architect·Designer는 각각 별도 클라우드 Claude Code 세션**(Architect: `arch/session-intake` 브랜치 — PO 브랜치 기준, Designer: `design/` 브랜치). 역할 브랜치의 반영은 PO 세션이 결정, main 머지·운영 배포는 Owner만. GitLab CI에서 에이전트 실행 금지는 유지 | 2026-12-13 | ADR-0005 개정 2, CLAUDE.md §2 |
| D-025 | ~~CODEOWNERS GitLab 사용자명 = `dkyeom`. D-020-1(GitHub main 보호)과 gitlab.com 가져오기는 Owner PC 사용 가능 시 진행~~ **→ D-036으로 취소/대체(2026-12-15)**: CODEOWNERS는 `.github/CODEOWNERS`, GitHub 사용자명 기준(저장소 소유 계정 `Dokyeong86` — Owner 확인 필요) | 2026-12-13 | `.gitlab/CODEOWNERS`, GITLAB-MIGRATION §12 |
| D-026 | **AWS는 차후 단계로 미룸** — 현재 Phase에서는 AWS 리소스(RDS·KMS·Cognito·ECS 등)를 쓰지 않는다. HP-023(AWS 비용 견적)·HP-025(AWS PoC) 보류. D-006·D-007·D-018·D-024는 **AWS 제외 조건으로 Architect 재제안 필요**(HP-026). D-001c(Cloudflare 우선, 향후 AWS 검토)와 일치 | 2026-12-13 | BACKLOG HP-023·025·026 |
| D-020-2 | Vercel Git 연동 정지(Owner 2026-12-14 — 에이전트 push마다 Preview 배포 실패·메일 발생, 12-13 하루 105건). Vercel 프로젝트 2개(`dokyeong-homepage-pxxf`, `dokyoeong-homepage`) 삭제 여부는 미정 | 2026-12-14 | DUET(이 행) |
| D-035 | Phase 2 데이터 PoC는 **무료 경로**: 로컬 Docker PostgreSQL(Dev 클라우드 세션) 또는 Owner PC PostgreSQL + Cloudflare Tunnel(Hyperdrive 사설 DB)로 Dev agent가 진행. 유료 DB(PlanetScale·Supabase Pro)·Supabase Free 미사용. 유료 전환은 결과를 보고 D-031 재평가 | 2026-12-14 | `docs/pm/briefs/DEV-POC-LOCAL-02.md`, HP-029 |
| D-037 | **GitHub 저장소 공개 범위** — 근거 `analysis/D-036-gitlab-to-github.md` §6.1, `architecture/briefs/HP-036-constraints.md` §0·§9 | HP-036 첫 실행·`main` 보호 설정 전 | **Architect 권고 (P) 공개 유지 + 공개 내용 점검, PM 동의**(PM 첫 권고 "비공개 전환"은 철회: 비공개 + Free는 `main` 보호·Environment 시크릿·Required reviewers를 쓸 수 없음 — GitHub 문서). 대안 (Q) 비공개 + GitHub Pro(유료, Required reviewers 불가 → 대체 통제). 함께: 커밋 이력에 Owner 개인 Gmail 20건 공개 — 향후 noreply 설정 권고. 답변 예: "(P) 공개 유지" / "(Q) Pro 결제" |
| D-036 | **GitLab 이전 취소, GitHub 유지**(Owner 2026-12-15, 선택지 1). D-021·D-021a~d·D-020-4 취소/대체, D-020-1(GitHub `main` 보호) 즉시 필요, D-022·D-025 재정의. 후속: ADR-0001·0005·0013 개정(Architect), `.gitlab-ci.yml` → `.github/workflows` 재이식·check-ci-policy 재작성·CODEOWNERS·PR 템플릿(Dev, HP-036), CLAUDE.md §2·§4 갱신. 저장소 공개 범위·브랜치 보호는 Owner가 설정(조치 목록: `analysis/D-036-gitlab-to-github.md` §6) | 2026-12-15 | `analysis/D-036-gitlab-to-github.md`, BACKLOG HP-036 |
| D-020-4 | ~~클라우드 세션(PO·Architect·Design·Dev)의 GitLab push 자격 증명 = **A안: 별도 봇 계정**(이 프로젝트에만 Developer 역할, PAT `read_repository`·`write_repository`, 만료 ≤ 30일). 토큰은 Claude Code 클라우드 환경의 네트워크 시크릿(`gitlab.com`, basic)으로만 저장 — 저장소·채팅·환경 변수 금지. 봇 계정 생성·초대·토큰 발급은 Owner~~ **→ D-036으로 취소/대체(2026-12-15)**: 불필요 — 클라우드 세션은 Claude GitHub App으로 역할 브랜치에 push(main 보호 필수, D-020-1) | 2026-12-13 | ADR-0005 §4.1, GITLAB-MIGRATION §13 |
| D-006-확인 | Owner 원문 "posture 사용" = **PostgreSQL** 확정 | 2026-12-13 | ADR-0003 §10, AP-007 |
| D-033 | **ADR-0012 Ontology 코어 승인** — 범위: 결론 표(UUIDv7·HLC·집합 기반 접기·사용자 교정 우선·단일 소유자 그래프·의존성 제한·서버에서 전체 그래프 비적재). Proposed 유지: 매칭 가중치·임계값 기본값, schema.org 정렬 3종, 압축 시점 | 2026-12-13 | ADR-0012(Accepted 범위 표기 — Architect), REVIEW-HP-022 §4 Q4 |
| D-028 | **GCP도 차후로 미룸 — Phase 2 데이터·인증은 Cloudflare 연동 DB 우선**(D1, Durable Objects SQLite, KV, R2, Vectorize, Secrets Store, 외부 PostgreSQL은 필요 시 Hyperdrive 경유). AWS·GCP는 이전 경로로만 유지. D-006·007·018·024·027의 AP-004/AP-005 권고는 보류, **Cloudflare 네이티브 기준 Architect 재제안(HP-027)** | 2026-12-13 | BACKLOG HP-023·025·027, ADR-0003 재검토 |
| D-006 | **DB = PostgreSQL** (Owner 답변 "posture 사용" → PostgreSQL로 해석, 이의 시 정정). ADR-0003의 PostgreSQL 중심 원칙 **유지**, AP-006의 D1 중심 저장소안(ADR-0003 §9 개정 3 초안)은 **채택하지 않음**. Cloudflare 연동(Hyperdrive) 관리형 PostgreSQL 제공자 선정은 HP-028(AWS·GCP 직접 계정 운영은 D-026·D-028에 따라 차후) | 2026-12-13 | ADR-0003 유지, HP-028 |
| D-018 | **권고대로**: vault Worker + KEK = Cloudflare Secrets Store(+분할 키), WebCrypto 봉투 암호화. HSM 아님 → **ADR-0004 §1 개정 승인**. 외부 KMS 전환 트리거(restricted scope·기업 고객 요구) 포함. vault 저장소는 D-006(PostgreSQL)에 맞춰 Architect가 재조정 | 2026-12-13 | ADR-0004 §1 개정(Architect) |
| D-024 | **권고대로 R3**: Workers/Durable Objects = TypeScript 껍데기 + Rust 도메인(Wasm), Containers는 무거운 작업만, 데이터 접근은 Worker 경유(Hyperdrive 바인딩과 정합). **AP-002·ADR-0007 변경 승인** | 2026-12-13 | AP-002·ADR-0007 개정(Architect) |
| D-032 | Ontology 그래프 저장소 = **② PostgreSQL 원본 + 트리거(T1~T4) 충족 시 Neo4j 읽기 프로젝션**, 그래프 알고리즘은 사용자 단위 Rust 메모리 내 계산. **G1 PoC 진행**(로컬 G1a 먼저, 클라우드 경로 G1b는 D-003·D-031 후). G2(AuraDB 비교)는 미진행 | 2026-12-13 | AP-008, HP-029, DEV-LOCAL-01 T3 |
| D-030 | 하부가 AWS/GCP인 **관리형 SaaS는 허용**(D-026·D-028은 "우리 AWS/GCP 계정을 직접 운영하지 않음"으로 해석) | 2026-12-13 | AP-007 §6 |
| D-031 | PostgreSQL 제공자 = **PlanetScale Postgres 서울 PoC 진행**(Cloudflare 계정에서 생성·청구, main·vault). PoC D1 게이트 실패 시 Supabase 서울 | 2026-12-13 | AP-007 §2, HP-029 |
| D-007 | IdP = 전용 IdP Worker(Better Auth) + PostgreSQL `idp`, **PoC C2 진행**(OIDC 적합성), 실패 시 IdP 컨테이너 예외(ZITADEL) 재상정 | 2026-12-13 | AP-007 §4, HP-029 |
| D-001f | 언어 구성 Rust(백엔드) + TypeScript(UI·Cloudflare 연결 계층), AP-002 균형 원칙 전체 동의 | 2026-12-12 | AP-002 → HP-011에서 ADR 반영 |
| D-012 | 공개 홈 이미지 원천: (1) Owner 초상 = Owner를 상징하는 **가상 3D 해달 캐릭터**(실사 인물 사진 미사용), (2) 키 아트 = 반 고흐 「별이 빛나는 밤」(1889) **약간 변형한 오마주**를 자체 생성(작가 1890년 사망으로 원작은 퍼블릭 도메인으로 판단되나, 특정 사진 복제본의 권리는 국가별로 다를 수 있어 **확인 필요** → 복제 사진을 쓰지 않고 자체 생성), (3) 에이전트 초상 4종 = **귀여운 3D 동물 캐릭터**("AI 에이전트 캐릭터" 표기) | 2026-12-12 | BACKLOG HP-107·HP-108, `docs/pm/briefs/RUN-03.md`, CONCEPT §10.2 갱신은 design(HP-107) |
| D-013 | 자율 실행 지시(Run #3): "PM을 중심으로 각종 agent들을 총괄하여 토큰을 모두 소비할 때까지 업무 진행" → 이번 세션은 연속 자율 실행. 모든 작업은 세션 브랜치에 커밋(Owner 요청 전 PR 없음) → 미머지 PR WIP limit 비적용, "런당 작업 ≤ 2개" 제한은 이 세션에 한해 완화. 머지·main 반영은 여전히 Owner만 | 2026-12-12 | RUNLOG Run #3, D-002(부분) |
