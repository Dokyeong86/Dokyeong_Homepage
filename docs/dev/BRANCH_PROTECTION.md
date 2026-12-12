# main 브랜치 보호 설정 절차 (HP-007, SEC-04) — Owner 수행

- 작성: Dev agent, 2026-12-12. 에이전트는 GitHub 설정을 바꾸지 않는다. 아래는 Owner가 GitHub 웹에서 수행할 단계다.
- 필수 체크 이름은 `.github/workflows/ci.yml`·`codeql.yml`의 job 이름과 같아야 한다(RUN-03 C3-3). 이름을 바꾸는 PR은 이 문서도 함께 고친다.
- GitHub 화면 이름·위치는 변경될 수 있다(2026-12-12 기준 서술 — 확인 필요).

## 0. 사전 조건

1. 이 브랜치의 워크플로가 main에 머지되고 **한 번 이상 실행**되어야 상태 체크 목록에 이름이 나타난다.
2. Settings → Code security: Dependency graph 켜기(dependency-review 필요), Dependabot alerts·security updates 켜기, Secret scanning·Push protection 켜기(가능한 경우). 비공개 저장소에서 CodeQL·dependency review는 GitHub Advanced Security가 필요할 수 있다(확인 필요).
3. Settings → Actions → General: "Workflow permissions" = **Read repository contents** (기본 읽기 전용), "Allow GitHub Actions to create and approve pull requests" 끄기. Fork PR 워크플로 승인 필요(“Require approval for all outside collaborators”).

## 1. Ruleset 만들기 (권장: Settings → Rules → Rulesets → New branch ruleset)

| 항목 | 값 |
|---|---|
| Ruleset name | `main-protection` |
| Enforcement status | Active |
| Bypass list | 비움(Owner도 우회하지 않음. 긴급 시 Ruleset을 잠시 Disabled) |
| Target branches | Include default branch (`main`) |
| Restrict deletions | 켬 |
| Block force pushes | 켬 |
| Require linear history | 켬(선택 — squash/rebase 머지만 사용할 경우) |
| Require a pull request before merging | 켬 — 세부는 §2 |
| Require status checks to pass | 켬, "Require branches to be up to date before merging" 켬 |
| Required status checks | `ts`, `rust`, `supply-chain`, `secrets-scan`, `dependency-review`, `codeql (javascript-typescript)`, `codeql (rust)` |
| Require code scanning results | 선택(CodeQL, "High or higher" 차단) |

참고: `dependency-review`는 `pull_request`에서만 실행되므로 PR 머지 조건으로 문제없다. `codeql (rust)`가 첫 실행에서 지원되지 않아 실패하면(확인 필요) 필수 목록에서 빼고 PM/Architect에 보고한다.

클래식 "Branch protection rules"를 쓰는 경우도 같은 값을 넣는다(Require PR, Require status checks + 위 목록, Do not allow bypassing, Allow force pushes 끔, Allow deletions 끔).

## 2. 리뷰 승인 설정과 "본인 PR 승인 불가" 문제

GitHub은 **PR 작성자가 자기 PR을 승인할 수 없다.** 이 저장소에서 에이전트 PR은 Owner 계정 인증(세션 GitHub 연동)으로 만들어지므로, "Required approvals ≥ 1" 또는 "Require review from Code Owners"를 켜면 Owner가 승인할 수 없어 머지가 막힌다(Owner 단독 저장소).

| 안 | 설정 | 장점 | 단점 |
|---|---|---|---|
| **A (권장, 지금)** | Require a pull request = 켬, Required approvals = **0**, Require review from Code Owners = 끔, "Require conversation resolution" = 켬. CODEOWNERS(`* @Dokyeong86`)는 리뷰 요청 알림용 | 즉시 적용 가능. main 직접 push·force push는 차단, 모든 변경이 PR + CI 게이트를 거침. 머지 버튼은 Owner만(쓰기 권한자 = Owner 1인) | "승인" 기록이 강제되지 않음 — 머지 행위 자체가 Owner 확인 |
| B | 에이전트용 별도 GitHub 계정(또는 GitHub App)으로 PR 생성 → Required approvals = 1 + Code Owners 리뷰 켬 | SEC-04 문구("Owner 리뷰 필수")를 기계적으로 강제 | 계정·App 생성과 권한 관리 필요(외부 서비스 가입·새 권한 → 정지 조건, Duet 결정 필요). 세션 GitHub 연동 방식 변경 필요(확인 필요) |
| C | 쓰기 권한 협업자 추가 후 그 사람이 승인 | — | 개인 프로젝트에 부적합 |

권고: 지금은 **A**로 시작하고, 에이전트 계정 분리(B)는 DUET 항목으로 PM이 등록해 Owner가 결정한다. A에서도 Settings → Collaborators에 쓰기 권한자가 Owner 1인임을 확인한다.

## 3. 그 밖의 설정

- Settings → General → Pull Requests: "Allow squash merging"만 켜기(권장), "Automatically delete head branches" 켜기.
- Environments → `production`(배포 워크플로가 처음 실행될 때 생성되거나 미리 생성): Required reviewers = Owner, Deployment branches = `main`만. 배포 활성화는 저장소 변수 `CLOUDFLARE_DEPLOY_ENABLED=true` + 시크릿 `CLOUDFLARE_API_TOKEN`·`CLOUDFLARE_ACCOUNT_ID` 등록(D-003 결정 후, Owner 수행).

## 4. 확인 방법

1. 테스트 브랜치에서 PR을 열어 체크 7개(PR 기준)가 표시되는지 확인.
2. 로컬에서 `git push origin main` 시도 → 거부되는지 확인.
3. Settings → Rules → Insights에서 규칙 평가 기록 확인.
4. `.github/CODEOWNERS` 파일 화면에 문법 오류 표시가 없는지 확인(GitHub이 오류를 파일 상단에 표시).
