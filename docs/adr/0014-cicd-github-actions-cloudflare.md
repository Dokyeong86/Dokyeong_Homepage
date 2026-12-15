# ADR-0014 CI/CD: GitHub Actions + wrangler → Cloudflare (ADR-0013 대체)

- 상태: **Accepted** — §1 결정 1~5(Owner 결정 **D-036**, 2026-12-15: GitLab 이전 취소, GitHub + GitHub Actions 유지, 운영 배포는 Environment `production` 승인) / **Proposed** — §2 세부(워크플로 구성·게이트·미리보기·동시성·캐시), §3 저장소 공개 범위에 따른 대체 통제(D-022·공개 범위 Owner 미결), §4 예산
- 일자: 2026-12-15
- 결정자: Owner (Architect 초안)
- 관련 Duet: D-036, D-020-1(`main` 보호), D-022(CI 예산), D-034(PoC 실행), D-003(Cloudflare 계정)
- 대체: [ADR-0013](0013-cicd-gitlab-cloudflare.md)(GitLab CI/CD) — **Superseded**. 원칙(게이트 구성, G1~G5, 토큰 분리, 수동 운영 배포, 롤백, CI에서 LLM 미실행)은 승계
- 관련: ADR-[0001](0001-hosting-and-source-control.md)(개정 3), [0005](0005-autonomous-development-loop.md) §4.1, [0007](0007-runtime-platform.md) §3.4, [0010](0010-landing-3d-and-media.md) §3.2, [0011](0011-monorepo-and-toolchain.md), BASELINE v0.5 SEC-01~04·08·09·12·43, 세부 제약 [HP-036-constraints](../architecture/briefs/HP-036-constraints.md)

## 1. 결론
| # | 결정 | 상태 |
|---|---|---|
| 1 | 원본 저장소 = GitHub `Dokyeong86/Dokyeong_Homepage`, CI/CD = **GitHub Actions**(`.github/workflows/*`) | Accepted (D-036) |
| 2 | 배포는 GitHub Actions job의 **lockfile 고정 wrangler**로만. Cloudflare Workers Builds(Git 연동) 미사용 | Accepted (D-036, ADR-0013 원칙 승계) |
| 3 | 운영 배포·롤백은 **`workflow_dispatch` + Environment `production`**(배포 브랜치 `main`만, 승인 = Owner). 미리보기는 같은 저장소 PR만, 수동 | Accepted (D-036) — 승인 수단은 공개 범위에 따라 §3 |
| 4 | **모든 시크릿은 Environment 시크릿**(저장소 수준 시크릿 금지), 운영·미리보기·PoC 토큰 분리(per-Worker 범위) | Accepted (D-036, SEC-43 승계) |
| 5 | GitHub Actions에서 LLM 에이전트 실행 금지, LLM API 키 미보관 | Accepted (D-021c 원칙 승계) |

## 2. 세부 (Proposed — 근거·값은 HP-036-constraints)
- 워크플로: `ci.yml`(게이트, 단일 워크플로 + `changes` job + 집계 `ci-ok` — 필수 체크는 `ci-ok` 하나), `deploy-production.yml`, `rollback-production.yml`, `preview.yml`, `weekly-audit.yml`, `poc.yml`.
- 보안 규칙: 최상위 `permissions: {}`·job 최소 권한, 액션 40자 SHA 고정, `persist-credentials: false`, 금지 트리거(`pull_request_target`·`workflow_run`·`issue_comment` 등), 이벤트 값의 `run:` 직접 보간 금지, `ubuntu-24.04` 고정·self-hosted 금지.
- 경로 조건: 워크플로 `paths:` 대신 **job 내부 변경 감지**(`scripts/ci/changed-areas.ts`) — 필수 체크 대기·누락 문제 회피.
- 동시성: `concurrency` 그룹 `production`(배포·롤백 공유, 취소 안 함), CI는 ref별 취소.
- 캐시: `actions/cache`(브랜치 범위 — `main`은 PR 캐시를 읽지 않음), 운영 배포는 배포 워크플로 안에서 재빌드.
- 도구: actionlint(체크섬 검증), 의존성 업데이트 = **Dependabot**(cooldown 3일, `renovate.json5` 제거).
- 정책 검사: `check-ci-policy.ts` Actions판(규칙 A1~A19).

## 3. 저장소 공개 범위에 따른 통제 (Proposed — Owner 결정 필요)
| 통제 | 공개(P) | 비공개 + Pro(Q) | 비공개 + Free |
|---|---|---|---|
| `main` 보호(rulesets) | 가능 | 가능 | **불가** |
| Environment·시크릿·브랜치 정책 | 가능 | 가능 | **불가** |
| 운영 배포 사람 승인 | Required reviewers = Owner | 불가 → **actor 검사**(`github.actor`·`triggering_actor` = Owner) | — |
| push protection·CodeQL | 무료 | 유료 → gitleaks·Semgrep CE 대체 | — |
| 판정 | **Architect 권고**(공개 내용 점검 선행) | 허용(유료 — Owner 결정) | **채택 불가** |

## 4. 예산 (Proposed)
추정 월 약 1,080분(PR 40×15 + main 40×10 + 주간 4×6 + 수동 20×3). 공개: 무료. 비공개 + Pro: 포함 분(3,000분 — 확인 필요) 안. 첫 10회 실행 실측 후 갱신(V4).

## 5. 결정의 결과
| 구분 | 내용 |
|---|---|
| 장점 | 저장소 이전 불필요, 클라우드 세션의 기존 push 경로(Claude GitHub App) 유지, 공개 시 사람 승인·push protection·CodeQL 무료 |
| 비용 | `.gitlab-ci.yml` 재이식, 정책 검사 재작성. 비공개 선택 시 유료 플랜 + 대체 통제 |
| 되돌리기 | 스크립트(`scripts/ci/*`)는 CI 제품 비의존 → 다른 CI로 이동 시 워크플로만 교체 |

## 6. 확인 필요
- rulesets의 비공개 Pro 제공 범위(문서 판본 간 상충), Pro 포함 분 수
- Claude GitHub App의 `actions: write`·`workflows` 권한 보유 여부(운영 `workflow_dispatch` 호출 가능성)
- Dependabot의 pnpm 워크스페이스·해시 포함 pip requirements 지원 범위

## 이력
| 일자 | 내용 |
|---|---|
| 2026-12-15 | 신규(Architect, D-036·HP-036). ADR-0013 대체 |
