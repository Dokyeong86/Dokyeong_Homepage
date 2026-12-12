# DUET — Owner ↔ PM · Architect 결정 큐

> 답변 방법: 각 항목의 `Owner 답변`에 한 줄로 적거나(예: "A로 진행"), 채팅으로 답하면 PM이 반영한다.
> 답변된 항목은 PM이 ADR/백로그에 반영 후 하단 **Resolved**로 옮긴다. 동시에 열린 질문은 5개 이하로 유지한다.

## Open

### D-012 공개 홈 실사 이미지 원천 (→ CONCEPT.md §10.2) · 막는 작업: HP-107
**Design agent 권고: Owner 인물은 촬영, 키 아트는 라이선스 스톡으로 시작, 에이전트 초상은 생성 이미지(가상 캐릭터 표기)**

| 이미지 | 선택지 | 권고 |
|---|---|---|
| Owner 인물 사진 | 촬영 / 보유 사진 | 촬영(허리 위, 측면 키 라이트, 배경 제거) — 보유 사진으로 먼저 시안 검증 가능 |
| 키 아트(도심 야경) | 라이선스 스톡 / 직접 촬영 / 생성 이미지 | 라이선스 스톡(라이선스 기록 보관) |
| 에이전트 초상 4종 | 생성 이미지 / 3D 렌더 / 실루엣 유지 | 생성 이미지 + "AI 에이전트 캐릭터" 표기 |

컨셉 보드 페이지 A의 "Landing v2 · Business RPG" 아트보드: 이미지 자리에 사진을 끌어다 놓으면 바로 확인 가능.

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
| D-011 | 디자인 컨셉 A(Instrument) 채택. 단, 공개 홈(랜딩·포트폴리오)은 그래픽·애니메이션·캐릭터 중심의 RPG 월드 → 2차 지시로 **실사 기반 시네마틱 비즈니스 RPG**(픽셀 v1 보관), 로그인 후 업무툴은 Instrument. 디자인 시스템은 Design agent가 소유·발전 | 2026-12-12 | `docs/design/CONCEPT.md` §10, 컨셉 보드 |
| D-001f | 언어 구성 Rust(백엔드) + TypeScript(UI·Cloudflare 연결 계층), AP-002 균형 원칙 전체 동의 | 2026-12-12 | AP-002 → HP-011에서 ADR 반영 |
