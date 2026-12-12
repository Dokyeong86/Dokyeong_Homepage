# RUNLOG

> PM agent 실행 기록(append-only). 최신 항목이 위.

## 2026-12-12 — Duet 세션 (Run #2, Owner 대화)

**결론**: Cloudflare 우선·L1 하이브리드·균형 원칙 확정. Owner 제안(Rust 단일 백엔드)에 Architect 동의 의견, 확정 대기.

| 항목 | 내용 |
|---|---|
| 주요 사실 | workers-rs 0.9.0(RPC 실험적, Hyperdrive Rust 예제 미확인) → Rust 서비스는 Cloudflare Containers(네이티브)로 실행, 앞단 TS Gateway Worker |
| 신규 문서 | `docs/architecture/proposals/AP-002-rust-cloudflare-first-balance.md` |
| 다음 | 언어 구성·균형 원칙 확인 → HP-011(ADR 정리) → HP-002/003 |

## 2026-12-12 — Duet 세션 (Run #1, Owner 대화)

**결론**: 스택 방향 v3 및 마이크로서비스 확정, Architect agent 신설. 백엔드 언어·실행 기반·PC 연산 활용은 AP-001로 Owner 결정 대기.

| 항목 | 내용 |
|---|---|
| Owner 결정 | v3 방향 동의, 마이크로서비스, Architect agent 독립 구성 |
| 신규 문서 | `.claude/agents/architect.md`, `docs/architecture/proposals/AP-001-…` |
| 주요 사실 | Cloudflare Containers 2026-04 GA이나 내장 오토스케일링 미제공(공식 FAQ) → 마이크로서비스 실행 기반으로 관리형 K8s 권고 |
| 다음 | D-001 잔여 4개 항목 답변 → HP-011(ADR 정리) → HP-002/003 |

## 2026-12-12 — Kickoff (Run #0, Owner 지시로 수동 실행)

**결론**: 운영 체계(헌장·에이전트 3종·Duet)와 1차 계획(비전·로드맵·백로그·ADR 초안 5건·보안 베이스라인)을 수립. 구현은 D-001(스택) 결정 전까지 보류.

| 항목 | 내용 |
|---|---|
| 현황 진단 | 기존 저장소: Next.js 15 + FastAPI(backend/), 루트와 `frontend/`에 코드 중복, Vercel 배포 설정, About 콘텐츠는 더미 데이터 |
| 산출물 | CLAUDE.md, `.claude/agents/{pm,dev,design}.md`, `docs/pm/{VISION,ROADMAP,BACKLOG,DUET,RUNLOG}.md`, `docs/adr/0000~0005`, `docs/security/BASELINE.md` |
| Duet 신규 | D-001 스택, D-002 자율 루프, D-003 Cloudflare·도메인, D-004 포트폴리오 콘텐츠, D-005 언어 |
| Ready 작업 | HP-004 CI 보안 게이트, HP-007 PR 템플릿·CODEOWNERS, HP-008 디자인 원칙·토큰 v0 |
| 다음 런 계획 | D-001/D-002 답변 반영 → HP-002·HP-003 착수, 답변 전이라도 Ready 작업(HP-004/007/008) 진행 가능 |
