> **보관 문서 — D-036(2026-12-15)으로 GitLab 이전이 취소됐다.** 원본·CI/CD는 GitHub + GitHub Actions에 남는다(ADR-0014, HP-036). 아래 내용은 기록으로만 남기며 실행하지 않는다. 현행 절차: [BRANCH_PROTECTION.md](BRANCH_PROTECTION.md)(GitHub 설정), [CLOUDFLARE-SETUP.md](CLOUDFLARE-SETUP.md)(Cloudflare·토큰).

# GitHub → gitlab.com 이전 체크리스트 (HP-020 Part 1, D-021) — Owner 수행

- 작성: Dev agent, 2026-12-13. 에이전트는 GitLab·GitHub·Cloudflare 설정을 바꾸지 않는다. 아래는 Owner가 웹 화면에서 수행할 단계다(D-021d).
- 결정 근거: D-021(gitlab.com 전면 이전), D-021a(GitLab CI + wrangler 배포, 운영은 수동 승인), D-021b(MR 미리보기는 Cloudflare Access 뒤, noindex), D-021c(GitLab 예약 파이프라인으로 Claude 실행 안 함).
- 화면 이름·메뉴 위치·요금제별 기능은 2026-12-13 기준 서술이며 바뀔 수 있다 — 표시된 항목은 **확인 필요**.
- **CI/CD 변수 이름은 확정(HP-020 Part 2, 2026-12-13)**: ADR-0013 §6 표·HP-020 제약 C-3~C-8과 `.gitlab-ci.yml`이 쓰는 이름 그대로다(§5.3). 이름을 바꾸면 `.gitlab-ci.yml`·`scripts/ci/check-ci-policy.ts`·이 문서를 같은 MR에서 고친다.
- `.gitlab-ci.yml`은 HP-020 Part 2에서 들어왔다. 그 MR이 main에 머지되기 전에는 GitLab에서 파이프라인이 돌지 않으므로, §4 "Pipelines must succeed"는 그 머지 직후 켠다(§4 참고).
- 보호 브랜치·머지 조건·파이프라인 일반 설정의 기준표는 [BRANCH_PROTECTION.md](BRANCH_PROTECTION.md)(ADR-0013 §7)다. 이 문서 §3·§4·§5.1은 같은 값을 절차로 풀어 쓴 것이다.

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
| 저장소 전체 이력, 모든 브랜치·태그 | GitHub Actions 실행 환경(`.github/`는 HP-020 Part 2에서 삭제됨 — §10) |
| Issues, Pull Requests → Merge Requests(코멘트·리뷰 코멘트 일부 포함) | GitHub Secrets·Variables(값은 옮겨지지 않음 — 새로 발급) |
| 라벨, 마일스톤, 릴리스, Wiki(있으면) | 브랜치 보호 Ruleset(§3에서 새로 설정. 일부 보호 규칙은 가져올 수 있다는 문서가 있으나 확인 필요) |
| 커밋 작성자 정보(사용자 매핑은 GitLab 사용자 매핑 단계 — 확인 필요) | Dependabot, CodeQL, dependency review, Secret scanning/Push protection, Webhooks, GitHub Apps |
| | `.github/CODEOWNERS`(GitLab은 루트·`docs/`·`.gitlab/`의 `CODEOWNERS`만 읽음 → `.gitlab/CODEOWNERS`, §11) |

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
| Merge method | **Merge commit with semi-linear history** | ADR-0013 §7. MR 브랜치가 main 최신 위에 있어야 머지됨 → main의 변경 영역 기반 job 선택 근거(ADR-0013 §3.3) |
| Squash commits when merging | **Encourage** (기본 켜짐, MR별 해제 가능) | Conventional Commits 제목 1개로 main 기록. 작은 커밋 이력이 의미 있으면 MR에서 해제 |
| Merge checks → **Pipelines must succeed** | 켬 | Part 2(`.gitlab-ci.yml`) 머지 **직후** 켠다. 파이프라인이 없는 상태에서 켜면 머지가 막힐 수 있음(확인 필요) |
| Merge checks → Skipped pipelines are considered successful | 끔 | |
| Merge checks → **All threads must be resolved** | 켬 | 리뷰 지적 미해결 머지 방지 |
| Enable "Delete source branch" option by default | 켬 | |
| Merge request approvals | 필수 승인 수 0 | Free는 승인 강제 불가로 알려짐(확인 필요). 머지 권한 = Owner 1인이 곧 Owner 확인(SEC-04, `BRANCH_PROTECTION.md` A안과 동일) |

- [ ] Settings → Merge requests → Default description template: `.gitlab/merge_request_templates/Default.md`(목적 / 변경 요약 / 테스트 근거 / 보안 영향 / 아키텍처 영향 / compute 영향 / Owner 확인 필요)를 기본값으로 지정(메뉴 이름 확인 필요). `Default.md`라는 이름만으로 기본 적용될 수도 있다(확인 필요).

## 5. CI/CD 설정 (Settings → CI/CD)

### 5.1 일반

- [ ] General pipelines → Timeout **30분**, "Auto-cancel redundant pipelines" 켬, **"Prevent outdated deployment jobs" 켬**, "Use separate caches for protected branches" 켬(기본값), Public pipelines 끔.
- [ ] Runners → Instance(shared) runners 사용. 신규 계정은 공용 runner 사용 전 본인 확인(신용카드·전화)을 요구할 수 있다(확인 필요 — 결제 수단 등록이 유료 가입을 뜻하면 PM에 알린다). PC 프로젝트 runner는 선택(ADR-0013 §8.3, `HEAVY_RUNNER_TAG`).
- [ ] Job token permissions → 다른 프로젝트 접근 허용 목록 비움(기본 제한 유지).
- [ ] Settings → General → Visibility → CI/CD: Project members only.

### 5.2 Environments

- [ ] Operate → Environments: `production`, `review/*`(MR별 동적 환경)는 Part 2 파이프라인이 처음 실행될 때 생성된다. 미리 만들 필요는 없다.
- [ ] 보호 환경(Protected environments, 배포 승인자 지정)은 Premium 기능일 수 있다(확인 필요). Free에서는 `when: manual` 수동 버튼 + "멤버 = Owner 1인"이 승인 장치다(D-021a).

### 5.3 변수 (이름 확정 — 값은 Owner가 GitLab 화면에서 직접 입력, 저장소·MR·채팅에 쓰지 않는다)

Settings → CI/CD → Variables → Add variable. ADR-0013 §6 표 그대로(HP-020 Part 2 `.gitlab-ci.yml`이 참조하는 이름):

| Key | Visibility | Protect variable | Environment scope | 용도 / 참조 job |
|---|---|---|---|---|
| `CF_API_TOKEN_PRODUCTION` | **Masked and hidden**(없으면 Masked) | **켬**(main 파이프라인만) | `production` | 운영 토큰(§6). `deploy:production:web`·`rollback:production`에서 명령 1줄의 `CLOUDFLARE_API_TOKEN=` 접두로만 사용 |
| `CF_API_TOKEN_PREVIEW` | **Masked and hidden**(없으면 Masked) | 끔(MR 브랜치에서 필요) | `review/*` | 미리보기 토큰(§6). `deploy:preview`에서만 |
| `CLOUDFLARE_ACCOUNT_ID` | Masked(형식이 허용하면) 또는 Visible — 비밀 아님, 식별자 | 끔 | `*` | wrangler 대상 계정(배포 job 환경 변수로 자동 전달) |
| `CF_WORKERS_SUBDOMAIN` | Visible | 끔 | `*` | `<subdomain>.workers.dev`의 `<subdomain>`. G4 Access 검사 URL·미리보기 환경 URL·`verify:production` 기본 URL 구성 |
| `PRODUCTION_URL` | Visible | 끔 | `production` | D-003 도메인 연결 후 `https://…`(끝 `/` 없이). 없으면 `https://dokyeong-web.<subdomain>.workers.dev` |
| `WEB_DEPLOY_ENABLED` | Visible | 끔 | `*` | `"true"`일 때만 `build:web:production`·`deploy:production:web`·`verify:production`·`rollback:production` 생성(G5). §12 순서 |
| `PREVIEW_DEPLOY_ENABLED` | Visible | 끔 | `*` | `"true"`일 때만 `deploy:preview`·`stop:preview` 생성 |
| `GATEWAY_DEPLOY_ENABLED` | Visible | 끔 | `*` | Phase 2 `deploy:production:gateway`용 예약(지금은 만들지 않는다) |
| `PREVIEW_DEPLOY_MODE` | Visible | 끔 | `*` | `manual`(기본, `.gitlab-ci.yml` 전역 값) 또는 `auto`. compute 절약 기본값은 수동(ADR-0013 §8.2 #4, D-022) |
| `HEAVY_RUNNER_TAG` | Visible | 끔 | `*` | 기본 `saas-linux-small-amd64`(`.gitlab-ci.yml` 전역 값). PC runner 등록 시 `dokyeong-pc` — **같은 프로젝트 MR**(`$CI_MERGE_REQUEST_SOURCE_PROJECT_ID == $CI_PROJECT_ID`)의 `rust`·`build:web:preview`·`e2e:web`에만 적용. fork MR·main·배포 job은 항상 호스팅 runner(REVIEW-HP-020 M1, `check-ci-policy.ts` 규칙 10). runner 등록 방법: `PC-SETUP.md` §F |

- **만들지 않는 변수**: `CLOUDFLARE_API_TOKEN`(프로젝트 변수로 두면 모든 job에 노출된다 — SEC-01), `CI_DEBUG_TRACE`·`CI_DEBUG_SERVICES`(마스킹 변수 노출 위험).
- Expand variable reference: 토큰 변수는 끔(`$` 포함 값의 확장 방지).
- 프로젝트 수준 변수의 환경 범위(Environment scope)가 Free에서 안 되면(확인 필요) `*`로 두되 Protect는 그대로 켠다 — 운영 토큰 이름은 운영 배포·롤백 job 스크립트에서만 참조된다(`check-ci-policy.ts`가 강제).
- `CF_API_TOKEN_PREVIEW`는 보호되지 않으므로 MR 브랜치의 `.gitlab-ci.yml`을 고치면 읽을 수 있다. 그래서 권한을 **미리보기 Worker 하나**로 줄인다(§6). 유출되어도 운영 Worker·DNS·Access는 바꿀 수 없다.
- 실행 시점 변수(파이프라인 화면에서 입력, 저장하지 않음):
  - `ROLLBACK_VERSION_ID`: 수동 `rollback:production` 실행 시 특정 버전으로 되돌릴 때만(없으면 직전 버전). 비우거나 UUID(`xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx`, 16진수)만 받는다 — 다른 값이면 wrangler 실행 전에 job이 실패한다(`scripts/ci/check-version-id.sh`, REVIEW-HP-020 m2).
  - 예약 파이프라인 변수 `SCHEDULE_KIND=weekly-audit`: 주간 점검(§12-5)을 켤 때만.

## 6. Cloudflare Worker·API 토큰 (D-003 이후, per-Worker 최소 권한)

순서가 중요하다 — per-Worker 권한은 **이미 있는 Worker**에만 줄 수 있다(ADR-0013 §6, 검색 요약 기준 — 확인 필요).

1. [ ] 미리보기 Worker `dokyeong-web-preview`를 1회 만든다(대시보드 Workers & Pages → Create, 또는 PC에서 Owner 본인 로그인으로 `pnpm --filter @dokyeong/web exec wrangler deploy --env preview` 1회 — 이때 `apps/web/out`은 **preview 빌드**(`pnpm --filter @dokyeong/web build:preview`)여야 한다).
2. [ ] 그 Worker 설정에서 **workers.dev**와 **Preview URLs** 둘 다 Cloudflare Access를 켠다(§7). 운영 Worker `dokyeong-web`은 Preview URLs를 쓰지 않는다(`apps/web/wrangler.toml`의 `preview_urls = false`).
3. [ ] API 토큰 2개(My Profile → API Tokens → Create Token → Custom token):

| 항목 | 운영 토큰 → `CF_API_TOKEN_PRODUCTION` | 미리보기 토큰 → `CF_API_TOKEN_PREVIEW` |
|---|---|---|
| Token name | `gitlab-ci-production` | `gitlab-ci-preview` |
| Permissions | Workers **Editor**, Specified Workers = `dokyeong-web`(Phase 2에 `dokyeong-gateway` 추가) | Workers **Editor**, Specified Workers = `dokyeong-web-preview`**만** |
| 없어야 하는 권한 | 계정 전체 Workers 권한, DNS, Access(Zero Trust), Account Settings 쓰기 | 같음 + 운영 Worker 권한 |
| Account Resources | 해당 계정 1개만 | 해당 계정 1개만 |
| Client IP filtering | 설정 안 함(GitLab 공용 runner IP 고정 불가) | 같음 |
| TTL | 만료일 90일, 회전 일정 기록 | 같음 |

- 권한 이름·화면(per-Worker 권한, 2026-09 changelog)은 검색 요약 기준 — **확인 필요**. 운영 Worker `dokyeong-web`이 아직 없으면 운영 토큰은 첫 배포 전에 Worker를 대시보드에서 먼저 만든 뒤 발급한다(확인 필요).
- 커스텀 도메인 연결(D-003)은 Owner가 대시보드에서 한다 — CI 토큰에 Zone 권한을 주지 않는다.
- [ ] 생성 직후 토큰 값을 §5.3 변수에 바로 붙여넣고 다른 곳에 저장하지 않는다.
- [ ] 기존 GitHub 배포용 토큰(`CLOUDFLARE_API_TOKEN`, GitHub Secrets)은 §9에서 폐기한다.
- 회전: 90일 또는 유출 의심 시 즉시 — 새 토큰 발급 → GitLab 변수 값 교체 → 이전 토큰 Revoke → 다음 파이프라인으로 확인.

## 7. Cloudflare Access — MR 미리보기 보호 (D-021b, SEC-12, ADR-0007 G4)

Cloudflare 대시보드 → Zero Trust → Access → Applications → Add an application → **Self-hosted**:

| 항목 | 값 |
|---|---|
| Application name | `dokyeong-preview` |
| Application domain | 미리보기 Worker의 `dokyeong-web-preview.<subdomain>.workers.dev`와 Preview URLs(`*-dokyeong-web-preview.<subdomain>.workers.dev`). Worker 설정의 workers.dev·Preview URLs Access 토글(one-click Access)을 쓰면 애플리케이션이 자동으로 만들어질 수 있다(확인 필요) |
| Identity providers | One-time PIN(이메일 OTP) 또는 Owner가 쓰는 IdP |
| Policy | Action = **Allow**, Include → Emails → **Owner 이메일**(이 값은 Cloudflare Access 정책에만 입력. 저장소·MR·문서에 쓰지 않는다) |
| Session duration | 24h 이하 |

- [ ] 미리보기 Worker 설정에서 `workers.dev`·Preview URLs Access 토글을 **둘 다** 켠다(위치·이름 확인 필요).
- [ ] CI의 G4 검사(`scripts/ci/check-access-protected.sh`)는 인증 없는 요청이 401·403 또는 `*.cloudflareaccess.com`으로의 302·303이 아니면 업로드 전·후 모두 실패한다. 시크릿 창 결과와 같아야 한다.
- [ ] 확인: 시크릿 창에서 미리보기 URL 접속 시 Access 로그인 화면이 나오고, Owner 외 이메일로는 OTP가 발급되지 않는다.
- [ ] 미리보기 응답에 `X-Robots-Tag: noindex, nofollow`(ADR-0007 G3)가 있는지 첫 미리보기에서 확인(CI는 업로드 전 `check-preview-artifact.ts`로 산출물을 검사한다).
- Zero Trust Free 플랜 가입 시 결제 수단 등록을 요구할 수 있다(확인 필요). 요구되면 진행 전 PM에 알린다(신규 유료 리소스 정지 조건 확인용).
- G4 검사는 403이라도 응답에 `cf-mitigated` 헤더(Cloudflare 봇 챌린지·WAF 차단 표시)가 있으면 실패로 본다 — Access가 꺼진 상태에서 챌린지 403으로 통과하는 경로를 막는다(REVIEW-HP-020 m1). Access 전용 응답 신호(리다이렉트 형태·헤더)는 첫 미리보기에서 시크릿 창 결과와 비교해 조건을 더 좁힐지 판단한다(확인 필요).

### 7.1 G4-post 실패 시 Owner 조치 (REVIEW-HP-020 m4)

`deploy:preview`는 `wrangler versions upload` **후에** alias URL(`mr-<IID>-dokyeong-web-preview.<subdomain>.workers.dev`)을 다시 검사한다. 이 검사가 실패하면 버전은 이미 올라가 있어 alias가 Access 없이 열릴 수 있다. job 로그에 `OWNER ACTION REQUIRED`가 나오면 아래 순서로 처리한다(화면 이름·위치는 Cloudflare 대시보드 개편에 따라 다를 수 있다 — 확인 필요).

1. **노출 차단**: Cloudflare 대시보드 → Workers → `dokyeong-web-preview` → Settings에서 **Preview URLs를 끈다**. 모든 alias URL이 즉시 응답을 멈추는지 시크릿 창으로 확인한다.
2. **원인 확인**: Zero Trust → Access → Applications → `dokyeong-preview`의 Application domain이 alias 호스트(`*-dokyeong-web-preview.<subdomain>.workers.dev`)를 포함하는지, Policy가 Owner만 Allow인지 확인한다. job 로그의 HTTP 상태도 함께 본다:
   - `HTTP 200` → Access 애플리케이션 또는 Preview URLs Access 토글이 꺼져 있음.
   - `HTTP 403 with cf-mitigated` → Access가 아니라 봇 챌린지·WAF가 응답함(Access 미적용 가능성).
   - `request failed` → DNS·전파 지연 가능성. 2~3분 뒤 재실행해도 같으면 위 두 경우로 본다.
3. **복구 확인**: 설정을 고친 뒤 Preview URLs를 다시 켜고, 시크릿 창에서 alias URL이 Access 로그인 화면을 보이는지 확인한다.
4. **재실행**: MR 화면에서 `deploy:preview`를 다시 실행한다. 업로드 전·후 G4 검사가 모두 통과해야 한다.
5. **기록**: 노출 가능 시간(업로드 시각 ~ 1단계 완료 시각)을 RUNLOG 또는 MR에 남기도록 PM에 알린다. 미리보기 산출물은 noindex + PREVIEW 띠가 있는 preview 빌드이며 시크릿을 담지 않는다(ADR-0007 G3).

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

## 10. `.github/` 디렉터리 처리 — HP-020 Part 2에서 삭제

- HP-020 Part 2 MR에서 `.github/` 전체(workflows 3개, `dependabot.yml`, `CODEOWNERS`, `pull_request_template.md`)를 삭제했다(ADR-0001 §3, HP-020 제약 C-1). git 이력에 남는다.
- 대체물: `.gitlab-ci.yml`(CI/CD), `renovate.json5`(Dependabot), `.gitlab/CODEOWNERS`, `.gitlab/merge_request_templates/Default.md`, [BRANCH_PROTECTION.md](BRANCH_PROTECTION.md)(GitLab판). 대응표는 [SCAFFOLD.md](SCAFFOLD.md) §6 머리말.
- GitHub 저장소가 아직 보관(§9) 전이면, 그 MR이 GitHub에 반영될 경우 GitHub Actions도 더 이상 돌지 않는다 — 이전 순서상 문제없음.

## 11. 완료 확인

- [ ] `main`에 직접 push 시도가 거부된다(`git push origin HEAD:main` → protected branch 오류).
- [ ] 테스트 MR(문서 1줄 변경)을 열고 Owner만 머지 버튼을 볼 수 있다.
- [ ] MR 파이프라인 통과 전 머지 불가, 미해결 스레드가 있으면 머지 불가. 문서만 바꾼 MR은 `secrets-scan` 1개 job만 생성.
- [ ] (§12 활성화 후) 미리보기 URL이 Access 뒤에 있고, 운영 배포는 main 파이프라인의 수동 버튼으로만 실행된다.
- [ ] 결과(완료 일자·남은 확인 필요 항목)를 HP-020 MR 또는 `DUET.md`에 PM이 기록하도록 알린다.

## 12. HP-020 Part 2 이후 Owner 작업 (활성화 순서)

1. **CODEOWNERS 사용자명**: ✅ 완료(2026-12-13) — `.gitlab/CODEOWNERS`에 `@dkyeom` 반영.
2. **CI Lint**: 가져온 프로젝트에서 Build → Pipeline editor(또는 CI Lint)로 `.gitlab-ci.yml` 문법·스키마 확인(로컬에서는 `yaml` 파싱 + `scripts/ci/check-ci-policy.ts`만 검증됨). 첫 MR 파이프라인에서 확인할 항목:
   - `tags: [$RUNNER_TAG]`(rules 변수)가 동작하는지. 안 되면 리터럴 `saas-linux-small-amd64`로 바꾼다(HP-020 C-6).
   - `semgrep-sast` 재정의(stage `check`, rules, `gl-sast-report.json` artifact)와 `sast:gate`가 보고서를 받는지.
   - 문서만 바뀐 MR → `secrets-scan`만 실행(V4). 변수 미설정 상태에서 배포 job이 생성되지 않음(V5).
   - 첫 10개 파이프라인의 job별 소요 시간 → RUNLOG(V6, D-022 예산).
3. **미리보기 켜기**(D-003 후): §6 → §7 → §5.3 변수 → `PREVIEW_DEPLOY_ENABLED=true`. MR 화면의 `deploy:preview` 수동 버튼으로 실행(`PREVIEW_DEPLOY_MODE=auto`면 자동). 환경 `review/<IID>`는 7일 뒤 또는 MR 종료 시 `stop:preview`로 정리(alias 자체는 Access 뒤에 남는다).
4. **운영 배포 켜기**: HP-103b 머지 + main에서 production 빌드 성공 확인 후 `WEB_DEPLOY_ENABLED=true`(G5). 이후 main 파이프라인 → 모든 게이트 통과 → `deploy:production:web` 수동 실행 → `verify:production` 자동.
5. **주간 점검(선택)**: Build → Pipeline schedules → main, 주 1회, 변수 `SCHEDULE_KIND=weekly-audit`(`audit:weekly`·`audit:weekly:npm`만 실행, 회당 약 2.5분). 기본은 꺼 둠(ADR-0013 §8.2 #5).
6. **Renovate 실행 방식 결정**(Mend 호스팅 앱 / CI 예약 / PC 실행 — 외부 서비스·새 토큰이 필요하면 정지 조건 → DUET). 설정은 `renovate.json5`.
7. **롤백**: (1) main 파이프라인의 수동 `rollback:production`(필요하면 `ROLLBACK_VERSION_ID` 입력), (2) CI 불가·분 소진 시 Cloudflare 대시보드 Workers → `dokyeong-web` → Deployments에서 이전 버전으로, 또는 PC에서 Owner 본인 로그인 `pnpm --filter @dokyeong/web exec wrangler rollback --env="" --message "<사유>"`. 에이전트는 수행하지 않는다(ADR-0013 §9).

## 13. 클라우드 세션용 봇 계정 (D-020-4 A안, ADR-0005 §4.1)

가져오기(§2) 이후 클라우드 Claude Code 세션(PO·Architect·Design·Dev)이 GitLab에 역할 브랜치를 push하기 위한 계정이다. **모든 단계는 Owner가 직접** 한다(외부 계정 생성·권한 부여는 에이전트 금지). 값(이메일·비밀번호·토큰)은 이 저장소·채팅·이슈에 쓰지 않는다.

| 순서 | 할 일 | 메모 |
|---|---|---|
| 1 | gitlab.com에 봇 계정 생성(예: 사용자명 `dkyeom-agent`). Owner 개인 계정과 **다른 이메일** 사용 | 이메일 주소는 저장소에 기록하지 않는다 |
| 2 | 봇 계정 2단계 인증 켜기, 비밀번호는 Owner 비밀번호 관리자에만 보관 | — |
| 3 | 프로젝트 → Manage → Members → 봇 계정 초대, 역할 **Developer**, 만료일 지정(선택) | Maintainer 금지. `main`은 §3 보호(push = No one, merge = Maintainer)로 봇이 push·머지할 수 없다 |
| 4 | 봇 계정으로 로그인 → Preferences → Access tokens → Personal access token 생성: scope **`read_repository`·`write_repository`만**, 만료 **≤ 30일** | `api` scope 금지(MR·설정 변경 권한이 생김). 만료 시 4·5를 반복 |
| 5 | 토큰 등록: PO 세션에 "봇 토큰 준비됨"이라고만 알린다 → PO 세션이 Claude Code 클라우드 환경의 **보안 입력 카드**(네트워크 시크릿, 호스트 `gitlab.com`, 사용자명 = 봇 사용자명, 비밀번호 = 토큰)를 띄우고 Owner가 그 카드에 입력 | 세션은 값을 볼 수 없고 프록시가 `gitlab.com` 요청에만 넣는다. 채팅에 붙여 넣지 않는다 |
| 6 | 환경 분리(**필수**, 토큰 등록 전): 토큰을 넣는 클라우드 환경을 이 저장소 전용으로 만든다(현재 Default 환경은 개인 범위 전 저장소 공용) — PO 세션이 전용 환경 생성을 제안하면 승인 | ADR-0005 §4.1 "다른 저장소 세션과 공유하지 않음" |
| 7 | 확인: PO 세션이 GitLab 원격에 역할 브랜치를 push하고 MR을 연다(MR 생성은 Owner 또는 push option — 확인 필요, ADR-0005 §7) | 봇이 `main`에 push를 시도하면 거부되는지도 한 번 확인 |

- 봇 계정 해제: Members에서 제거 → 토큰 폐기(Revoke) → 클라우드 환경의 네트워크 시크릿 삭제.
- GitHub 쪽 클라우드 push(과도기)는 §9 GitHub 보관(Archive) 후 종료된다.
