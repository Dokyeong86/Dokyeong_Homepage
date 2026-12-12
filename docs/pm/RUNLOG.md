# RUNLOG

> PM agent 실행 기록(append-only). 최신 항목이 위.

## 2026-12-12 — 세션 연속 자율 실행 (Run #3, Owner 지시 D-013)

**결론**: D-012(이미지 원천)·D-013(연속 자율 실행)을 반영하고, Phase 0 구현 차단을 해제해 6개 항목(HP-002/003/004/007/011/012)과 Quest 에셋(HP-107/109)을 동시 착수한다. 산출물은 세션 브랜치에 커밋하며 PR은 Owner 요청 시 생성한다.

| 항목 | 내용 |
|---|---|
| Owner 결정 | D-012: Owner 초상 = 가상 3D 해달 캐릭터, 키 아트 = 「별이 빛나는 밤」(1889) 약간 변형한 오마주 자체 생성(복제 사진 미사용 — 사진 복제본 권리는 법역별로 다를 수 있어 확인 필요), 에이전트 4종 = 귀여운 3D 동물(AI 에이전트 캐릭터 표기). D-013: "PM을 중심으로 각종 agent들을 총괄하여 토큰을 모두 소비할 때까지 업무 진행" |
| 프로토콜 조정(D-013 근거) | 세션 브랜치 커밋 → 미머지 PR WIP limit 비적용, "런당 작업 ≤ 2개" 이 세션에 한해 완화. 유지되는 정지 조건: 미결 Duet 의존, main CI 실패, 신규 유료 리소스·외부 가입·Cloudflare 자격 증명·새 3rd-party scope 필요 시. 머지는 Owner만 |
| 차단 해제 | D-001 해소(Rust 백엔드 + TS UI/엣지, Cloudflare 우선) → HP-002·HP-003 Blocked → In Progress. HP-005는 D-003 대기 유지(시크릿 없이 동작하지 않는 초안만 허용) |
| 상태 변경 | In Progress: HP-002·003·004·007(dev), HP-011(architect), HP-012·107·109(design, HP-107 렌더는 orchestrator) |
| 신규 백로그 | HP-108 공개 홈 3D 표현 방식(1단계 정적 렌더, 2단계 라이브 WebGL은 별도 ADR), HP-109 에셋 출처·라이선스 기록부. HP-006에 "정적 export는 요청별 nonce 불가 → CSP 방식 HP-011에서 확정" 메모 |
| Duet | Resolved: D-012, D-013. D-002에 "당분간 세션 연속 실행" 부분 진행 메모(예약 실행 방식은 미결). 신규 Open: D-014 캐릭터 세부 설정(가역·저비용 — 무응답 시 기본안으로 시안 진행). Open 5개 |
| 브리프 | `docs/pm/briefs/RUN-03.md` — B1 HP-011(architect), B2 HP-002+003(dev), B3 HP-004+007(dev), B4 HP-012(design), B5 HP-107+109(design + orchestrator) |
| 실행 순서 | B1 ∥ B2(HP-002) ∥ B5 → B2(HP-003, B1 기술 제약 후) → B3 ∥ B4 |
| PM 리스크 메모 | (1) dev 지침상 Proposed ADR 의존 금지 → B1이 Owner 결정 근거 항목을 Accepted로 정리해야 B2 착수 가능. (2) Owner 단독 저장소에서 "리뷰 승인 필수" 설정 시 본인 PR 승인 불가 문제 → B3 문서에서 대안 제시. (3) 3D·실사 비중 증가로 LCP 2.5초 목표 달성은 HP-108 측정 필요 |

**검수**: 각 브리프 완료 시 AC별 충족/미충족과 근거를 이 항목 아래에 추가한다.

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

> 2026-12-12 PM 메모 (SPEC-001): `docs/specs/SPEC-001-public-home.md` + `SPEC-001-AC-checklist.md`(AC 85개) 작성 — 공개 홈 IA·라우트(전 라우트 SSG)·스킬 해금 규칙·콘텐츠 스키마·성능/SEO/접근성/보안 기준.
> Owner 결정 필요 O-1~O-9(D-004·D-005 연계, 경로명·canonical은 가역 기본안). 분석 도구는 기본 미도입(O-5).
> 제안: HP-103을 103a(골격·검증, D-004 비의존)·103b(실콘텐츠, D-004·D-003 대기)로 분리 — 다음 PM 런에서 BACKLOG 반영.
