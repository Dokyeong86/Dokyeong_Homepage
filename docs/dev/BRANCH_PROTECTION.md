# main 보호·Actions·Environment 설정 절차 (GitHub) — Owner 수행

- 작성: Dev agent. 2026-12-12 GitHub판(HP-007) → 2026-12-13 GitLab판(HP-020) → **2026-12-15 GitHub Actions판으로 다시 개정**(D-036, HP-036, ADR-0014).
- 에이전트는 저장소·Cloudflare 설정을 바꾸지 않는다. 아래는 Owner가 github.com에서 수행하는 단계다. 근거: ADR-0014, HP-036 제약 §0·§5·§6, D-036 분석 §6.2·§6.3, BASELINE SEC-04·SEC-43.
- 화면 이름·메뉴 위치는 2026-12-15 기준 문서이며, 직접 조회하지 못했다 — **확인 필요**.
- 저장소 공개 범위(D-037)는 Owner 미결정이다. 아래는 **(P) 공개 유지** 기준이고, (Q) 비공개 + Pro에서 달라지는 부분은 §4에 적었다. 비공개 + Free는 `main` 보호·Environment가 없어 채택 불가(HP-036 §0).

## 1. `main` ruleset (D-020-1)

Settings → Rules → Rulesets → New branch ruleset:

| 항목 | 값 |
|---|---|
| Target | `main`(Default branch) |
| Bypass list | 비움 |
| Restrict deletions | 켬 |
| Block force pushes | 켬 |
| Require a pull request before merging | 켬. 필수 승인 수 0(단일 Owner — 본인 PR은 본인이 승인할 수 없음), 대화 해결 필수 |
| **Require status checks to pass** | 켬. **필수 체크 = `ci-ok` 하나**(`ci.yml`의 집계 job). 다른 job 이름은 넣지 않는다: 영역이 바뀌지 않아 건너뛴 job은 `skipped`로 끝나고 `ci-ok`가 그 결과를 통과로 집계한다(HP-036 §4). "Require branches to be up to date"는 켬 |
| (선택) Require linear history | squash 머지면 켬 |

- `ci-ok`는 첫 PR에서 한 번 실행된 뒤에 목록에 나타난다. 그 전에는 체크 없이 위 항목만 켜 두고, 첫 실행 후 추가한다.
- 역할 브랜치(`claude/*`, `arch/*`, `design/*`, `dev/*`)는 보호하지 않는다(에이전트가 push해야 함). 클라우드 세션은 `main`에 push하지 않는다는 운영 규칙은 그대로이고, ruleset이 서버 측에서 강제한다.

## 2. Actions 설정 (HP-036 첫 실행 전)

| 위치 | 설정 |
|---|---|
| Settings → Actions → General → Workflow permissions | **Read repository contents**만. "Allow GitHub Actions to create and approve pull requests"는 끔. 워크플로마다 `permissions: {}` + job 최소 권한이라 기본값과 무관하게 동작하지만, 기본값도 최소로 둔다 |
| 같은 화면 → Fork pull request workflows | 외부 기여자의 워크플로 실행은 승인이 필요하도록(공개 저장소) |
| 같은 화면 → Actions permissions | "Allow select actions": `actions/checkout`·`setup-node`·`cache`·`upload-artifact`·`download-artifact`, `github/codeql-action`만(§ HP-036 A-2). "Require actions to be pinned to a full-length commit SHA"가 제공되면 켬(**확인 필요**). `check-ci-policy` A3·A4가 같은 규칙을 저장소에서 강제한다 |
| Runner | GitHub 호스팅 `ubuntu-24.04`만. self-hosted runner는 등록하지 않는다(A-6) |

## 3. Environments

| Environment | 설정 | 시크릿·변수 |
|---|---|---|
| `production` | **Required reviewers = Owner**, Deployment branches = `main`만, "Prevent self-review"는 끔(단일 Owner) | 시크릿 `CF_API_TOKEN_PRODUCTION`(D-003 이후). 변수(저장소 또는 환경): `CLOUDFLARE_ACCOUNT_ID`, `CF_WORKERS_SUBDOMAIN`, 선택 `PRODUCTION_URL` |
| `preview` | **Required reviewers = Owner**(PR의 `deploy-preview` job 승인 = 수동 실행). Deployment branches = 모든 브랜치(PR 브랜치에서 실행되므로 `main`으로 묶을 수 없음 — HP-036 §5 잔여 위험, 영향은 Access 뒤 미리보기 Worker로 제한) | 시크릿 `CF_API_TOKEN_PREVIEW`(미리보기 Worker 전용 토큰, D-003 이후) |
| `poc` | Required reviewers = Owner, Deployment branches = `main`만 | 시크릿 `CF_API_TOKEN_POC`(D-034, D-003 이후) |

- **저장소 수준 시크릿은 만들지 않는다**(A-4). push 트리거로 어느 브랜치에서든 읽을 수 있기 때문이다. 시크릿이 없는 상태에서 배포·미리보기·PoC 워크플로를 실행하면 토큰 확인 단계에서 바로 실패한다(배포 시도 없음 — V3).
- 운영 배포 = Actions → `deploy-production` → Run workflow(`main`). `ci-passed` job이 같은 커밋의 `ci` 성공을 확인한 뒤 승인 대기 → 승인 → 배포·검증. 롤백 = `rollback-production`(입력 `version_id`, 비우면 직전 버전).

## 4. (Q) 비공개 + GitHub Pro로 바꾸는 경우 (D-037)

| 달라지는 점 | 대응 |
|---|---|
| Environment Required reviewers 없음 | `deploy-production`·`rollback-production` 첫 step에 actor 검사 추가(`github.actor`·`github.triggering_actor` = 저장소 변수 `OWNER_LOGIN`) — 워크플로 주석에 위치 표시 |
| 미리보기 승인 수단 없음 | `deploy-preview` job을 `preview.yml`(`workflow_dispatch`, 입력 `pr`)로 옮긴다(HP-036 §5). `check-ci-policy`는 `preview.yml`이 있으면 그 job의 Environment·토큰 범위를 이미 검사한다 |
| CodeQL·push protection 유료 | `sast` job을 Semgrep CE(버전·체크섬 고정 바이너리) + `sast-gate.ts`로 교체. 비밀 차단은 gitleaks(`secrets-scan`)가 유지 |
| Actions 분 | 월 3,000분(확인 필요). HP-036 §9 추정 월 약 1,080분 |

## 5. Code security (공개 저장소)

| 항목 | 값 |
|---|---|
| Dependabot alerts / security updates | 켬. 버전 업데이트는 `.github/dependabot.yml`(cooldown 3일, major 14일) |
| Secret scanning + push protection | 켬 |
| Code scanning | **고급 설정(워크플로)만** — `ci.yml`의 `sast` job이 CodeQL을 실행하고 결과를 올린다. **"Default setup"은 켜지 않는다**(기본 설정과 고급 설정이 동시에 있으면 업로드가 거부된다 — **확인 필요**) |

## 6. Owner 승인 = 머지 (요약)

1. `main` 직접 push·force push·삭제 불가(ruleset) → 모든 변경은 PR.
2. 필수 체크 `ci-ok`가 성공해야 머지된다. `secrets-scan`은 항상 실행된다.
3. 머지 권한은 Owner. 에이전트(클라우드 세션의 Claude GitHub App)는 PR을 만들 수 있지만 머지하지 않는다(운영 규칙 + ruleset).
4. 운영 배포는 `workflow_dispatch` + `production` 승인. Claude GitHub App이 `workflow_dispatch`를 호출할 수 있는지(`actions: write`)는 **확인 필요**지만, (P)에서는 승인 대기에서 멈추고 (Q)에서는 actor 검사가 막는다.
