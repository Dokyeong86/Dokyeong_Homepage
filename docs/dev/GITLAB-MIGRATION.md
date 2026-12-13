# GitHub → gitlab.com 이전 체크리스트 (HP-020 Part 1, D-021) — Owner 수행

- 작성: Dev agent, 2026-12-13. 에이전트는 GitLab·GitHub·Cloudflare 설정을 바꾸지 않는다. 아래는 Owner가 웹 화면에서 수행할 단계다(D-021d).
- 결정 근거: D-021(gitlab.com 전면 이전), D-021a(GitLab CI + wrangler 배포, 운영은 수동 승인), D-021b(MR 미리보기는 Cloudflare Access 뒤, noindex), D-021c(GitLab 예약 파이프라인으로 Claude 실행 안 함).
- 화면 이름·메뉴 위치·요금제별 기능은 2026-12-13 기준 서술이며 바뀔 수 있다 — 표시된 항목은 **확인 필요**.
- **CI/CD 변수 이름은 잠정(provisional)이다.** Architect 제약 문서 `docs/architecture/briefs/HP-020-constraints.md`가 작성 시점에 없었다. 그 문서·`.gitlab-ci.yml`(Part 2)이 확정한 이름이 우선하며, 다르면 이 문서를 같은 MR에서 고친다.
- `.gitlab-ci.yml`은 Part 2에서 들어온다. 그 전까지 GitLab에서는 파이프라인이 돌지 않으므로, §4 "Pipelines must succeed"는 Part 2 머지 직후 켠다(§4 참고).

## 0. 이전 전 동결

- [ ] GitHub 열린 PR 정리: 머지하거나, 이전 후 GitLab MR로 다시 열 목록을 기록한다(PR 자체도 가져오기 대상이지만 CI 상태·리뷰 스레드 일부는 유실될 수 있음).
- [ ] 이전 완료까지 GitHub `main`에 새 머지를 하지 않는다(가져오기 이후 커밋은 GitLab에 반영되지 않음).
- [ ] 로컬 미푸시 브랜치가 있으면 GitHub에 먼저 push하거나 이전 후 GitLab에 push한다.
- [ ] 기준 SHA 기록: `git ls-remote origin refs/heads/main`의 값을 메모(§2 검증용).

## 1. gitlab.com 계정·네임스페이스

- [ ] gitlab.com 계정 **2단계 인증(2FA)** 켬(Preferences → Account → Two-factor authentication).
- [ ] 프로젝트를 둘 네임스페이스 결정: 개인 네임스페이스 또는 그룹. 이후 문서의 `<namespace>/<project>`가 이것이다.
- [ ] 요금제 확인: Free 네임스페이스의 CI 컴퓨트 분(월 400분으로 알려짐 — 확인 필요)과 비공개 프로젝트 제한. 예산 추정은 HP-020 Part 2의 AC.
- [ ] PC의 SSH 공개키 등록(Preferences → SSH Keys) — `PC-SETUP.md` §0.2.

## 2. 가져오기 (GitHub에서 가져오기, 이력 포함)

1. [ ] GitHub에서 가져오기용 토큰 준비: GitHub → Settings → Developer settings → Personal access tokens (classic), 범위 `repo`(조직 저장소면 `read:org`도 — 확인 필요), **만료 1일**. 또는 GitLab 화면의 "Authorize with GitHub"(OAuth)를 쓴다.
2. [ ] gitlab.com → New project → **Import project** → **GitHub** → 토큰 입력 또는 OAuth 승인.
3. [ ] 저장소 목록에서 대상 저장소 선택, 대상 네임스페이스·프로젝트 이름 지정, **Visibility = Private**, Import.
4. [ ] 완료 후 GitHub 토큰을 즉시 삭제(Developer settings → 토큰 Delete) 또는 OAuth 앱 권한 회수(GitHub → Settings → Applications).

가져오는 것 / 가져오지 않는 것(GitLab 공식 문서 기준 요약 — 세부는 확인 필요):

| 가져옴 | 가져오지 않음 / 재설정 필요 |
|---|---|
| 저장소 전체 이력, 모든 브랜치·태그 | GitHub Actions 실행 환경(`.github/workflows/*.yml` 파일은 남지만 GitLab에서 실행되지 않음) |
| Issues, Pull Requests → Merge Requests(코멘트·리뷰 코멘트 일부 포함) | GitHub Secrets·Variables(값은 옮겨지지 않음 — 새로 발급) |
| 라벨, 마일스톤, 릴리스, Wiki(있으면) | 브랜치 보호 Ruleset(§3에서 새로 설정. 일부 보호 규칙은 가져올 수 있다는 문서가 있으나 확인 필요) |
| 커밋 작성자 정보(사용자 매핑은 GitLab 사용자 매핑 단계 — 확인 필요) | Dependabot, CodeQL, dependency review, Secret scanning/Push protection, Webhooks, GitHub Apps |
| | `.github/CODEOWNERS`(GitLab은 루트·`docs/`·`.gitlab/`의 `CODEOWNERS`만 읽음 — Part 2) |

검증:

- [ ] 기본 브랜치 `main`의 최신 SHA가 §0에서 기록한 값과 같다(Repository → Commits).
- [ ] 브랜치·태그 수가 GitHub와 같다.
- [ ] 임의 커밋 1개의 SHA가 같다(이력 재작성 없음).

## 3. 기본 브랜치와 보호 브랜치

- [ ] Settings → Repository → **Branch defaults**: Default branch = `main`.
- [ ] Settings → Repository → **Protected branches** → `main`:

| 항목 | 값 |
|---|---|
| Allowed to merge | **Maintainers** (Owner만 Maintainer 이상) |
| Allowed to push and merge | **No one** |
| Allowed to force push | 끔 |
| Require approval from code owners | 끔(Premium 기능일 수 있음 — 확인 필요. 에이전트가 Owner 계정으로 MR을 올리므로 GitHub와 같은 "본인 승인 불가" 문제 — `BRANCH_PROTECTION.md` §2) |

- [ ] 프로젝트 멤버: Owner 1인(Owner role). 다른 멤버·토큰을 추가하지 않는다.
- [ ] (선택) Settings → Repository → Protected tags: `v*` → Allowed to create = Maintainers.

## 4. Merge request 설정 (Settings → Merge requests)

| 항목 | 값 | 비고 |
|---|---|---|
| Merge method | Merge commit with semi-linear history 또는 Fast-forward merge | 선형 이력 유지. 어느 쪽이든 MR 브랜치가 main 최신 위에 있어야 머지됨 |
| Squash commits when merging | **Encourage** (기본 켜짐, MR별 해제 가능) | Conventional Commits 제목 1개로 main 기록. 작은 커밋 이력이 의미 있으면 MR에서 해제 |
| Merge checks → **Pipelines must succeed** | 켬 | Part 2(`.gitlab-ci.yml`) 머지 **직후** 켠다. 파이프라인이 없는 상태에서 켜면 머지가 막힐 수 있음(확인 필요) |
| Merge checks → Skipped pipelines are considered successful | 끔 | |
| Merge checks → **All threads must be resolved** | 켬 | 리뷰 지적 미해결 머지 방지 |
| Enable "Delete source branch" option by default | 켬 | |
| Merge request approvals | 필수 승인 수 0 | Free는 승인 강제 불가로 알려짐(확인 필요). 머지 권한 = Owner 1인이 곧 Owner 확인(SEC-04, `BRANCH_PROTECTION.md` A안과 동일) |

- [ ] Settings → Merge requests → Default description template: Part 2의 MR 템플릿(`.gitlab/merge_request_templates/`) 이후 지정.

## 5. CI/CD 설정 (Settings → CI/CD)

### 5.1 일반

- [ ] General pipelines → Timeout 기본값 유지(또는 30분), "Auto-cancel redundant pipelines" 켬.
- [ ] Runners → Instance(shared) runners 사용(유료 러너·자체 러너 추가 없음 — 추가하면 정지 조건).
- [ ] Job token permissions → 다른 프로젝트 접근 허용 목록 비움(기본 제한 유지).
- [ ] Settings → General → Visibility → CI/CD: Project members only.

### 5.2 Environments

- [ ] Operate → Environments: `production`, `review/*`(MR별 동적 환경)는 Part 2 파이프라인이 처음 실행될 때 생성된다. 미리 만들 필요는 없다.
- [ ] 보호 환경(Protected environments, 배포 승인자 지정)은 Premium 기능일 수 있다(확인 필요). Free에서는 `when: manual` 수동 버튼 + "멤버 = Owner 1인"이 승인 장치다(D-021a).

### 5.3 변수 (이름만 — 값은 Owner가 GitLab 화면에서 직접 입력, 저장소·MR·채팅에 쓰지 않는다)

Settings → CI/CD → Variables → Add variable. **잠정 이름**(Architect 제약·Part 2가 확정):

| Key | Visibility | Protect variable | Environment scope | 용도 |
|---|---|---|---|---|
| `CLOUDFLARE_ACCOUNT_ID` | Visible(비밀 아님) 또는 Masked | 끔 | `*` | wrangler 대상 계정 |
| `CLOUDFLARE_API_TOKEN_PROD` | **Masked and hidden**(없으면 Masked) | **켬**(보호 브랜치 `main` 파이프라인에서만 노출) | `production` | 운영 배포(수동 승인 job) |
| `CLOUDFLARE_API_TOKEN_PREVIEW` | **Masked and hidden**(없으면 Masked) | 끔(MR 브랜치는 보호 브랜치가 아니므로 켜면 노출되지 않음) | `review/*` | MR 미리보기 배포 |

- Expand variable reference: 끔(`$` 포함 값의 확장 방지).
- `CLOUDFLARE_API_TOKEN_PREVIEW`는 보호되지 않으므로 **푸시할 수 있는 누구나**(= Owner 계정과 그 계정으로 동작하는 PC 에이전트) 브랜치 파이프라인에서 쓸 수 있다. 그래서 미리보기 토큰은 운영 토큰과 분리하고 권한을 최소로 한다(§6). 같은 Cloudflare 계정 안에서 토큰을 특정 Worker 스크립트로 제한할 수 없다면(확인 필요) 미리보기 토큰도 운영 Worker를 덮어쓸 수 있다 — Architect 제약 문서의 판단을 따른다(별도 계정 분리는 새 리소스이므로 Duet 결정 필요).
- wrangler는 `CLOUDFLARE_API_TOKEN` 환경 변수를 읽는다. job에서 `CLOUDFLARE_API_TOKEN: $CLOUDFLARE_API_TOKEN_PROD`처럼 매핑하는 방식은 Part 2에서 구현한다.

## 6. Cloudflare API 토큰 (최소 권한)

Cloudflare 대시보드 → My Profile → API Tokens → Create Token → Custom token. 운영·미리보기 **각각 1개**:

| 항목 | 값 (권한 이름은 확인 필요) |
|---|---|
| Token name | `gitlab-ci-prod` / `gitlab-ci-preview` |
| Permissions | Account → **Workers Scripts → Edit**, Account → **Account Settings → Read** |
| (커스텀 도메인 라우트를 쓸 때만) | Zone → Workers Routes → Edit(해당 Zone 한정) — HP-005 범위 결정 후 |
| Account Resources | Include → **해당 계정 1개만** |
| Zone Resources | 필요할 때만 해당 Zone 1개 |
| Client IP Address Filtering | 설정 안 함(GitLab 공유 러너 IP 고정 불가) |
| TTL | 만료일 설정(예: 90일) 후 회전 일정 기록 |

- [ ] 생성 직후 토큰 값을 §5.3 변수에 바로 붙여넣고 다른 곳에 저장하지 않는다.
- [ ] 기존 GitHub 배포용 토큰(`CLOUDFLARE_API_TOKEN`, GitHub Secrets)은 §9에서 폐기한다.
- 정적 자산 배포 대상(Workers static assets vs Pages)은 HP-005에서 결정 — Pages를 쓰면 권한이 달라진다(확인 필요).

## 7. Cloudflare Access — MR 미리보기 보호 (D-021b, SEC-12, ADR-0007 G4)

Cloudflare 대시보드 → Zero Trust → Access → Applications → Add an application → **Self-hosted**:

| 항목 | 값 |
|---|---|
| Application name | `dokyeong-preview` |
| Application domain | 미리보기 호스트 이름 전부(예: 미리보기 전용 서브도메인 와일드카드 또는 `workers.dev`의 preview 호스트 — 실제 형식은 Part 2/HP-005에서 확정) |
| Identity providers | One-time PIN(이메일 OTP) 또는 Owner가 쓰는 IdP |
| Policy | Action = **Allow**, Include → Emails → **Owner 이메일**(이 값은 Cloudflare Access 정책에만 입력. 저장소·MR·문서에 쓰지 않는다) |
| Session duration | 24h 이하 |

- [ ] Worker 설정에 `workers.dev`·Preview URL용 Access 토글이 있으면 함께 켠다(위치·이름 확인 필요).
- [ ] 확인: 시크릿 창에서 미리보기 URL 접속 시 Access 로그인 화면이 나오고, Owner 외 이메일로는 OTP가 발급되지 않는다.
- [ ] 미리보기 응답에 `X-Robots-Tag: noindex, nofollow`(ADR-0007 G3)가 있는지 Part 2 첫 미리보기에서 확인.
- Zero Trust Free 플랜 가입 시 결제 수단 등록을 요구할 수 있다(확인 필요). 요구되면 진행 전 PM에 알린다(신규 유료 리소스 정지 조건 확인용).

## 8. 로컬 저장소 원격 변경

```bash
git remote -v
git remote set-url origin git@gitlab.com:<namespace>/<project>.git
git fetch origin
git branch -u origin/main main
git status            # "Your branch is up to date with 'origin/main'"
```

- Dev Container·다른 PC 클론도 같은 명령으로 바꾼다.
- 에이전트 세션은 이후 GitLab에 브랜치를 push하고 MR을 연다(`PC-SETUP.md` §D).

## 9. GitHub 정리

- [ ] GitHub → Settings → Secrets and variables → Actions: `CLOUDFLARE_API_TOKEN`·`CLOUDFLARE_ACCOUNT_ID` 삭제, 변수 `CLOUDFLARE_DEPLOY_ENABLED` 삭제(또는 `false`).
- [ ] Cloudflare에서 GitHub용 기존 API 토큰 **Revoke**(값 삭제만으로는 토큰이 살아 있음).
- [ ] GitHub 저장소 설명에 "Moved to gitlab.com" 표시(주소 공개 여부는 Owner 판단).
- [ ] GitHub → Settings → General → Danger Zone → **Archive this repository**(읽기 전용. Actions·Dependabot도 멈춤). 삭제는 하지 않는다(이력 백업).
- [ ] GitHub ↔ Claude 연동(GitHub App 등)이 있으면 해당 저장소 권한 제거.

## 10. `.github/` 디렉터리 처리

- Part 2(`.gitlab-ci.yml`)가 머지될 때까지 `.github/`를 **유지**한다 — 현재 검사 정의(`ci.yml`·`codeql.yml`·`deploy.yml`)가 이식의 원본이고, `BRANCH_PROTECTION.md`·`SCAFFOLD.md` 등이 참조한다.
- GitLab에서는 `.github/` 파일이 실행되지 않으므로 남아 있어도 해롭지 않다. GitHub 보관(§9) 후에는 GitHub에서도 실행되지 않는다.
- Part 2 머지 후 후속 MR에서 `.github/`(workflows, `dependabot.yml`, `CODEOWNERS`, `pull_request_template.md`)를 제거하고, 대체물(GitLab CI, Renovate, `CODEOWNERS`, MR 템플릿)과 이를 참조하는 문서(`BRANCH_PROTECTION.md` 등)를 함께 갱신한다(HP-020 AC: "GitHub 전용 설정 제거 또는 보관 표시").

## 11. 완료 확인

- [ ] `main`에 직접 push 시도가 거부된다(`git push origin HEAD:main` → protected branch 오류).
- [ ] 테스트 MR(문서 1줄 변경)을 열고 Owner만 머지 버튼을 볼 수 있다.
- [ ] Part 2 이후: MR 파이프라인 통과 전 머지 불가, 미해결 스레드가 있으면 머지 불가.
- [ ] Part 2 이후: 미리보기 URL이 Access 뒤에 있고, 운영 배포는 main 파이프라인의 수동 버튼으로만 실행된다.
- [ ] 결과(완료 일자·남은 확인 필요 항목)를 HP-020 MR 또는 `DUET.md`에 PM이 기록하도록 알린다.
