# BACKLOG

> 단일 진실 원천. PM agent가 매 실행마다 갱신한다.
> 상태: `Ready`(착수 가능) · `Blocked`(결정/선행 대기) · `In Progress` · `In Review`(PR 열림) · `Done`
> 우선순위: P0(현 Phase 필수) ~ P3(아이디어)
> 최종 갱신: 2026-12-12 Run #3 (D-012·D-013 반영). 이번 세션 브리프: [`briefs/RUN-03.md`](briefs/RUN-03.md)

## Phase 0 — Foundation

| ID | 제목 | 담당 | 우선 | 상태 | 의존 | 수용 기준(요약) |
|---|---|---|---|---|---|---|
| HP-001 | 운영 헌장·에이전트 정의·초기 계획 문서 | PM | P0 | In Review | — | CLAUDE.md, `.claude/agents/*`, `docs/pm/*`, ADR 초안 존재 |
| HP-002 | Legacy 코드 정리 | dev | P0 | In Progress (Run #3) | D-001 ✅(해소) | 기존 Next.js/FastAPI 코드를 `legacy-v0` 태그(+기준 커밋 SHA 기록)로 보존 후 작업 트리에서 제거, `vercel.json` 제거(Vercel 프로젝트 연동 해제는 Owner, D-003-4). 브리프: `briefs/RUN-03.md` B2 |
| HP-003 | 모노레포 스캐폴드 (pnpm + Cargo workspace) | dev | P0 | In Progress (Run #3) | D-001 ✅(해소), HP-002, HP-011(기술 제약 섹션) | pnpm workspace(`apps/web` Next.js 정적, `apps/gateway` TS Worker, `packages/design-tokens`, `packages/ui`) + Cargo workspace(`services/*`, `crates/*`, 포트&어댑터), TS strict, lint/format, 테스트 러너, 로컬에서 build·test 통과. 브리프: B2 |
| HP-004 | CI 품질·보안 게이트 (TS + Rust) | dev | P0 | In Progress (Run #3) | HP-003 | PR·push마다 typecheck/lint/test/build(TS), fmt/clippy/test(Rust), gitleaks, CodeQL, dependency review, cargo-deny; Dependabot(npm·cargo·actions); 최소 권한·SHA 고정. 브리프: B3 |
| HP-005 | Cloudflare 배포 파이프라인 | dev | P0 | Blocked | D-003 (D-001 ✅) | PR → preview URL, main → prod; API 토큰 최소 권한; 배포 시크릿은 GitHub Secrets. *시크릿 없이는 동작하지 않는(inert) 워크플로 초안 작성은 허용 — 실제 배포·계정 연결은 D-003 이후* |
| HP-006 | 보안 헤더 베이스라인 | dev | P0 | Blocked | HP-003, HP-011 | CSP, HSTS, X-Content-Type-Options, Referrer-Policy, Permissions-Policy, frame-ancestors 적용 및 테스트. *주의: Phase 1 정적 export는 요청별 nonce를 만들 수 없음 → 해시 기반 CSP 또는 엣지(Worker/`_headers`)에서 헤더 주입 방식을 HP-011에서 확정(SEC-05 문구 개정 필요 여부 포함)* |
| HP-007 | PR 템플릿·CODEOWNERS·브랜치 보호 가이드 | dev | P1 | In Progress (Run #3) | — | `.github/pull_request_template.md`, CODEOWNERS; 브랜치 보호 설정 절차 문서(Owner 수행). 브리프: B3 |
| HP-008 | 디자인 원칙·토큰 v0 | design | P1 | Done | D-011 | `docs/design/PRINCIPLES.md`, 색·타이포·간격 토큰 초안(라이트/다크), 대비 AA 확인 |
| HP-010 | Architect agent 정의 및 역할 분리 | PM | P0 | Done | D-010 | `.claude/agents/architect.md`, CLAUDE.md 역할·프로토콜 갱신 |
| HP-011 | AP-002 확정 반영 ADR 정리(0002·0003·0004·0006 개정, 언어·플랫폼·로컬 연산·저장소 구조 ADR 신규) | architect | P0 | In Progress (Run #3) | D-001 ✅ | Owner 결정(D-001a~f) 근거 항목만 Accepted, 나머지 Proposed 유지; Dev용 스캐폴딩 기술 제약 확정. 브리프: B1 |
| HP-012 | 디자인 시스템 v1 — Instrument(업무툴) + Quest(공개 홈) 두 테마, 토큰 단일 원천, 핵심 컴포넌트 스펙, 가이드라인, Design System 아티팩트 | design | P0 | In Progress (Run #3) | D-011 ✅, HP-003(토큰 패키지 경로) | 토큰 JSON(단일 원천)·CSS 변수, 컴포넌트 10종 스펙(접근성 포함), 가이드라인 문서, 대비 계산 근거. 브리프: B4 |
| HP-009 | 자율 실행 루프 가동 | PM | P0 | Blocked | D-002 (부분: D-013 세션 연속 실행 운영 중) | 합의된 주기로 자율 실행, RUNLOG 기록, 정지 조건 동작 확인 |

## Phase 1 — Portfolio MVP

| ID | 제목 | 담당 | 우선 | 상태 | 의존 |
|---|---|---|---|---|---|
| HP-101 | 포트폴리오 IA·콘텐츠 인벤토리 | PM + design | P0 | Blocked | D-004 |
| HP-102 | 콘텐츠 모델(MDX) 및 페이지 템플릿 | dev | P0 | Blocked | HP-003, HP-101 |
| HP-103a | 공개 홈 골격·검증: 라우트(SSG), Quest/빠른 보기(`/cv`) 전환, 콘텐츠 스키마 검증(스킬 해금 규칙, `{{TBD:}}` 차단), 접근성·모션 일시정지 — SPEC-001 AC 기준 | dev + design | P0 | Blocked | HP-003, HP-012 |
| HP-103b | 공개 홈 실콘텐츠 반영 | dev + PM | P0 | Blocked | D-004, D-015, HP-103a |
| HP-107 | Quest 에셋 v1: 「별이 빛나는 밤」 오마주 키 아트(자체 생성), Owner 3D 해달 캐릭터, 에이전트 3D 동물 4종, 출처 기록, 모션 가이드 | design (+ orchestrator 렌더: headless Chromium + three.js, 생성형 키 아트) | P1 | In Progress (Run #3) | D-012 ✅, D-014(가역 — 기본안으로 진행) |
| HP-108 | 공개 홈 3D 표현 방식: 1단계 **정적 렌더 이미지**(빌드 타임 생성, AVIF/WebP), 2단계 라이브 WebGL은 선택·별도 ADR(CSP·번들·LCP·`prefers-reduced-motion`·저사양 대체) | architect(ADR) + design | P1 | Ready | D-012 ✅, CONCEPT §10.3 |
| HP-109 | 에셋 출처·라이선스 기록부(`docs/design/assets/PROVENANCE.md`): 생성 방식·시드·도구 버전·외부 소스 유무, 퍼블릭 도메인 판단 근거(확인 필요 항목 표기) | design | P1 | In Progress (Run #3, HP-107과 함께) | HP-107 |
| HP-104 | SEO·OG 이미지·sitemap·RSS | dev | P1 | Blocked | HP-103 |
| HP-105 | Contact 폼 스팸 방어(Turnstile) + 알림 | dev | P1 | Blocked | HP-103 |
| HP-106 | 커스텀 도메인 연결 | Owner + dev | P0 | Blocked | D-003 |

## Phase 2 이후 (에픽 수준)

| ID | 에픽 | Phase |
|---|---|---|
| HP-E2 | 계정·인증·세션·계정 삭제/내보내기·개인정보 처리방침 | 2 |
| HP-E3 | Connector 프레임워크·토큰 금고·동기화 잡·첫 커넥터 2종 | 3 |
| HP-E4 | Ontology 스키마·Identity resolution·의미 검색·비서 Q&A·일일 브리핑 | 4 |
| HP-E5 | 초대 기반 Beta·운영 모니터링·앱 심사 대응 | 5 |
