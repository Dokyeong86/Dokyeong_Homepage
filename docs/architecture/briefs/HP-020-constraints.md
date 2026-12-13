# HP-020 Architect 기술 제약 — `.gitlab-ci.yml` 및 GitLab 전환

> Architect agent, 2026-12-13. 근거: ADR-[0013](../../adr/0013-cicd-gitlab-cloudflare.md)(CI/CD), ADR-[0001](../../adr/0001-hosting-and-source-control.md) 개정 2, ADR-[0005](../../adr/0005-autonomous-development-loop.md) 개정 1, ADR-[0007](../../adr/0007-runtime-platform.md) §3.4(G1~G5), ADR-[0011](../../adr/0011-monorepo-and-toolchain.md) §6, [BASELINE v0.3](../../security/BASELINE.md) SEC-01~04·08·09·12·43.
> 이 문서의 이름·값은 **그대로 쓴다**. 따를 수 없으면 구현하지 말고 사유를 RUNLOG에 남긴 뒤 Architect 확인을 받는다. RUN-03 C3-1~C3-14의 GitHub 전용 항목은 이 문서로 대체된다(원칙은 유지).
> 범위 밖: Cloudflare·GitLab 계정 설정 변경(Owner), 실제 배포 활성화(D-003 이후 Owner가 변수 설정), `deploy:production:gateway`(Phase 2 — 이름만 예약).

## C-1 파일

| 동작 | 경로 | 비고 |
|---|---|---|
| 추가 | `.gitlab-ci.yml` | 단일 파일. 다른 파일 `include: local`은 쓰지 않는다(정책 검사 단순화) |
| 추가 | `apps/web/wrangler.toml` | C-10 |
| 추가 | `scripts/ci/check-ci-policy.ts` (+ `scripts/ci/test/*.test.ts`) | C-12 |
| 추가 | `scripts/ci/sast-gate.ts`, `scripts/ci/sast-allowlist.json`(빈 배열 `[]`) | C-9 |
| 추가 | `scripts/ci/check-npm-licenses.ts` | C-11 |
| 추가 | `scripts/ci/check-preview-artifact.ts`, `scripts/ci/check-access-protected.sh`, `scripts/ci/verify-production.sh` | C-8 |
| 추가 | `scripts/check-local.sh` | PC push 전 로컬 검사(영역별, CI와 같은 명령) — ADR-0005 §3 |
| 추가 | `.gitlab/merge_request_templates/Default.md` | 목적 / 변경 요약 / 테스트 근거 / 보안 영향 / 아키텍처 영향(서비스 경계·계약·보안 통제·관측성 4줄) / compute 영향 / Owner 확인 필요 |
| 추가 | `.gitlab/CODEOWNERS` | `* @<Owner GitLab 사용자명>` — 사용자명은 Owner 확인 전까지 `{{OWNER_GITLAB_USERNAME}}` 자리표시 + MR "Owner 확인 필요"에 기재. 이메일 금지 |
| 추가 | `renovate.json5` | C-14 (실행 방식은 Owner 결정 — 설정 파일만) |
| 추가 | `.devcontainer/devcontainer.json`, `.devcontainer/Dockerfile` | C-15 |
| 삭제 | `.github/` 전체(workflows 3개, dependabot.yml, CODEOWNERS, pull_request_template.md) | ADR-0001 §3. git 이력에 남음 |
| 개정 | `docs/dev/BRANCH_PROTECTION.md` → GitLab 설정 절차(ADR-0013 §7 표 그대로, 화면 이름은 "확인 필요" 표기) | Dev 소유 문서 |
| 개정 | `apps/web/playwright.config.ts` | C-13 |
| 개정 | `package.json`(루트) | devDependency `yaml` **2.9.1**(lockfile에 이미 있는 버전 — 신규 패키지 아님), `wrangler`는 `apps/web` devDependency(C-10) |

## C-2 stages와 job 이름 (고정)

`stages: [check, test, build, e2e, deploy, verify]` — `test`는 GitLab SAST 템플릿 호환용(템플릿의 미생성 job이 참조). 우리 job은 `test` stage에 두지 않는다.

| Job | stage | image | tags | timeout | interruptible | needs |
|---|---|---|---|---|---|---|
| `ts` | check | NODE | `saas-linux-small-amd64` | 15m | true | `[]` |
| `rust` | check | RUST | `$RUNNER_TAG`(C-6) | 20m | true | `[]` |
| `supply-chain:rust` | check | RUST | `saas-linux-small-amd64` | 10m | true | `[]` |
| `supply-chain:npm` | check | NODE | `saas-linux-small-amd64` | 10m | true | `[]` |
| `secrets-scan` | check | NODE | `saas-linux-small-amd64` | 10m | true | `[]` |
| `semgrep-sast` | check(재정의) | 템플릿 | 템플릿 | 15m | true | `[]` |
| `sast:gate` | check | NODE | `saas-linux-small-amd64` | 5m | true | `semgrep-sast`(artifacts: true) |
| `build:web:preview` | build | NODE | `$RUNNER_TAG` | 15m | true | `[]` |
| `build:web:production` | build | NODE | `saas-linux-small-amd64` | 15m | true | `[]` |
| `e2e:web` | e2e | NODE_FULL | `$RUNNER_TAG` | 20m | true | `build:web:preview`(artifacts: true) |
| `deploy:preview` | deploy | NODE | `saas-linux-small-amd64` | 15m | **false** | `build:web:preview`(artifacts: true) |
| `stop:preview` | deploy | NODE | `saas-linux-small-amd64` | 5m | false | `[]` |
| `deploy:production:web` | deploy | NODE | `saas-linux-small-amd64` | 15m | **false** | C-7 |
| `verify:production` | verify | NODE | `saas-linux-small-amd64` | 5m | false | `deploy:production:web` |
| `rollback:production` | deploy | NODE | `saas-linux-small-amd64` | 10m | false | `[]` |
| `audit:weekly` | check | RUST(+Node 설치 없이 cargo-deny만) 또는 NODE | `saas-linux-small-amd64` | 10m | true | `[]` |

- 모든 job: `allow_failure: false`(명시가 없으면 기본값). 예외는 `deploy:preview`·`stop:preview`의 수동 규칙(`allow_failure: true`)뿐.
- 배포 계열(`deploy:*`, `stop:preview`, `verify:production`, `rollback:production`)은 tags를 **리터럴 `saas-linux-small-amd64`** 로 쓴다(변수 금지).

## C-3 `workflow:rules`와 job 규칙 식

```yaml
workflow:
  rules:
    - if: $CI_PIPELINE_SOURCE == "merge_request_event"
    - if: $CI_PIPELINE_SOURCE == "push" && $CI_COMMIT_BRANCH == $CI_DEFAULT_BRANCH
    - if: $CI_PIPELINE_SOURCE == "web"
    - if: $CI_PIPELINE_SOURCE == "schedule" && $SCHEDULE_KIND == "weekly-audit"
    - when: never
```

이름 붙인 조건(아래 표에서 사용):
- **MR** = `$CI_PIPELINE_SOURCE == "merge_request_event"`
- **MR-same** = MR `&& $CI_MERGE_REQUEST_SOURCE_PROJECT_ID == $CI_PROJECT_ID` (fork MR 제외)
- **MAIN** = `$CI_PIPELINE_SOURCE == "push" && $CI_COMMIT_BRANCH == $CI_DEFAULT_BRANCH && $CI_COMMIT_REF_PROTECTED == "true"`
- **WEB** = `$CI_PIPELINE_SOURCE == "web"` (Owner 수동 전체 실행 — 영역 선택 없음)
- **WEB-MAIN** = WEB `&& $CI_COMMIT_BRANCH == $CI_DEFAULT_BRANCH`

| Job | 규칙 (위에서부터 첫 일치) |
|---|---|
| `ts` | WEB → on_success · (MR 또는 MAIN) + `changes: *ts_paths` |
| `rust`, `supply-chain:rust` | WEB · (MR 또는 MAIN) + `changes: *rust_paths` |
| `supply-chain:npm` | WEB · (MR 또는 MAIN) + `changes: *npm_paths` |
| `secrets-scan` | WEB · MR · MAIN (영역 선택 없음) |
| `semgrep-sast`, `sast:gate` | WEB · MAIN · MR + `changes: *sast_paths` (규칙을 **재정의**해 템플릿 규칙을 대체) |
| `build:web:preview`, `e2e:web` | WEB · (MR 또는 MAIN) + `changes: *web_paths` |
| `build:web:production` | (MAIN 또는 WEB-MAIN) `&& $WEB_DEPLOY_ENABLED == "true"` + MAIN은 `changes: *web_paths`. (HP-103b에서 MR + `web_paths` 규칙을 추가 — G5) |
| `deploy:production:web` | `build:web:production`과 같은 조건 → `when: manual`, `allow_failure: false` |
| `verify:production` | 같은 조건 → `when: on_success` |
| `rollback:production` | (MAIN 또는 WEB-MAIN) `&& $WEB_DEPLOY_ENABLED == "true"` → `when: manual`, `allow_failure: true` (영역 선택 없음) |
| `deploy:preview` | MR-same `&& $PREVIEW_DEPLOY_ENABLED == "true" && $PREVIEW_DEPLOY_MODE == "auto"` + `changes: *web_paths` → on_success · MR-same `&& $PREVIEW_DEPLOY_ENABLED == "true"` + `changes: *web_paths` → `when: manual`, `allow_failure: true` |
| `stop:preview` | `deploy:preview`와 **같은 조건**, 항상 `when: manual`, `allow_failure: true` |
| `audit:weekly` | `$CI_PIPELINE_SOURCE == "schedule" && $SCHEDULE_KIND == "weekly-audit"` 만 |

- 다른 job은 schedule 파이프라인에서 생성되지 않아야 한다(위 규칙에 schedule 조건 없음).
- 경로 목록은 YAML 앵커(`&ts_paths` 등)로 한 번만 정의하고 `rules:changes`에서 `*alias`로 참조한다(`!reference`는 쓰지 않는다).

## C-4 변경 영역 경로

| 앵커 | 경로 |
|---|---|
| `ts_paths` | `apps/**/*`, `packages/**/*`, `tools/**/*`, `scripts/**/*`, `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `.npmrc`, `.node-version`, `tsconfig.base.json`, `eslint.config.js`, `.prettierrc.json`, `.prettierignore`, `renovate.json5`, `.gitlab-ci.yml` |
| `web_paths` | `apps/web/**/*`, `packages/**/*`, `docs/design/assets/quest/web/**/*`(2026-12-13 PO 추가, REVIEW-HP-020 D6), `scripts/ci/**/*`, `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `.npmrc`, `.node-version`, `tsconfig.base.json`, `.gitlab-ci.yml` |
| `rust_paths` | `crates/**/*`, `services/**/*`, `Cargo.toml`, `Cargo.lock`, `rust-toolchain.toml`, `rustfmt.toml`, `clippy.toml`, `deny.toml`, `scripts/check-domain-deps.sh`, `.gitlab-ci.yml` |
| `npm_paths` | `package.json`, `apps/*/package.json`, `packages/*/package.json`, `tools/**/package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `.npmrc`, `scripts/ci/check-npm-licenses.ts`, `.gitlab-ci.yml` |
| `sast_paths` | `**/*.{ts,tsx,js,jsx,mjs,cjs}`, `.gitlab-ci.yml` |

문서만 바뀐 MR(`docs/**`, `*.md`)은 `secrets-scan`만 실행되어야 한다 — AC로 확인.

## C-5 캐시

| 캐시 | `key` | paths | 쓰기 job(`pull-push`) | 읽기 job(`pull`) |
|---|---|---|---|---|
| pnpm | `key: files: [pnpm-lock.yaml]`, `prefix: pnpm` | `.pnpm-store/` | `ts` | 나머지 Node job(배포 계열 포함) |
| cargo | `key: files: [Cargo.lock, rust-toolchain.toml]`, `prefix: cargo` | `.cargo-home/registry/`, `.cargo-home/git/`, `target/` | `rust` | `supply-chain:rust`(registry만 의미 있음) |
| playwright | `key: files: [pnpm-lock.yaml]`, `prefix: pw` | `.ms-playwright/` | `e2e:web` | — |

- Node job 공통 준비: `corepack enable` → `pnpm config set store-dir .pnpm-store` → `pnpm install --frozen-lockfile`(배포 계열은 `--filter @dokyeong/web...`).
- 전역 `variables`: `NEXT_TELEMETRY_DISABLED: "1"`, `CARGO_TERM_COLOR: always`, `CARGO_HOME: $CI_PROJECT_DIR/.cargo-home`, `PLAYWRIGHT_BROWSERS_PATH: $CI_PROJECT_DIR/.ms-playwright`, `COREPACK_ENABLE_DOWNLOAD_PROMPT: "0"`, `WRANGLER_SEND_METRICS: "false"`, `PREVIEW_DEPLOY_MODE: manual`(Owner가 프로젝트 변수로 덮어씀).

## C-6 이미지·도구·runner 태그

| 기호 | 값 |
|---|---|
| NODE | `node:22.23.5-bookworm-slim@sha256:<digest>` |
| NODE_FULL | `node:22.23.5-bookworm@sha256:<digest>`(브라우저 의존 라이브러리 설치용) |
| RUST | `rust:1.97.0-slim-bookworm@sha256:<digest>` |

- digest는 Dev가 레지스트리에서 조회해 넣고 조회 일자를 주석으로 남긴다. 태그만 쓰면 C-12 정책 검사가 실패해야 한다.
- gitleaks **8.30.1**: 현 `ci.yml`과 같은 URL·SHA-256(`551f6fc8…f2470eb`) 검증 후 실행, `GIT_DEPTH: "0"`, `gitleaks git . --redact --no-banner --exit-code 1`.
- cargo-deny **0.22.3**: GitHub 릴리스의 `x86_64-unknown-linux-musl` tarball + 릴리스가 제공하는 SHA-256 검증(값과 조회 일자 주석). `cargo deny --locked check --all-features`(현 `deny.toml`).
- `$RUNNER_TAG`: job `rules:` 항목의 `variables:`로 정한다 — MR 규칙에서는 `RUNNER_TAG: $HEAVY_RUNNER_TAG`, 그 외 규칙에서는 `RUNNER_TAG: saas-linux-small-amd64`. 전역 기본값 `HEAVY_RUNNER_TAG: saas-linux-small-amd64`. `rust`도 같은 방식. 태그 변수 확장이 rules 변수로 동작하는지 첫 MR에서 확인하고, 안 되면 `$RUNNER_TAG` 대신 리터럴 `saas-linux-small-amd64`로 두고 RUNLOG에 기록(PC runner는 후속).

## C-7 job 내용

| Job | 스크립트 순서 | artifacts |
|---|---|---|
| `ts` | 준비 → `pnpm typecheck` → `pnpm lint` → `pnpm format:check` → `pnpm test` → `node scripts/ci/check-ci-policy.ts` → `bash scripts/check-no-server-actions.sh` | — |
| `rust` | `cargo fmt --all -- --check` → `cargo clippy --workspace --all-targets --locked -- -D warnings` → `cargo test --workspace --locked` → `./scripts/check-domain-deps.sh` | — |
| `supply-chain:rust` | cargo-deny 설치(C-6) → `cargo deny --locked --all-features check`(전역 옵션은 `check` 앞 — REVIEW-HP-020 D1) | — |
| `supply-chain:npm` | 준비 → `pnpm audit --audit-level high` → `node scripts/ci/check-npm-licenses.ts` | — |
| `secrets-scan` | gitleaks(C-6) | — |
| `semgrep-sast` | 템플릿 그대로. 재정의 키: `stage: check`, `rules`(C-3), `variables: SAST_EXCLUDED_PATHS: "spec, test, tests, tmp, e2e, node_modules, target, apps/web/out, apps/web/.next, .pnpm-store, .cargo-home, .ms-playwright, docs"`, `artifacts: paths: [gl-sast-report.json]`(보고서를 다음 job에 넘기기 위함, `reports`는 템플릿 값 유지) | `gl-sast-report.json` |
| `sast:gate` | `node scripts/ci/sast-gate.ts gl-sast-report.json` | — |
| `build:web:preview` | 준비 → `pnpm --filter @dokyeong/design-tokens build`(필요 시) → `pnpm --filter @dokyeong/web build:preview` → `node scripts/ci/check-preview-artifact.ts apps/web/out`(G3) → `pnpm --filter @dokyeong/web content:check \|\| echo "WARN production content not ready (HP-103b)"` (정보용) | `apps/web/out/`, `expire_in: 2 days` |
| `build:web:production` | **G1**: `test -z "${DK_CONTENT_MODE:-}" \|\| test "$DK_CONTENT_MODE" = production` → 준비 → `pnpm --filter @dokyeong/web build` → **G2**: `pnpm --filter @dokyeong/web check:release` | `apps/web/out/`, `expire_in: 14 days` |
| `e2e:web` | 준비 → `pnpm --filter @dokyeong/web exec playwright install --with-deps chromium` → `pnpm --filter @dokyeong/web test:e2e` (`PLAYWRIGHT_CHROME_CHANNEL: chromium`) | `reports: junit: apps/web/test-results/junit.xml`, 실패 시 `apps/web/test-results/` `expire_in: 7 days` |
| `deploy:preview` | **G3** `node scripts/ci/check-preview-artifact.ts apps/web/out` → **G4-pre** `bash scripts/ci/check-access-protected.sh "https://dokyeong-web-preview.${CF_WORKERS_SUBDOMAIN}.workers.dev/"` → 준비(`--filter @dokyeong/web...`) → `CLOUDFLARE_API_TOKEN="$CF_API_TOKEN_PREVIEW" pnpm --filter @dokyeong/web exec wrangler versions upload --env preview --preview-alias "mr-${CI_MERGE_REQUEST_IID}" --tag "${CI_COMMIT_SHORT_SHA}" --message "MR !${CI_MERGE_REQUEST_IID} pipeline ${CI_PIPELINE_ID}"` → **G4-post** 같은 스크립트로 alias URL 검사 | `environment` C-8 |
| `stop:preview` | `GIT_STRATEGY: none`. `echo`로 "alias는 Access 뒤에 남고 버전 보존 정책으로 삭제" 기록만 | — |
| `deploy:production:web` | **G1** 재검사 → 준비(`--filter @dokyeong/web...`) → **G2** `pnpm --filter @dokyeong/web check:release`(artifact 대상) → `CLOUDFLARE_API_TOKEN="$CF_API_TOKEN_PRODUCTION" pnpm --filter @dokyeong/web exec wrangler deploy --tag "${CI_COMMIT_SHORT_SHA}" --message "pipeline ${CI_PIPELINE_ID}"` (`WRANGLER_OUTPUT_FILE_PATH`로 버전 ID를 `deploy.env`에 `CF_VERSION_ID=`로 기록) | `reports: dotenv: deploy.env` |
| `verify:production` | `bash scripts/ci/verify-production.sh "${PRODUCTION_URL:-https://dokyeong-web.${CF_WORKERS_SUBDOMAIN}.workers.dev}"` | — |
| `rollback:production` | 준비 → `CLOUDFLARE_API_TOKEN="$CF_API_TOKEN_PRODUCTION" pnpm --filter @dokyeong/web exec wrangler rollback ${ROLLBACK_VERSION_ID:+"$ROLLBACK_VERSION_ID"} --message "rollback pipeline ${CI_PIPELINE_ID}"` + 비대화형 플래그(`wrangler rollback --help`로 확인한 이름) | — |
| `audit:weekly` | cargo-deny `check advisories` + `pnpm audit --audit-level high` (main 기준) | — |

`deploy:production:web`의 `needs`(모두 `artifacts: false`, 단 `build:web:production`만 `artifacts: true`):
`ts`, `rust`, `supply-chain:rust`, `supply-chain:npm`, `semgrep-sast`, `sast:gate`, `e2e:web` → 각각 `optional: true` / `secrets-scan`, `build:web:production` → `optional: false`.
이렇게 해야 preview 산출물이 production 산출물을 덮어쓰지 않는다(G2가 2차 방어).

추가 규칙:
- `deploy:production:web`, `rollback:production`: `resource_group: production`.
- `wrangler versions upload`·`deploy`의 `--tag`·`--message` 플래그는 lockfile wrangler 버전의 `--help`로 확인한다. 없으면 빼고 RUNLOG에 기록(버전 ID는 출력 파일로 계속 기록).
- 토큰 변수는 **해당 명령 줄의 환경 접두로만** 설정한다. `export`, `echo`, `set -x`, `env` 출력 금지.

## C-8 환경

| Job | `environment` |
|---|---|
| `deploy:preview` | `name: review/$CI_MERGE_REQUEST_IID`, `url: https://mr-$CI_MERGE_REQUEST_IID-dokyeong-web-preview.$CF_WORKERS_SUBDOMAIN.workers.dev`, `deployment_tier: development`, `on_stop: stop:preview`, `auto_stop_in: 7 days`, `action: start` |
| `stop:preview` | `name: review/$CI_MERGE_REQUEST_IID`, `action: stop` |
| `deploy:production:web` | `name: production`, `deployment_tier: production`, `action: start`(URL은 `$PRODUCTION_URL`이 있으면 사용) |
| `verify:production` | `name: production`, `action: verify` |
| `rollback:production` | `name: production`, `action: access` — 환경 범위 변수 전달 여부를 첫 실행에서 확인, 안 되면 `action: start`로 바꾸고 RUNLOG 기록 |

스크립트 규칙:
- `check-preview-artifact.ts <dir>`: `_headers`의 `/*` 블록에 `X-Robots-Tag: noindex, nofollow`가 있고 `index.html`에 `data-preview-band`가 있으면 통과, 아니면 종료 코드 1.
- `check-access-protected.sh <url>`: `curl -sS --max-time 20 -o /dev/null -w '%{http_code} %{redirect_url}'`. 통과 = 401·403, 또는 302·303이면서 redirect 호스트가 `.cloudflareaccess.com`으로 끝남. **그 밖(2xx·404·5xx·연결 실패)은 모두 실패**(fail-closed). URL·응답 본문은 출력하되 쿠키·헤더 전체는 출력하지 않는다.
- `verify-production.sh <url>`: `/`와 존재하지 않는 경로(`/__verify-404`)에 대해 `Content-Security-Policy` 헤더 정확히 1개, `Strict-Transport-Security` 있음, `X-Robots-Tag`에 `noindex` 없음.

## C-9 SAST gate

- `include: - template: Jobs/SAST.gitlab-ci.yml` 1개만. `include: remote` 금지.
- `sast-gate.ts`: 보고서 파일이 없거나 JSON이 아니거나 `vulnerabilities` 배열이 없으면 **실패**. `severity`가 `Critical`·`High`인 항목 중 `sast-allowlist.json`에 없는 것이 있으면 실패. 허용 목록 항목 형식: `{ "id": "<vulnerability id 또는 identifiers[].value>", "reason": "...", "expires": "YYYY-MM-DD"(작성일+90일 이내), "approved_by": "architect" }`. 만료 항목은 무시(=차단). 결과 요약(심각도별 건수)만 출력.
- 단위 테스트: 보고서 없음, 빈 배열, High 1건, 허용 목록 적용, 만료 허용 목록.

## C-10 wrangler·Worker 설정

- `apps/web` devDependency `wrangler` 정확 버전(현 `deploy.yml`의 4.173.1 또는 `minimumReleaseAge` 충족 최신 4.x). wrangler 전이 의존성의 설치 스크립트는 `strictDepBuilds`에 걸리면 **설치 스크립트 없이 동작하는 것은 `ignoredBuiltDependencies`**, 꼭 필요한 것만 `onlyBuiltDependencies`에 사유 주석과 함께(SEC-09). 결정 근거를 MR 설명에 기록.
- `apps/web/wrangler.toml` (account_id·route·custom domain·시크릿 값 없음):

| 키 | 최상위(운영 `dokyeong-web`) | `[env.preview]`(`dokyeong-web-preview`) |
|---|---|---|
| `name` | `dokyeong-web` | `dokyeong-web-preview`(명시) |
| `compatibility_date` | `2026-12-01`(gateway와 동일) | 상속(명시해도 됨) |
| `workers_dev` | `true`(D-003 도메인 연결 후 Owner와 재검토) | `true` |
| `preview_urls` | **`false`** | `true` |
| assets | `[assets]` `directory = "./out"`, `not_found_handling = "404-page"`, `html_handling = "auto-trailing-slash"` | `[env.preview.assets]`에 **같은 세 키를 반복**(상속에 기대지 않음) |

- 로컬 검증(토큰 불필요): `pnpm --filter @dokyeong/web exec wrangler deploy --dry-run` 와 `… --env preview --dry-run` 성공 로그를 MR에 첨부.

## C-11 npm 라이선스 검사 (`check-npm-licenses.ts`)

`pnpm licenses list --json` 결과를 검사한다(설치 후 실행). 2026-12-13 Architect 실측 분포: MIT 101, Apache-2.0 20, ISC 8, BSD-2-Clause 6, BSD-3-Clause 2, BlueOak-1.0.0 2, MPL-2.0 2, OFL-1.1 2, CC-BY-4.0 1, LGPL-3.0-or-later 1.

| 구분 | 값 |
|---|---|
| 허용 | MIT, Apache-2.0, ISC, BSD-2-Clause, BSD-3-Clause, 0BSD, BlueOak-1.0.0, CC0-1.0, Unicode-3.0, Zlib |
| 패키지 지정 예외(이름 정확 일치, 사유 주석 필수) | MPL-2.0: `axe-core`, `@axe-core/playwright`(테스트 전용) · OFL-1.1: `@fontsource-variable/jetbrains-mono`, `@fontsource/barlow-condensed`(self-host 폰트) · CC-BY-4.0: `caniuse-lite`(빌드 타임 데이터) · LGPL-3.0-or-later: `@img/sharp-libvips-*`(Next.js 선택 네이티브 의존, 정적 export 산출물에 포함되지 않음 — 법적 판단 확인 필요) |
| 금지 | 위에 없는 모든 라이선스(GPL·AGPL·SSPL·BUSL·Unknown 포함) → 실패, 패키지명·버전·라이선스 출력 |

## C-12 CI 정책 검사 (`check-ci-policy.ts`, `ts` job에서 실행)

`.gitlab-ci.yml`을 `yaml`로 파싱해 다음을 강제한다(위반 시 실패, 단위 테스트 포함):
1. C-2의 job 이름이 모두 존재(`deploy:production:gateway`는 없어도 됨).
2. `deploy:*`·`stop:preview`·`verify:production`·`rollback:production`: `tags`가 정확히 `["saas-linux-small-amd64"]`, `interruptible`이 `true`가 아님, `environment` 있음.
3. 모든 `image`(문자열 또는 `name`)에 `@sha256:` 포함(템플릿 job 제외 — 파일에 `image`를 쓰지 않은 job).
4. `include`에 `remote` 없음, `project` include는 40자 16진 `ref`.
5. 어디에도 `CI_DEBUG_TRACE`·`CI_DEBUG_SERVICES` 문자열 없음. `variables`에 `CLOUDFLARE_API_TOKEN` 키 정의 없음.
6. `CF_API_TOKEN_PRODUCTION` 문자열은 `deploy:production:web`·`rollback:production`(Phase 2: `deploy:production:gateway`)에만, `CF_API_TOKEN_PREVIEW`는 `deploy:preview`에만.
7. `build:preview`·`DK_CONTENT_MODE` 문자열은 `build:web:preview`에만(G1 보조). `build:web:production`·`deploy:production:web`의 G1 검사 줄은 예외로 허용(정확한 줄 패턴으로 판별).
8. `pull_request`·`github` 등 GitHub 전용 키워드가 남아 있지 않음(이관 누락 방지 — 선택).

## C-13 E2E (`playwright.config.ts`)

- 기본 채널 환경 변수는 유지(`PLAYWRIGHT_CHROME_CHANNEL`·`PLAYWRIGHT_CHROME_PATH`). CI는 `PLAYWRIGHT_CHROME_CHANNEL=chromium`(Playwright가 설치한 Chromium). 첫 파이프라인에서 실패하면 `PLAYWRIGHT_CHROME_PATH`로 설치 경로를 지정하고 RUNLOG에 기록.
- `reporter`: CI에서 `[["list"], ["junit", { outputFile: "test-results/junit.xml" }]]`(GitHub reporter 제거). 주석의 "GitHub ubuntu runners" 문구 갱신.
- E2E는 MR·main·수동 실행 파이프라인에서만(C-3), 외부 요청 0건 검사(SEC-40)는 그대로.

## C-14 Renovate 설정 (`renovate.json5`) — 실행 방식(Mend 호스팅 앱 / CI 예약 / PC 실행)은 Owner 결정(외부 서비스·새 토큰 → 정지 조건). 설정만 커밋

- `minimumReleaseAge: "3 days"`(pnpm 4320분과 일치), `internalChecksFilter: "strict"`, `rangeStrategy: "pin"`, `pinDigests: true`(`.gitlab-ci.yml`·Dockerfile 이미지).
- **compute 절약**: 비주요(minor·patch) 갱신은 생태계 무관 **한 MR로 묶음**(`groupName`), 일정 `"before 6am on monday"`(주 1회), `prConcurrentLimit: 2`, `prHourlyLimit: 1`. 주 버전·`lockFileMaintenance`(월 1회)는 별도 MR. 보안 권고(`vulnerabilityAlerts`)는 일정 무시.
- 라벨 `dependencies`. Renovate MR은 에이전트 WIP 수에 넣지 않지만 compute 예산에는 포함(ADR-0013 §8).
- `extends`는 Renovate 내장 프리셋만(`config:recommended` 등), 외부 저장소 프리셋 금지.

## C-15 Dev Container (PC 개발·에이전트 실행 환경)

- 기반 이미지 digest 고정, Node 22.23.5(`.node-version`), corepack pnpm 10.28.0, Rust 1.97.0 + rustfmt·clippy(`rust-toolchain.toml`), gitleaks 8.30.1(체크섬 검증), Chromium 의존 라이브러리.
- 이미지·설정 파일에 시크릿·토큰·이메일 없음. 호스트 홈·SSH 디렉터리·Docker 소켓 마운트 금지. 작업 공간만 마운트.
- 에이전트 GitLab 토큰(ADR-0005 §4, `api` 제외)은 실행 시점에 환경 변수로 주입하고 git credential helper로만 사용 — 방법은 Owner 가이드에 기술(값 미기록).
- `postCreateCommand`: `pnpm install --frozen-lockfile`. Claude Code 설치 방식·버전은 Owner 가이드에서 정한다(확인 필요).

## C-16 검증·AC 근거 (MR 설명에 첨부)

| # | 확인 | 방법 |
|---|---|---|
| V1 | `.gitlab-ci.yml` 정책 검사 통과 | `node scripts/ci/check-ci-policy.ts` + 단위 테스트 |
| V2 | YAML 문법·GitLab 스키마 | 로컬: `yaml` 파싱(V1에 포함). 스키마 검증은 Owner가 import 후 GitLab **CI Lint** 화면 또는 첫 MR 파이프라인으로 확인(로컬 도구 추가 금지) |
| V3 | wrangler dry-run 2건 | C-10 |
| V4 | 문서만 바뀐 MR → `secrets-scan`만 실행 | 첫 파이프라인들에서 확인, RUNLOG |
| V5 | 배포 job 3종은 변수 미설정 상태에서 파이프라인에 생성되지 않음 | 첫 main 파이프라인 |
| V6 | 첫 10개 파이프라인 job별 실행 시간 | RUNLOG 표 → Architect가 ADR-0013 §8 갱신 |
| V7 | `.github/` 삭제, RUN-03 GitHub 전용 문서 참조 갱신(`docs/dev/BRANCH_PROTECTION.md`) | diff |

## C-17 Owner 수행 항목 (가이드에 포함, 에이전트 수행 금지)
1. gitlab.com 가져오기·비공개 설정 → ADR-0013 §7 설정 → CODEOWNERS 사용자명 회신.
2. 에이전트 토큰 발급(`read_api`·`read_repository`·`write_repository`, ≤ 90일).
3. (D-003 후) Cloudflare: 미리보기 Worker `dokyeong-web-preview` 1회 생성 → workers.dev·Preview URLs **Access 켜기**(허용 = Owner 계정) → per-Worker Editor 토큰 2개(운영 `dokyeong-web`, 미리보기 `dokyeong-web-preview`) → GitLab 변수 등록(ADR-0013 §6 표) → `PREVIEW_DEPLOY_ENABLED=true`.
4. HP-103b 머지 + main production 빌드 성공 후 `WEB_DEPLOY_ENABLED=true`.
5. 비상 롤백 절차 숙지(ADR-0013 §9): Cloudflare 대시보드 또는 PC 본인 로그인 `wrangler rollback`.
