# D-036 "GitLab 이야기는 모두 GitHub으로" — 영향 정리

- 작성: PO 세션(PM), 2026-12-15. 근거: Owner 지시(다른 세션 경유, Owner Allow) "여태껏 얘기했던 모든 gitlab 얘기는 github라고 생각하고 다시 정리시켜."
- 이 문서는 **정리·분류만** 한다. Owner 결정이 필요한 변경(GitLab 이전 결정 D-021 계열, ADR)은 반영하지 않았다.

## 1. 결론

| 구분 | 내용 | 상태 |
|---|---|---|
| A. 문서 정리로 끝나는 것 | "GitLab 이슈 팔로우업 점검"을 GitHub 기준으로 다시 수행(§2) | **완료** — GitHub 이슈 0, PR 0 |
| B. Owner 결정이 필요한 것 | 형상관리·CI/CD를 gitlab.com으로 옮기기로 한 결정(D-021·D-021a~d)을 취소하고 GitHub 유지로 바꿀지 — 바꾸면 ADR 3건·CI 정의·결정 6건·문서 50여 개가 바뀐다(§3·§4) | **미반영 — D-036 결정 요청** |
| C. 새로 확인된 사실(결정과 무관하게 중요) | GitHub 저장소가 **공개(public)** 상태, `main` 포함 브랜치 20개 모두 보호 없음 | Owner 확인 필요(§2) |

해석 주의: Owner 지시가 (1) "GitLab 이전을 취소하고 GitHub로 계속 간다"인지, (2) "GitLab 이슈로 표현했던 점검 요청은 GitHub 이슈를 뜻했다"(이전은 유지)인지 문장만으로는 확정할 수 없다 → D-036에서 선택을 요청한다.

## 2. GitHub 기준 점검 결과 (2026-12-15, GitHub API)

| 항목 | 결과 |
|---|---|
| 이슈 | 0건(전체 상태) |
| Pull request | 0건 |
| 브랜치 | 20개(PO·역할·dev 브랜치), **모두 보호 없음** — `main` 포함(D-020-1 미처리) |
| `main`의 GitHub Actions 워크플로 | 없음(404). PO 브랜치는 HP-020에서 `.github/` 삭제 |
| 저장소 공개 범위 | **public**(생성 2025-07-02). 문서·결정·아키텍처 전부 공개 상태. 시크릿·Owner 이메일은 저장소에 없음(매 병합 검사). D-021d는 GitLab에 **Private**로 가져오는 전제였음 → 공개 유지 여부 확인 필요 |
| Vercel 연동 | 정지됨(D-020-2, 2026-12-14) |

→ 저장소 안의 리뷰 후속 대조(2026-12-14, `341806f`) 결과는 GitHub 기준으로도 그대로 유효하다. 미처리 리뷰 항목은 없고, 남은 것은 Owner 결정·외부 설정뿐이다.

## 3. GitHub 유지로 바꿀 경우 바뀌는 결정 (Owner 결정 필요)

| 결정 | 현재 | GitHub 유지 시 바뀌는 내용(초안) |
|---|---|---|
| D-021 | 형상관리·CI/CD 전면 gitlab.com 이전 | **취소** — GitHub 저장소 + GitHub Actions 유지 |
| D-021a | GitLab CI + wrangler, 운영 배포 수동 승인 | GitHub Actions + wrangler, 운영 배포는 Environment(`production`) **Required reviewers = Owner** |
| D-021b | MR 미리보기 Access 보호 | PR 미리보기로 이름만 바뀜(Access·noindex 그대로) |
| D-021c | GitLab CI에서 에이전트 실행 금지 | GitHub Actions에서 에이전트 실행 금지(원칙 유지) |
| D-021d | Owner가 GitHub→GitLab 가져오기 | 불필요 |
| D-020-4 | 클라우드 세션용 GitLab 봇 계정 | 불필요 — 클라우드 세션은 이미 Claude GitHub App으로 push(단, `main` 보호 필수) |
| D-020-1 | GitHub `main` 보호(이전 직후 GitHub 보관 예정) | **지금 필수** — PR 필수·필수 체크·force push/삭제 금지 |
| D-022 | GitLab Free 400분/월 예산 | GitHub Actions 사용량 기준으로 재산정(공개 저장소는 표준 runner 무료로 알려짐, 비공개면 월 한도 있음 — 확인 필요) |
| D-025 | CODEOWNERS = GitLab `@dkyeom` | GitHub 사용자명으로 변경(`.github/CODEOWNERS`) |
| D-034 의견 C2·C5 | PoC 토큰 = GitLab 변수(`poc` 환경), `poc:*` job | GitHub Environment `poc` 시크릿, `workflow_dispatch` 수동 job |

## 4. 바뀌는 산출물 (결정 후 작업, 담당)

| 영역 | 파일 | 담당 |
|---|---|---|
| ADR | ADR-0001(호스팅·형상관리), ADR-0005(실행·자격 증명 §4.1), **ADR-0013(CI/CD — GitLab 전제 전체)** → GitHub Actions판으로 개정·대체, ADR-0007·0010·0011의 job 이름 언급 | Architect |
| CI 정의 | `.gitlab-ci.yml`(약 20개 job: 게이트·미리보기·운영 배포·롤백·주간 점검·pgdiff·perf·wasm/workers) → `.github/workflows/*` 이식. `scripts/ci/check-ci-policy.ts` 규칙을 Actions 기준(SHA 고정, `permissions` 최소, `pull_request_target` 금지 등)으로 재작성 + 테스트, `deploy-env.ts`·`sast-gate.ts`·`check-access-protected.sh` 등 GitLab 변수 의존 부분 | Dev(+Architect 제약) |
| 저장소 설정 파일 | `.gitlab/CODEOWNERS`·`.gitlab/merge_request_templates/` → `.github/CODEOWNERS`·`pull_request_template.md`, `renovate.json5` vs Dependabot 결정 | Dev |
| 운영 문서 | `GITLAB-MIGRATION.md`(보관·폐기), `BRANCH_PROTECTION.md`(GitHub판), `PC-SETUP.md`, `CLOUDFLARE-SETUP.md`(토큰 → GitHub Environment secrets), `README.md`, `scripts/check-local.sh` 문구 | Dev·PM |
| 헌장·보안 | `CLAUDE.md` §2(채널 "gitlab.com MR·Issue")·§4(시크릿 = GitLab CI/CD 변수), `BASELINE.md` SEC 행 | PM·Architect, CLAUDE.md는 Owner 승인 |
| PM 문서 | DUET·BACKLOG(HP-020 재정의: "GitHub Actions 재이식"), RUNLOG | PM |

- 규모(추정): CI 이식은 HP-020과 비슷한 크기(게이트·배포 job 다수 + 정책 검사 재작성). 기존 스크립트 대부분(`scripts/ci/*.ts`)은 CI 제품과 무관해 재사용 가능.
- 이력 문서(인계·리뷰·RUNLOG)는 당시 기록이므로 고치지 않는다.

## 5. Owner 결정 요청 (D-036)

1. 지시의 뜻: **(1) GitLab 이전 취소, GitHub + GitHub Actions로 계속** / (2) 이전은 유지, 점검 요청만 GitHub 기준이었음
2. (1)이면 함께: 저장소 공개(public) 유지 여부, `main` 보호 즉시 설정(D-020-1), Renovate vs Dependabot
