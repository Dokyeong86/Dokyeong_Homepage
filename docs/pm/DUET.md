# DUET — Owner ↔ PM · Architect 결정 큐

> 답변 방법: 각 항목의 `Owner 답변`에 한 줄로 적거나(예: "A로 진행"), 채팅으로 답하면 PM이 반영한다.
> 답변된 항목은 PM이 ADR/백로그에 반영 후 하단 **Resolved**로 옮긴다. 동시에 열린 질문은 5개 이하로 유지한다.

## Open

### D-001 애플리케이션 기술 스택 (→ ADR-0002) · 막는 작업: HP-002, HP-003, HP-005
**현황 (2026-12-12, 2차)**: v3 방향·마이크로서비스·Cloudflare 우선·L1 하이브리드는 확정(Resolved). 남은 확인 2건 — Architect 제안서 [`../architecture/proposals/AP-002-rust-cloudflare-first-balance.md`](../architecture/proposals/AP-002-rust-cloudflare-first-balance.md):

| # | 결정 항목 | Architect 권고 |
|---|---|---|
| 1 | 언어 구성 | Rust 단일 백엔드 + TypeScript(웹 UI·데스크톱 UI·Cloudflare Gateway Worker) |
| 2 | 장기/단기 균형 원칙 | 지금 고정(언어·계약·인증 표준·데이터 소유·Ontology 모델·보안·관측성·이식성) / 최소 구현(배포 단위·환경·데스크톱) / 트리거 기반 연기(AWS·Kafka·메시·그래프 DB) |

PM 관점 의견: Phase 1 포트폴리오를 백엔드 없이 먼저 공개하는 순서에 동의. Rust 서비스는 Phase 2부터 도입되므로 Phase 0~1 일정에는 영향 없음.

<details><summary>AP-001 권고(Go 기본 + Rust 지정) — AP-002로 대체</summary>

AP-001: [`../architecture/proposals/AP-001-backend-microservices-local-compute.md`](../architecture/proposals/AP-001-backend-microservices-local-compute.md)

</details>

<details><summary>v3 권고 원문 (Java/Spring 기반, 백엔드 언어는 재검토로 대체)</summary>

**PM 권고 v3 (2026-12-12, Owner 기준 변경 반영): Cloudflare 엣지 + Java 25/Spring Boot + PostgreSQL + Next.js(UI·BFF) + OIDC, OCI 컨테이너 실행** — [`analysis/D-001-v3-enterprise.md`](analysis/D-001-v3-enterprise.md)

</details>

<details><summary>이전 권고 v2 (비교용)</summary>

**PM 권고: A — TypeScript + React Router(framework mode) + Hono, 단일 Cloudflare Worker**

> 2026-12-12 Owner 기준(강력함·보안·범용성·미래성) 반영 평가: [`analysis/D-001-stack-evaluation.md`](analysis/D-001-stack-evaluation.md) — 계층 분리 원칙(v2) 추가, 결정 필요 4개 항목
> RSC vs 권고안 강점·약점 비교 및 추천 이유: [`../adr/0006-server-boundary-no-rsc.md`](../adr/0006-server-boundary-no-rsc.md)

| 기준 | A. React Router + Hono | B. Next.js + OpenNext(Cloudflare) | C. Astro + React islands + Hono |
|---|---|---|---|
| Workers 런타임 적합성 | Cloudflare Vite plugin으로 로컬 개발도 workerd에서 실행 → dev/prod 동작 일치 | 어댑터 경유, Node 호환 레이어 의존, 번들 크기 제한 관리 필요 | 공식 어댑터, 콘텐츠 사이트에 최적 |
| Portfolio(정적 콘텐츠) | prerender 지원, 충분 | 강함 | 가장 강함 |
| Platform(로그인 앱·실시간 UI) | loader/action + SPA 전환, 강함 | 강함 | 앱형 UI는 구조가 복잡해짐 |
| Durable Objects / Agents SDK 결합 | 같은 Worker에서 바인딩 직접 사용 | 가능하나 별도 Worker 분리가 필요할 수 있음(확인 필요) | 가능 |
| Legacy 재사용 | 낮음 | 중간(기존 Next.js) | 낮음 |
| 되돌리기 비용 | 중 | 중 | 중 |

- 공통: 언어 TypeScript(strict), 검증 Zod, ORM Drizzle, 테스트 Vitest(+Workers pool) / Playwright, 패키지 매니저 pnpm.
- Legacy는 더미 데이터(예: 홍길동 이력) 중심이라 B의 재사용 이점은 제한적이라고 판단.
- 2026-12-12 npm 기준 최신: react-router 8.5.x, hono 5.0.x, @cloudflare/vite-plugin 2.0.x, next 16.5.x, @opennextjs/cloudflare 1.21.x, astro 7.5.x. 스캐폴딩 시 호환성 재확인.

</details>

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
| D-006 | 데이터 저장소 (ADR-0003) | Phase 2 착수 전 | D1(전역) + 사용자별 Durable Object(SQLite, Ontology) + Vectorize + R2 |
| D-007 | 인증 방식 (ADR-0004) | Phase 2 착수 전 | Better Auth(자체 호스팅) + Passkey + Google/GitHub OAuth, 관리자 영역은 Cloudflare Access 추가 |
| D-008 | 첫 3rd-party 커넥터 우선순위 | Phase 3 착수 전 | Google Calendar, GitHub 우선(Restricted scope 회피), Gmail은 앱 심사 요건 확인 후 |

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
