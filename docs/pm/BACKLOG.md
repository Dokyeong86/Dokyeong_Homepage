# BACKLOG

> 단일 진실 원천. PM agent가 매 실행마다 갱신한다.
> 상태: `Ready`(착수 가능) · `Blocked`(결정/선행 대기) · `In Progress` · `In Review`(PR 열림) · `Done`
> 우선순위: P0(현 Phase 필수) ~ P3(아이디어)

## Phase 0 — Foundation

| ID | 제목 | 담당 | 우선 | 상태 | 의존 | 수용 기준(요약) |
|---|---|---|---|---|---|---|
| HP-001 | 운영 헌장·에이전트 정의·초기 계획 문서 | PM | P0 | In Review | — | CLAUDE.md, `.claude/agents/*`, `docs/pm/*`, ADR 초안 존재 |
| HP-002 | Legacy 코드 정리 | dev | P0 | Blocked | D-001 | 기존 Next.js/FastAPI 코드를 `legacy-v0` 태그로 보존 후 작업 트리에서 제거, Vercel 설정 제거 |
| HP-003 | 모노레포 스캐폴드 | dev | P0 | Blocked | D-001 | pnpm workspace, TS strict, lint/format, 단위 테스트 러너, `apps/web` 최소 페이지가 로컬 Workers 런타임에서 동작 |
| HP-004 | CI 품질·보안 게이트 | dev | P0 | Ready | — | PR마다 typecheck/lint/test, 시크릿 스캔(gitleaks), CodeQL, dependency review 실행; Dependabot 설정 |
| HP-005 | Cloudflare 배포 파이프라인 | dev | P0 | Blocked | D-001, D-003 | PR → preview URL, main → prod; API 토큰 최소 권한; 배포 시크릿은 GitHub Secrets |
| HP-006 | 보안 헤더 베이스라인 | dev | P0 | Blocked | HP-003 | CSP(nonce), HSTS, X-Content-Type-Options, Referrer-Policy, Permissions-Policy 적용 및 테스트 |
| HP-007 | PR 템플릿·CODEOWNERS·브랜치 보호 가이드 | dev | P1 | Ready | — | `.github/pull_request_template.md`, CODEOWNERS; 브랜치 보호 설정 절차 문서(Owner 수행) |
| HP-008 | 디자인 원칙·토큰 v0 | design | P1 | Done | D-011 | `docs/design/PRINCIPLES.md`, 색·타이포·간격 토큰 초안(라이트/다크), 대비 AA 확인 |
| HP-010 | Architect agent 정의 및 역할 분리 | PM | P0 | Done | D-010 | `.claude/agents/architect.md`, CLAUDE.md 역할·프로토콜 갱신 |
| HP-011 | AP-002 확정 반영 ADR 정리(0002·0003·0004·0006 개정, 언어·플랫폼·로컬 연산 ADR 신규) | architect | P0 | Ready | D-001 확정 | Accepted ADR로 Dev가 스캐폴딩 가능 |
| HP-012 | 디자인 시스템 v1 — Instrument(업무툴) + Quest(공개 홈) 두 테마, 토큰 단일 원천, 핵심 컴포넌트 스펙, 가이드라인, Design System 아티팩트 | design | P0 | Ready | D-011 확정 | 토큰 JSON·CSS 변수, 컴포넌트 10종 스펙(접근성 포함), 가이드라인 문서 |
| HP-009 | 자율 실행 루프 가동 | PM | P0 | Blocked | D-002 | 합의된 주기로 자율 실행, RUNLOG 기록, 정지 조건 동작 확인 |

## Phase 1 — Portfolio MVP

| ID | 제목 | 담당 | 우선 | 상태 | 의존 |
|---|---|---|---|---|---|
| HP-101 | 포트폴리오 IA·콘텐츠 인벤토리 | PM + design | P0 | Blocked | D-004 |
| HP-102 | 콘텐츠 모델(MDX) 및 페이지 템플릿 | dev | P0 | Blocked | HP-003, HP-101 |
| HP-103 | 공개 홈 비즈니스 RPG(타이틀·캐릭터 시트·스킬 트리·파티·퀘스트 저널) + 빠른 보기(Instrument) 구현 | dev + design | P0 | Blocked | HP-102, HP-012 |
| HP-107 | Quest 실사 에셋: 키 아트·Owner 인물·에이전트 초상·사례 이미지 제작 가이드와 확보, 모션 가이드 | design | P1 | Blocked | D-012 |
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
