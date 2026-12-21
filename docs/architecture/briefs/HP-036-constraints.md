# HP-036 Architect 기술 제약 — GitLab CI → GitHub Actions 재이식

> Architect agent, 2026-12-15. 근거: Owner 결정 D-036(GitLab 이전 취소, GitHub 유지), [ADR-0014](../../adr/0014-cicd-github-actions-cloudflare.md)(신규, ADR-0013 대체), ADR-0005 §4.1(개정 3), BASELINE v0.5, [HP-020 제약](HP-020-constraints.md)(GitLab판 — 의미는 승계), DEV-POC-LOCAL-02 제약 L0-7, ADR-0010 §3.2.
> 이 문서의 이름·값은 그대로 쓴다. 따를 수 없으면 구현하지 말고 인계 문서에 사유를 적고 Architect 확인을 받는다. 사실은 2026-12-15 조회, 미확인은 **확인 필요**.

## 0. 먼저 알아야 할 등급 제약 (저장소 공개 범위 결정에 직결)

| 기능 | 공개 저장소(모든 플랜) | 비공개 + GitHub Free | 비공개 + GitHub Pro | 출처 |
|---|---|---|---|---|
| 보호 브랜치 / rulesets | 가능 | **불가** | 가능 | [About protected branches](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches), [About rulesets](https://docs.github.com/en/enterprise-server@3.20/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/about-rulesets)(github.com판 문구와 상충 — **확인 필요**) |
| Environment·environment 시크릿·배포 브랜치 정책 | 가능 | **불가** | 가능 | [Reviewing deployments](https://docs.github.com/actions/managing-workflow-runs/reviewing-deployments) |
| Environment **Required reviewers**·대기 타이머 | 가능 | 불가 | **불가**(Enterprise만) | 같은 문서 |
| secret scanning push protection, CodeQL code scanning | 무료 | 유료 add-on | 유료 add-on | [GitHub security features](https://docs.github.com/en/code-security/getting-started/github-security-features), [push protection 무료(공개)](https://github.blog/2024-02-15-push-protection-is-generally-available-and-free-for-all-public-repositories/) |
| Actions 표준 runner 분 | 무료 | 월 2,000분($12 상당, 2차) | 월 3,000분(**확인 필요**) | [Pricing changes 2026](https://github.com/resources/insights/2026-pricing-changes-for-github-actions)(2차 요약) |

**결론**: **비공개 + GitHub Free는 `main` 보호도, 운영 토큰의 Environment 격리도 불가능 → 채택 불가**(D-020-1·ADR-0014 §1 위반). 선택지는 **(P) 공개 유지** 또는 **(Q) 비공개 + GitHub Pro**(유료) — §9에서 비교, Owner 결정(DUET).

## 1. 워크플로 구성 (파일·트리거)

| 파일 | 트리거 | 내용 |
|---|---|---|
| `.github/workflows/ci.yml` | `pull_request`(대상 `main`), `push`(`main`만), `workflow_dispatch` | 게이트 전체(§3). 마지막 `ci-ok` 집계 job |
| `.github/workflows/deploy-production.yml` | `workflow_dispatch`만(입력 없음) | `main`에서만, Environment `production`: G1·G2 재검사 → wrangler 배포 → 검증 |
| `.github/workflows/rollback-production.yml` | `workflow_dispatch`(입력 `version_id`, 선택) | Environment `production`, 입력 검증 먼저(§6) |
| `.github/workflows/preview.yml` | `workflow_dispatch`(입력 `pr`) **또는** PR 워크플로 내 job — §5 결정 | Environment `preview` |
| `.github/workflows/weekly-audit.yml` | `schedule`(주 1회, 분 단위 무작위) + `workflow_dispatch` | cargo-deny advisories + cargo-audit(`cargo install --locked`) + `pnpm audit` |
| `.github/workflows/poc.yml` | `workflow_dispatch`만 | Environment `poc`, D-034 C1~C5(측정은 DO `apac-ne`) — D-003 이후 활성 |
| `.github/dependabot.yml` | — | §8 |

- **금지 트리거**: `pull_request_target`, `workflow_run`(권한 상승 경로), `issue_comment`·`issues`(외부 입력이 실행을 유발), `repository_dispatch`.
- 이벤트 페이로드(PR 제목·본문·브랜치 이름·커밋 메시지)를 `run:`에 `${{ }}`로 직접 넣지 않는다 — 필요하면 `env:`로 받아 따옴표로 사용(스크립트 주입 방지).

## 2. 공통 보안 규칙 (모든 워크플로)

| ID | 규칙 |
|---|---|
| A-1 | 최상위 `permissions: {}`(전부 없음), job마다 필요한 것만 — 기본 `contents: read`. 쓰기 권한(`contents: write`, `pull-requests: write`, `id-token: write` 등)은 이 문서에 명시된 job만(현재 **없음**) |
| A-2 | 모든 `uses:`는 **40자 커밋 SHA 고정** + 주석으로 버전 태그(`# v4.2.2`). 로컬 액션(`./`)·Docker 액션은 digest 고정. 허용 액션 목록(`actions/checkout`, `actions/setup-node`, `actions/cache`, `actions/upload-artifact`, `actions/download-artifact`, `dtolnay/rust-toolchain` 또는 `rustup` 직접 실행 중 하나) — 그 밖은 Architect 리뷰 MR |
| A-3 | `actions/checkout`은 `persist-credentials: false`(토큰을 `.git/config`에 남기지 않음), 기본 `fetch-depth: 1`(gitleaks job만 `0`) |
| A-4 | **저장소 수준 시크릿 금지**(push 트리거로 어느 브랜치에서든 읽을 수 있음). 모든 시크릿은 **Environment 시크릿** + 배포 브랜치 정책 — `production`·`poc` = `main`만, `preview` = §5 |
| A-5 | 시크릿은 해당 명령 한 줄의 `env:`로만 전달(job 수준 `env`에 두지 않음). `set -x`·`env`·`printenv` 출력 금지, `ACTIONS_STEP_DEBUG` 시크릿을 두지 않음 |
| A-6 | runner = GitHub 호스팅 `ubuntu-24.04`(라벨 고정, `ubuntu-latest` 금지). self-hosted runner 사용 금지(공개 저장소에서 fork PR 코드 실행 위험) |
| A-7 | **결정(2026-12-15): `container:` 미사용 — 호스트 runner(`ubuntu-24.04`) + setup 액션 + 고정 버전**(Node = `.node-version`, Rust = `rust-toolchain.toml`). 이유: 이미지 pull 시간 절약, 그리고 slim 이미지의 CA 인증서 부재 문제 제거(HP-029 L0: `node:*-slim`에 `ca-certificates`가 없어 workerd가 시작되지 않아 apt 설치가 필요했음 — ubuntu-24.04 runner에는 시스템 CA가 있음). 예외는 서비스 컨테이너(`rust-pgdiff`의 PostgreSQL 17, digest 고정)뿐. 컨테이너가 꼭 필요해지면 digest 고정 + `ca-certificates`를 이미지 빌드 단계에서 포함(job 안 apt 설치 금지). 바이너리 도구(gitleaks·cargo-deny·actionlint)는 체크섬 검증(현행과 같음) |
| A-8 | GitHub Actions에서 LLM 에이전트 실행 금지, LLM API 키 미보관(D-021c 원칙 승계) |
| A-9 | 모든 job `timeout-minutes` 명시(HP-020 C-2 값 승계) |

## 3. CI 게이트 (`ci.yml`) — GitLab job 대응

| GitLab job | Actions job(id) | 비고 |
|---|---|---|
| (신규) | `changes` | 변경 영역 판정 — §4. 출력 `ts`·`rust`·`web`·`npm`·`sast`·`pgdiff`·`wasm` |
| `ts` | `ts` | + `check-web-deps.ts` + `check-ci-policy.ts`(Actions판) + **actionlint**(§7) |
| `rust` | `rust` | `ontology-core` wasm32 빌드 포함, `--exclude ontology-pgdiff` |
| `rust:pgdiff` | `rust-pgdiff` | `services: postgres: image: postgres:17@sha256:…`, `POSTGRES_HOST_AUTH_METHOD: trust`(job 전용 네트워크) |
| `supply-chain:rust` / `supply-chain:npm` | `supply-chain-rust` / `supply-chain-npm` | 동일 |
| `secrets-scan` | `secrets-scan` | gitleaks 체크섬 검증, `fetch-depth: 0` — **항상 실행** |
| `semgrep-sast` + `sast:gate` | `sast` | GitLab 템플릿 대체: **공개(P)면 CodeQL(JS/TS) 무료** — `github/codeql-action` SHA 고정, `security-events: write` 필요(A-1 예외로 이 job만 허용). **비공개(Q)면 CodeQL 불가** → Semgrep CE를 버전·체크섬 고정 바이너리로 실행 + 기존 `sast-gate.ts`(보고서 형식 어댑터 필요) |
| `build:web:preview` / `e2e:web`(+perf 게이트) | `web-build-preview` / `web-e2e` | artifact로 `apps/web/out` 전달, perf 게이트는 `web-e2e` 안(ADR-0010 §3.2) |
| `wasm:ontology` / `workers` | `wasm-ontology` / `workers` | `workers`는 `needs: wasm-ontology`, 같은 `if` 조건(DEV-POC-LOCAL-02 L0-7) |
| (신규) | **`ci-ok`** | `needs:` 위 전부, `if: always()`, 하나라도 `failure`·`cancelled`면 실패(`skipped`는 통과). **브랜치 보호의 필수 체크는 `ci-ok` 하나** |

## 4. 경로 조건 — **job 내부 변경 감지 채택**(워크플로 `paths` 필터 미사용)
- 이유: 워크플로 수준 `paths:`로 실행이 생략되면 필수 체크가 "대기"로 남아 머지가 막히거나, 필수 체크를 빼면 게이트가 사라진다. 단일 워크플로 + `changes` job + job `if:` + `ci-ok` 집계면 생략된 job은 `skipped`(통과)로 처리되어 둘 다 해결된다.
- 구현: 서드파티 액션(`dorny/paths-filter` 등) 대신 **저장소 스크립트** `scripts/ci/changed-areas.ts` — `git diff --name-only <base>...<head>`(PR: `github.event.pull_request.base.sha`, push: `github.event.before`, 최초 push·`workflow_dispatch`: 전 영역 참)로 HP-020 C-4 경로 표와 같은 영역 판정, `$GITHUB_OUTPUT`에 기록. 경로 표는 스크립트의 단일 상수, 단위 테스트 포함.
- `secrets-scan`·`ci-ok`·`changes`는 항상 실행. `workflow_dispatch`는 전 영역.

## 5. 미리보기 배포 (PR)
| 항목 | 규칙 |
|---|---|
| 대상 | **같은 저장소 PR만**: `github.event.pull_request.head.repo.full_name == github.repository`. fork PR은 생성하지 않음(fork는 시크릿도 없음) |
| 수동성 | **(P) 공개**: PR 워크플로 안의 `deploy-preview` job + Environment `preview`의 **Required reviewers = Owner** → 승인 버튼이 곧 "수동 실행". **(Q) 비공개 Pro**: reviewers 불가 → 별도 `preview.yml`(`workflow_dispatch`, 입력 `pr`) — 실행 권한이 있는 주체가 수동 실행 |
| 토큰 | Environment `preview` 시크릿 `CF_API_TOKEN_PREVIEW`(미리보기 Worker 전용 per-Worker 토큰) |
| 남는 위험 | `preview` 환경은 PR 브랜치에서 실행되므로 브랜치 정책을 `main`만으로 묶을 수 없다 → 쓰기 권한자(클라우드 세션의 Claude GitHub App 포함)가 만든 브랜치 워크플로가 미리보기 토큰에 닿을 수 있다. 영향 = 미리보기 Worker(Access 뒤)의 내용 교체로 제한(운영 Worker 권한 없음 — SEC-43). (P)는 reviewers로 차단, (Q)는 이 잔여 위험을 수용 |
| 검증 | G3·G4(현행 `check-preview-artifact.ts`, `check-access-protected.sh`) 그대로 |

## 6. 운영 배포·롤백·동시성

| 항목 | 규칙 |
|---|---|
| 실행 | `deploy-production.yml`은 `workflow_dispatch`만. `if: github.ref == 'refs/heads/main'` + Environment `production`(배포 브랜치 정책 `main`만) |
| 승인 | **(P)**: Required reviewers = Owner(D-036). **(Q)**: reviewers 불가 → **첫 step에서 `github.actor`가 Owner 로그인(저장소 변수 `OWNER_LOGIN`)과 일치하지 않으면 실패** + `github.triggering_actor`도 같은지 확인. Claude GitHub App이 `workflow_dispatch`를 호출할 수 있는지(App의 `actions: write` 권한 여부)는 **확인 필요** — 이 검사가 그 경우에도 차단 |
| 게이트 연계 | 배포 job은 `main` HEAD 커밋의 `ci.yml` 실행이 성공했는지 GitHub API(`actions: read`)로 확인 후 진행(GitLab의 "같은 파이프라인 needs" 대체) |
| 산출물 | 배포 워크플로 안에서 production 빌드를 **다시 한다**(G1·G2), PR artifact 재사용 금지 |
| 동시성 | `concurrency: { group: production, cancel-in-progress: false }` — 배포·롤백 공유(GitLab `resource_group: production` 대응). CI는 `concurrency: { group: ci-${{ github.ref }}, cancel-in-progress: true }`, 미리보기 `preview-${{ pr }}` |
| 롤백 | `rollback-production.yml`: 입력 `version_id`를 **첫 step에서 정규식 검증**(`^[0-9a-f-]{36}$` 또는 빈 값) 후 `wrangler rollback … --message … -y`. 승인·동시성은 운영 배포와 동일 |
| 검증 | `verify-production.sh`(재시도 포함, REVIEW-HP-020 m3) |

## 7. 캐시·artifact·도구

| 항목 | 규칙 |
|---|---|
| 캐시 | `actions/cache`, 키 = `${{ runner.os }}-<종류>-${{ hashFiles('pnpm-lock.yaml') }}` / `hashFiles('Cargo.lock','rust-toolchain.toml')`, wasm-bindgen CLI는 `wbg-0.2.130`. GitHub 캐시는 **브랜치 범위**(PR은 기본 브랜치 캐시를 읽을 수 있지만 `main`은 PR 캐시를 읽지 않음) → 캐시 오염이 운영 배포로 번지지 않음. 배포 워크플로는 캐시를 읽기만 하되 **pnpm `--frozen-lockfile` 무결성 검사**가 최종 방어 |
| artifact | `actions/upload-artifact`, `retention-days`: 미리보기 빌드 1, e2e 보고서 7, perf 결과 7. 비공개면 artifact 저장 한도(Free 500 MB — 2차)에 유의 |
| actionlint | **채택**: `rhysd/actionlint` 최신 1.7.x(조회 시 버전 확정, 3일 규칙), 릴리스의 `actionlint_<ver>_checksums.txt`로 SHA-256 검증 후 실행(`ts` job + `check-local.sh`). 새 npm/cargo 의존성 아님(바이너리 도구) — 버전·체크섬은 워크플로 주석과 `docs/dev`에 기록 |

## 8. 의존성 업데이트 — **Dependabot 확정**, `renovate.json5` 제거
| 항목 | 값 |
|---|---|
| 생태계 | `npm`(루트 pnpm — 지원 범위 **확인 필요**), `cargo`, `github-actions`, `pip`(`apps/web/scripts/fonts`, 해시 포함 requirements — 지원 여부 **확인 필요**, 불가 시 제외·수동) |
| 주기 | 주 1회(월요일, Asia/Seoul 06:00 이전), `open-pull-requests-limit: 2` |
| cooldown | `default-days: 3`(2026-07부터 기본 3일 — pnpm `minimumReleaseAge`와 일치), `semver-major-days: 14` — [Dependabot cooldown](https://github.blog/changelog/2026-07-14-dependabot-version-updates-introduce-default-package-cooldown/) |
| 그룹 | 생태계별 minor+patch 한 PR, major는 개별 PR. 보안 업데이트는 cooldown·일정 무시(기본) |
| 액션 | `github-actions` 업데이트는 SHA 고정 형식 유지(Dependabot이 SHA + 주석 버전을 함께 갱신) |
| 이유 | GitHub 내장(외부 서비스·토큰 없음 — 정지 조건 비해당), cooldown으로 3일 규칙 충족 |

## 9. CI 예산 (D-022 재추정, GitHub Actions 기준)
가정(추정): 월 PR 실행 40회(평균 영역 선택 후 약 15분) + `main` push 40회(약 10분) + 주간 점검 4회(약 6분, cargo-audit 소스 빌드 포함) + 배포·롤백·미리보기 수동 약 20회(약 3분) ≈ **월 약 1,080분**(첫 실측으로 확정).

| 공개 범위 | 분 한도 | 예산 판단 | 보안 기능 |
|---|---|---|---|
| **(P) 공개** | 표준 runner 무료 | 제한 없음(동시 실행 수 한도만) | reviewers·rulesets·environment·push protection·CodeQL 모두 무료 |
| (비공개 + Free) | 2,000분 | 분은 충분 | **`main` 보호·environment 불가 → 채택 불가**(§0) |
| **(Q) 비공개 + Pro** | 3,000분(확인 필요) | 충분(약 36%) | 보호 브랜치·environment 가능, **reviewers·push protection·CodeQL 불가** → actor 검사(§6), gitleaks(이미 게이트), Semgrep CE 대체 |

**Architect 의견(PM 권고 "비공개 전환"과 병기)**:
- PM 근거: 위협 모델·보안 통제 문서가 공개될 이유가 없음, 포트폴리오는 사이트로 공개.
- Architect 근거: 보안 통제의 **강제력**으로 보면 (P) 공개가 (Q)보다 강하다 — 운영 배포의 사람 승인(reviewers), push 단계 비밀 차단, CodeQL이 무료이고 (Q)에서는 모두 대체 통제(actor 검사·gitleaks·Semgrep)로 약해진다. 문서 비공개는 통제가 아니라 은닉이며, 저장소에는 시크릿이 없다(SEC-01). 단 (P)는 **공개 내용 점검**이 선행돼야 한다: Owner 개인·재직사 정보(D-004 범위), DUET의 비공개 의사결정, 이메일 등 — 필요 시 해당 파일을 정리.
- **권고: (P) 공개 유지 + 공개 내용 점검**, 비공개가 필요하면 **(Q) 비공개 + Pro**(유료, 정지 조건 → Owner 결정). **비공개 + Free는 불가.**

## 10. `check-ci-policy.ts` Actions판 규칙 (GitLab판 1~13 대응)

| GitLab 규칙 | Actions판 규칙 |
|---|---|
| 1 job 존재·고정 속성 | A1: §1·§3의 워크플로·job id 존재, `timeout-minutes`, `runs-on: ubuntu-24.04` |
| 2 배포 계열 속성 | A2: 배포·롤백·미리보기·PoC job은 `environment` 지정, 운영·롤백은 `workflow_dispatch`만 + `concurrency.group: production` + `cancel-in-progress: false`, (Q)면 actor 검사 step이 첫 step |
| 3 이미지 digest | A3: `uses:`는 40자 SHA(로컬 `./` 제외), `container`·`services` 이미지는 `@sha256:` |
| 4 include 제한 | A4: `uses:`의 소유자 허용 목록(§2 A-2), 재사용 워크플로는 저장소 내부만 |
| 5 디버그·토큰 변수 | A5: `ACTIONS_STEP_DEBUG`·`ACTIONS_RUNNER_DEBUG` 문자열 없음, `CLOUDFLARE_API_TOKEN`이 job·workflow 수준 `env`에 없음(step `env`만) |
| 6 토큰 위치 | A6: `secrets.CF_API_TOKEN_PRODUCTION`은 운영·롤백 워크플로에만, `…_PREVIEW`는 미리보기 job에만, `…_POC`는 `poc.yml`에만 |
| 7 콘텐츠 모드 | A7: `build:preview`·`DK_CONTENT_MODE`는 `web-build-preview`에만(+ G1 검사 줄) |
| 8 다른 CI 잔재 | A8: `.gitlab-ci.yml` 부재, `$CI_`·`rules:` 같은 GitLab 문법 없음 |
| 9 예약 실행 | A9: `schedule` 트리거는 `weekly-audit.yml`에만 |
| 10 heavy runner | A10: self-hosted runner 라벨 금지(`runs-on`은 고정 라벨만) |
| 11 롤백 입력 검증 | A11: 롤백 첫 step이 `version_id` 정규식 검증 |
| 12 web 의존성 게이트 | A12: `ts` job이 `check-web-deps.ts` 실행 |
| 13 cargo-audit 설치 | A13: `weekly-audit`의 cargo-audit은 `cargo install --locked "cargo-audit@<정확 버전>"` |
| (신규) | A14: 최상위 `permissions: {}`, job `permissions`는 허용 목록 이하(§2 A-1, `sast`의 `security-events: write`만 예외). A15: 금지 트리거 없음(§1). A16: `actions/checkout`에 `persist-credentials: false`. A17: `run:` 안에 `${{ github.event.* }}` 직접 보간 없음. A18: `ci-ok`가 `needs`로 모든 게이트 job을 포함하고 브랜치 보호 필수 체크 문서와 일치. A19: `wasm-ontology`·`workers`의 `if` 동일 |

## 11. 기존 산출물 처리
| 대상 | 처리 |
|---|---|
| `.gitlab-ci.yml`, `.gitlab/`, `renovate.json5` | 삭제(git 이력에 남음) |
| `scripts/ci/*.ts`·`*.sh` | 재사용. GitLab 변수(`CI_*`, `CF_WORKERS_SUBDOMAIN` 등)를 쓰는 부분만 GitHub 변수로 어댑트(`deploy-env.ts`는 `$GITHUB_OUTPUT`) |
| `docs/dev/GITLAB-MIGRATION.md` | "보관(D-036으로 취소)" 머리말 추가, 내용 유지 |
| `docs/dev/BRANCH_PROTECTION.md` | GitHub rulesets판(D-036 §6.2) + 필수 체크 = `ci-ok` |

## 12. 완료 기준 (Dev)
| # | 기준 |
|---|---|
| V1 | `check-ci-policy.ts`(Actions판) + 단위 테스트(규칙별 위반 사례), actionlint 통과 |
| V2 | 첫 PR에서 `ci-ok` 성공, 영역 선택 동작(문서만 바뀐 PR = `changes`·`secrets-scan`·`ci-ok`만 실행) |
| V3 | 운영·미리보기·PoC 워크플로는 시크릿 미등록 상태에서 안전하게 실패(배포 시도 없음) |
| V4 | 첫 10회 실행의 job별 시간 기록 → §9 갱신(Architect) |

## 13. 변경 이력
| 일자 | 내용 |
|---|---|
| 2026-12-15 | 신규 |
| 2026-12-15 | A-7 결정: `container:` 미사용(호스트 runner + setup 액션) — HP-029 L0 CA 인증서 문제 반영 |
