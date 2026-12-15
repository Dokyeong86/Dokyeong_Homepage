# DEV-HANDOFF 2026-12-15 — HP-036 GitLab CI → GitHub Actions 재이식 (P0)

- 근거: Owner 결정 D-036, ADR-0014, `docs/architecture/briefs/HP-036-constraints.md`(§1~§12), BASELINE v0.5
- 브랜치: `dev/hp-036-github-actions` (기준: PO 브랜치 609e31b + `dev/hp-029-l0-wasm` 병합 — `wasm-ontology`·`workers` job이 L0 산출물을 쓰기 때문)
- 공개 범위: D-037 미결정 → **(P) 공개 유지 기준**으로 구현. (Q) 비공개 + Pro로 바뀌면 달라지는 부분은 주석과 `BRANCH_PROTECTION.md` §4에 적었다.

## 결론

- `.gitlab-ci.yml`의 job을 모두 GitHub Actions로 옮겼다. 워크플로 5개와 `ci.yml` 안의 PR 미리보기 job으로 구성했다.
- 정책 검사를 Actions판 A1~A19로 다시 썼다(테스트 18건, 규칙마다 위반 사례).
- actionlint 1.7.12를 체크섬 검증 후 실행한다.
- Dependabot을 설정했다.
- `.gitlab-ci.yml`·`.gitlab/`·`renovate.json5`를 삭제했다.
- 로컬 `check-local.sh all`이 통과했다(7개 영역, 2분 44초).
- **실제 Actions 실행은 아직 없다.** 첫 PR에서 V2·V4를 확인해야 한다.

## 워크플로·job 대응표

| GitLab job | Actions(파일 · job) | 비고 |
|---|---|---|
| (규칙 `changes:`) | `ci.yml` · `changes` | `scripts/ci/changed-areas.ts`(C-4 경로 표의 단일 원천 + 테스트 6건). 출력 `ts·rust·web·npm·sast·pgdiff·wasm`. 워크플로 `paths:` 필터는 쓰지 않음(§4) |
| `ts` | `ci.yml` · `ts` | + check-web-deps + check-ci-policy(Actions판) + **actionlint** |
| `rust` | `ci.yml` · `rust` | ontology-core wasm32 빌드 포함, `--exclude ontology-pgdiff` |
| `rust:pgdiff` | `ci.yml` · `rust-pgdiff` | `services.postgres`(같은 digest), `trust`는 job 전용 네트워크 |
| `supply-chain:rust` / `:npm` | `supply-chain-rust` / `supply-chain-npm` | cargo-deny는 `scripts/ci/install-tool.sh`(체크섬) |
| `secrets-scan` | `secrets-scan` | **항상 실행**, `fetch-depth: 0`(A16 예외) |
| `semgrep-sast` + `sast:gate` | `sast` | (P) CodeQL v4.39.6(init·analyze, `build-mode: none`) → SARIF → 기존 `sast-gate.ts`(SARIF 어댑터 추가, 같은 allowlist·High/Critical 차단). `security-events: write`는 이 job만 |
| `build:web:preview` | `web-build-preview` | artifact `web-preview-out`(1일) |
| `e2e:web`(+perf, 갤러리) | `web-e2e` | artifact `e2e-results`(7일, perf-gate.json 포함) |
| `wasm:ontology` / `workers` | `wasm-ontology` / `workers` | 같은 `if`(영역 `wasm`), `needs` 필수, CLI 캐시 `wbg-0.2.130` |
| `deploy:preview` / `stop:preview` | `ci.yml` · `deploy-preview` | 같은 저장소 PR만, Environment `preview`(Required reviewers = Owner → 승인이 곧 수동 실행), alias `pr-<번호>`. `ci-ok`에 포함하지 않음(승인 대기가 머지를 막지 않게). stop은 Actions에 대응 개념이 없어 없앴다 — alias는 Access 뒤에 남고 버전 보존 정책으로 정리된다(GitLab판과 같음) |
| `build:web:production` + `deploy:production:web` + `verify:production` | `deploy-production.yml` · `ci-passed` → `deploy` | `workflow_dispatch`만, `main`만, `ci-passed`가 같은 커밋의 `ci` 성공을 API로 확인(`scripts/ci/check-ci-passed.sh`). 워크플로 안에서 production 재빌드(G1·G2), 배포 → `deploy-env.ts`(`$GITHUB_OUTPUT`) → `verify-production.sh` |
| `rollback:production` | `rollback-production.yml` · `rollback` | 첫 step에서 `version_id` 정규식 검증(A11), 그다음 checkout |
| `audit:weekly` / `:npm` | `weekly-audit.yml` · `rust` / `npm` | cron `37 19 * * 0`(월 04:37 KST). rust job 제한 시간 **15분**(GitLab 10분 → cargo-audit 소스 빌드 약 4분 여유) |
| (신규) | `poc.yml` · `measure` | Environment `poc`. 토큰이 없으면 즉시 실패. T1 전까지 측정 코드 없음(명시적 실패) |
| (신규) | `ci.yml` · `ci-ok` | `needs` = 모든 게이트, `if: always()`, `jq`로 failure·cancelled 판정. **필수 체크는 이것 하나** |
| `resource_group: production` | `concurrency: { group: production, cancel-in-progress: false }` | 배포·롤백 공유 |

공통: 최상위 `permissions: {}`. job별 권한은 `contents: read`(+ `ci-passed`의 `actions: read`, `sast`의 `security-events: write`)뿐이다. 그 밖에 다음을 적용했다.
- 액션 6종을 40자 SHA로 고정(3일 규칙 확인)
- `persist-credentials: false`
- 모든 job에 `timeout-minutes`
- `ubuntu-24.04`만 사용
- 이벤트 값은 `env:`로만 전달(`run:`에 `${{ }}` 0건)
- 로컬 composite 액션 `setup-pnpm`·`setup-rust`로 중복 제거

## 정책 규칙 대응표 (GitLab 1~13 → Actions A1~A19)

| GitLab 규칙 | Actions 규칙 | 테스트(위반 사례) |
|---|---|---|
| 1 job·고정 속성 | A1 워크플로·job 존재, 고정 `timeout-minutes`, `runs-on` | 워크플로·job 누락, 시간 변경·누락 |
| 2 배포 계열 | A2 environment, 운영·롤백 `workflow_dispatch`만 + `production` 동시성 | 4종 |
| 3 이미지 digest | A3 `uses:` 40자 SHA(composite 포함), 서비스·컨테이너 `@sha256:` | 태그 고정, 서비스 태그, composite 내부 |
| 4 include 제한 | A4 허용 소유자, 로컬은 `./.github/` 아래만 | 비허용 액션, 로컬 경로 |
| 5 디버그·토큰 변수 | A5 `ACTIONS_*_DEBUG` 없음, `CLOUDFLARE_API_TOKEN`은 step env만 | 3종 |
| 6 토큰 위치 | A6 시크릿별 허용 워크플로·job, 그 밖의 시크릿 금지, job env 금지 | 4종 |
| 7 콘텐츠 모드 | A7 `build:preview`·`DK_CONTENT_MODE`는 `web-build-preview`만, 운영 배포 G1 줄 필수 | 3종 |
| 8 GitHub Actions 잔재 | A8 GitLab 잔재(`.gitlab-ci.yml`, `$CI_*`, GitLab 최상위 키) | 3종 |
| 9 예약 실행 | A9 `schedule`은 `weekly-audit.yml`만 | 1종 |
| 10 heavy runner | A10 `runs-on` = `ubuntu-24.04` 문자열만(self-hosted·표현식·`ubuntu-latest` 금지) | 2종 |
| 11 롤백 입력 검증 | A11 첫 step이 `version_id` 정규식 검증 | 순서 뒤집기, 내용 변경 |
| 12 web 의존성 게이트 | A12 `ts`가 `check-web-deps.ts` 실행 | 1종 |
| 13 cargo-audit | A13 `cargo install --locked` 한 줄만, 정확 버전, cargo-deny advisories 게이트 | 5종 |
| 14 wasm/workers(L0) | A19 같은 `if`, `needs: wasm-ontology` | 2종 |
| (신규) | A14 최상위 `permissions: {}`, job 권한 허용 목록, `security-events: write`는 `sast`만 | 5종 |
| (신규) | A15 금지 트리거 5종 | 5종 |
| (신규) | A16 checkout `persist-credentials: false`, `fetch-depth`는 1(secrets-scan만 0) | 2종 |
| (신규) | A17 `run:` 안 `${{ }}` 금지(workflow + composite) | 2종 |
| (신규) | A18 `ci-ok`가 모든 게이트를 needs, `always()`, `BRANCH_PROTECTION.md`에 필수 체크로 명시 | 4종 |

GitLab판에만 있던 검사 중 Actions에서 의미가 없어진 것은 두 가지다. 위 표에 대응이 없다.
- `stages` 고정: 단계 개념 대신 `needs` 사용
- fork MR SaaS 강제: self-hosted 금지(A10)로 대체

## 재사용·수정한 스크립트 (CI 제품 비의존)

| 파일 | 변경 |
|---|---|
| `scripts/ci/changed-areas.ts` + 테스트 | 신규(§4) |
| `scripts/ci/install-tool.sh` | 신규. gitleaks 8.30.1·cargo-deny 0.22.3·actionlint 1.7.12의 버전·SHA-256 단일 원천(actionlint는 공식 checksums 파일과 대조, 2026-03-31 게시) |
| `scripts/ci/check-ci-passed.sh` + 테스트 | 신규(가짜 `gh`로 시험, sha 형식 검증 먼저) |
| `scripts/ci/sast-gate.ts` + 테스트 | SARIF(파일·디렉터리) 입력. `security-severity`로 등급 매핑 |
| `scripts/ci/deploy-env.ts` | `$GITHUB_OUTPUT` 기록 추가 |
| `scripts/ci/check-ci-policy.ts` + 테스트 | Actions판으로 다시 작성 |
| `scripts/ci/check-access-protected.sh` | 안내 문서 링크를 `CLOUDFLARE-SETUP.md` C-1(§preview)로 |
| `scripts/check-local.sh` | 경로 표 `.gitlab-ci.yml` → `.github/*`, ts 영역에 actionlint(없으면 체크섬 검증 후 사용자 캐시에 설치) |

## 저장소 파일

- 추가
  - `.github/workflows/{ci,deploy-production,rollback-production,weekly-audit,poc}.yml`
  - `.github/actions/{setup-pnpm,setup-rust}/action.yml`
  - `.github/dependabot.yml`
  - `.github/CODEOWNERS`(`* @Dokyeong86`)
  - `.github/pull_request_template.md`(GitLab MR 템플릿을 옮김)
- 삭제: `.gitlab-ci.yml`, `.gitlab/`(CODEOWNERS·MR 템플릿), `renovate.json5`
- 문서
  - `BRANCH_PROTECTION.md`: GitHub ruleset·Actions·Environments·(Q) 차이·Code security
  - `CLOUDFLARE-SETUP.md`: 토큰 → Environment 시크릿, 변수 목록, C-1 미리보기 Owner 조치
  - `PC-SETUP.md`: github.com, noreply 이메일, PC runner 폐기
  - `README.md`
  - `RUST-ADVISORIES.md`
  - `POC-PHASE2-L.md`
  - `GITLAB-MIGRATION.md`: 머리말 "보관(D-036으로 취소)"
  - L0 인계 문서: CI 이식 메모

## 검증

| 명령 | 결과 |
|---|---|
| `bash scripts/check-local.sh all` | 통과(2분 44초): secrets·ts(actionlint 포함)·rust·pgdiff·npm·web(e2e 134, perf 3, 갤러리 30)·workers |
| `node scripts/ci/check-ci-policy.ts` | ok |
| `scripts/ci` 테스트 | 74건 통과(정책 18, 영역 6, ci-passed 3, sast-gate 11 등) |
| `actionlint`(1.7.12) | 워크플로 5개 오류 0 |

## Owner 확인·작업 필요

1. **CODEOWNERS 로그인**: `@Dokyeong86`은 제약 문서 값이다. Owner 확인이 필요하다(PO 지시대로 그대로 둠).
2. 저장소 설정(코드 밖, `BRANCH_PROTECTION.md`): `main` ruleset(필수 체크 `ci-ok`는 첫 실행 후 추가), Actions 권한(Read-only·허용 액션·SHA 고정 요구), Environments `production`·`preview`·`poc`(reviewers·브랜치 정책), 변수 `CLOUDFLARE_ACCOUNT_ID`·`CF_WORKERS_SUBDOMAIN`·`PRODUCTION_URL`, 시크릿(D-003 이후), Code security(push protection·Dependabot, **CodeQL default setup은 끔**).
3. **D-037 공개 범위**: (Q)로 정하면 actor 검사 step, `preview.yml` 분리, Semgrep CE 대체가 후속 작업이 된다.

## 확인 필요

- `rustup toolchain install`(인자 없음 → `rust-toolchain.toml` 설치)은 rustup 1.28 이상이 필요하다. ubuntu-24.04 이미지의 rustup 버전에서 동작하는지는 첫 실행에서 확인한다.
- CodeQL 고급 설정과 default setup이 동시에 켜져 있을 때의 동작.
- Dependabot의 pnpm 워크스페이스·해시 포함 pip requirements 지원(안 되면 pip 항목 제거).
- Claude GitHub App의 `workflow_dispatch` 호출 가능 여부(ADR-0014 §6).
- V2(문서만 바뀐 PR = `changes`·`secrets-scan`·`ci-ok`만 실행)와 V4(첫 10회 job별 시간)는 실제 실행 후 기록한다.

## CI 예산 (D-022)

(P) 공개 저장소는 표준 runner가 무료다. job별 예상 시간은 다음과 같다.

| job | 예상 시간 |
|---|---|
| `changes`·`ci-ok` | 각 1분 미만 |
| `ts` | 약 3분 |
| `rust` | 약 5~8분(캐시 적중) |
| `rust-pgdiff` | 약 3분 |
| `web-build-preview` + `web-e2e` | 약 8분 |
| `sast`(CodeQL) | 약 3~5분(**확인 필요**) |
| `wasm-ontology` + `workers` | 약 2분 |
| `weekly-audit` | 주 1회 약 6분 |

실측은 V4로 Architect가 §9를 갱신한다.

## 보안 영향

- 강화
  - 저장소 수준 시크릿 없음(Environment 시크릿만)
  - 운영 배포에 사람 승인(reviewers)과 같은 커밋 CI 성공 확인
  - 권한 기본값 0
  - SHA 고정, 자격 증명 미보존
  - 스크립트 주입 경로 차단(A17)
  - 금지 트리거·self-hosted 금지
- 잔여 위험: `preview` 환경은 PR 브랜치에서 실행되므로 브랜치 정책으로 묶을 수 없다. 영향은 Access 뒤 미리보기 Worker로 제한되고, (P)에서는 reviewers가 차단한다(HP-036 §5).
- 새 npm·cargo 의존성은 없다. 새 바이너리 도구는 actionlint(체크섬 검증)이고, 새 액션은 GitHub 공식 6종이다.
