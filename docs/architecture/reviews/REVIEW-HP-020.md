# REVIEW-HP-020 — GitLab CI/CD 아키텍처·보안 게이트

- 리뷰어: Architect agent, 2026-12-13 (CLAUDE.md §3 step 4)
- 대상: `6c700b5` feat(ci): GitLab CI/CD per ADR-0013 (44 files) — `.gitlab-ci.yml`(615줄), `scripts/ci/*`, `apps/web/wrangler.toml`, Renovate·MR 템플릿·CODEOWNERS, `.github/` 삭제
- 기준: [HP-020 제약](../briefs/HP-020-constraints.md) C-1~C-17, ADR-[0013](../../adr/0013-cicd-gitlab-cloudflare.md), ADR-[0007](../../adr/0007-runtime-platform.md) §3.4 G1~G5, [BASELINE](../../security/BASELINE.md) SEC-01·04·08·09·12·43

## 1. 판정: **승인 (머지 가능)** — blocker 0, major 1(조건부), minor 4, nit 2

제약 문서의 job 이름·규칙·이미지 고정·토큰 범위·배포 가드가 그대로 구현되었고, 정책 검사(`check-ci-policy.ts`)가 실제로 위반을 잡는 것을 변이 시험으로 확인했다(§2). major M1은 **PC runner 등록(`HEAVY_RUNNER_TAG` 변경) 전 필수**이며 현재 기본값(SaaS runner)에서는 발생하지 않으므로 머지를 막지 않는다.

## 2. 검증 근거 (2026-12-13, 이 세션에서 재실행)

| 확인 | 방법 | 결과 |
|---|---|---|
| 설치 | `pnpm install --frozen-lockfile`(Node 22.23.5, pnpm 10.28.0) | 성공 |
| 정책 검사 | `node scripts/ci/check-ci-policy.ts` | ok |
| 스크립트 단위 테스트 | `node --test scripts/ci/test/*.test.ts` | 41/41 통과 |
| **정책 검사 변이 시험** | `.gitlab-ci.yml` 사본에 위반 9종 주입 후 검사 | 9/9 검출(exit 1): 이미지 digest 제거, `ts`에 운영 토큰 참조, 배포 job 태그 변수화, `include: remote`, `CI_DEBUG_TRACE`, `DK_CONTENT_MODE` 타 job 사용, 운영 배포 `interruptible: true`, `secrets-scan` optional, 운영 배포가 preview artifact 사용 |
| wrangler 플래그 | lockfile 버전 4.172.1 `--help` | `rollback`: `-m/--message`, `-y/--yes` 존재. `versions upload`: `--tag`, `--message`, `--preview-alias` 존재 → C-7 플래그 확인 완료 |
| `check-local.sh` | `bash -n` | 문법 오류 없음 |
| 미실행 | 실제 GitLab 파이프라인(CI Lint, `$RUNNER_TAG` 확장, semgrep 보고서, 문서 MR job 선택) | Owner 가져오기 후 첫 MR — C-16 V2·V4·V5·V6 |

## 3. 지적 사항

심각도: blocker = 머지 불가 · major = 명시 시점 전 필수 · minor = 후속 백로그 · nit = 선택

| ID | 심각도 | 위치 | 지적 | 필요한 변경 | 근거 |
|---|---|---|---|---|---|
| M1 | **major**(PC runner 등록 전) | `rust`·`build:web:preview`·`e2e:web`의 MR 규칙 | MR 규칙이 `*MR`(fork MR 포함)인데 `RUNNER_TAG: $HEAVY_RUNNER_TAG`를 쓴다. Owner가 PC runner 태그로 바꾸면 **fork MR의 코드가 Owner PC에서 실행**된다 | heavy 태그를 주는 규칙을 MR-same(`$CI_MERGE_REQUEST_SOURCE_PROJECT_ID == $CI_PROJECT_ID`)으로 한정하고, fork MR은 별도 규칙으로 `saas-linux-small-amd64` 사용. 정책 검사에 "`$HEAVY_RUNNER_TAG`는 MR-same 규칙에만" 추가 + 단위 테스트. PC runner 설정 가이드에 "보호된 브랜치 전용 아님 → 프로젝트 runner, 태그 지정 job만" 명시 | SEC-12, ADR-0013 §8 |
| m1 | minor | `check-access-protected.sh` | 401·403이면 통과로 보지만, Cloudflare 봇 챌린지·WAF 차단도 403(`cf-mitigated: challenge`)을 낸다 → Access가 꺼진 상태에서 통과할 수 있는 좁은 경로 | 403일 때 응답에 `cf-mitigated` 헤더가 있으면 실패. 가능하면 Access 응답 식별 신호(리다이렉트 또는 Access 전용 헤더)를 PoC에서 확인해 조건을 좁힌다 | G4 fail-closed |
| m2 | minor | `rollback:production` | `ROLLBACK_VERSION_ID`(수동 실행 입력)를 검증 없이 wrangler 인자로 전달 — 인용은 되어 셸 주입은 없으나 `--env=...` 같은 플래그 주입 가능 | `[[ -z "$ROLLBACK_VERSION_ID" \|\| "$ROLLBACK_VERSION_ID" =~ ^[0-9a-f-]{36}$ ]]` 검사 후 실행 | SEC-06(입력 검증) |
| m3 | minor | `verify:production` | 배포 직후 1회 요청. Cloudflare는 전 위치 반영에 시간이 걸린다(Rollbacks 문서) → 일시 실패로 오경보 가능 | 최대 3회, 10·20·40초 간격 재시도 후 실패. 재시도마다 결과 출력 | ADR-0013 §9 |
| m4 | minor | `deploy:preview` G4-post | 업로드 후 alias URL 검사가 실패하면 버전은 이미 업로드된 상태(공개 노출 가능) | 실패 시 job 로그에 Owner 조치(미리보기 Worker의 Preview URLs 끄기 → Access 정책 확인) 안내를 출력하고, `docs/dev/GITLAB-MIGRATION.md`에 절차 추가 | G4, SEC-12 |
| n1 | nit | `semgrep-sast` | 템플릿 이미지는 digest 고정 밖(정책 검사 예외) | 수용. ADR-0013 §4에 "GitLab 템플릿 이미지 = 예외(GitLab 레지스트리)"로 이미 정리된 것으로 간주, 별도 조치 없음 | C-12-3 |
| n2 | nit | `rust` | `crates/ontology-core` 추가 시 wasm32 빌드 필요(AP-003 AC-O-01) | ontology-core MR에서 `rustup target add wasm32-unknown-unknown` + `cargo build -p ontology-core --target wasm32-unknown-unknown --locked` 추가 | [AP-003](../proposals/AP-003-ontology-core.md) §1 |

## 4. 제약 대비 편차 — 판정

| # | 편차(RUNLOG 기록) | 판정 | 사유 |
|---|---|---|---|
| D1 | cargo-deny 인자 순서 `--locked --all-features check` | **수용** | 0.22.3의 전역 옵션 위치가 맞다. 제약 문서 C-7 문구를 갱신한다 |
| D2 | 주간 점검 job 2개(`audit:weekly`, `audit:weekly:npm`) | **수용** | Rust 이미지에 Node 설치 금지(C-2)와 충돌 회피. 정책 검사 job 목록에 `audit:weekly:npm` 반영됨 |
| D3 | wrangler 4.172.1(4.173.1은 3일 정책 미충족) | **수용** | `minimumReleaseAge` 준수가 우선. 필요한 플래그 존재 확인(§2) |
| D4 | slim 이미지에서 curl·git을 apt 설치(버전 미고정) | **수용(조건)** | Debian 서명 저장소 + 이미지 digest 고정으로 출처는 보장. 다운로드 도구 자체는 산출물에 들어가지 않음. Renovate의 이미지 digest 갱신 주기로 버전이 따라감 |
| D5 | 운영 배포·롤백에 `--env=""`·`--yes` 추가 | **수용** | 최상위 환경을 명시해 `[env.preview]` 오선택을 막고, CI 비대화형 실행에 필요. 플래그 존재 확인(§2) |
| D6 | PO 수정: `web_paths`에 `docs/design/assets/quest/web/**/*` 추가 | **수용** | 웹 산출물 입력이므로 웹 job 실행이 맞다. 제약 문서 C-4 갱신 |

## 5. 확인된 설계 요점 (좋은 점)
- 운영 토큰은 명령 접두로만, 변수 정의·출력 없음. 미리보기·운영 토큰 job 분리가 정책 검사로 강제됨.
- `deploy:production:web`는 `build:web:production` artifact만 받고(G2 재검사 포함), 보호 브랜치 캐시 분리 전제를 주석으로 명시.
- 접근 검사·운영 검증 스크립트가 fail-closed이고 헤더 값·쿠키를 출력하지 않음.
- 2026-12-13 GitLab 문서 원본 확인으로 프로젝트 수준 변수 환경 범위가 Free임이 확정(ADR-0013 §2) → §6 이중 설계에 환경 범위를 실제로 적용할 수 있다. Owner 변수 등록 시 `CF_API_TOKEN_PRODUCTION`은 환경 `production`, `CF_API_TOKEN_PREVIEW`는 `review/*`로 지정 권고.

## 6. 후속 (PM 백로그 반영 요청)
| 항목 | 담당 | 시점 |
|---|---|---|
| M1 | dev | PC runner 등록 전(D-022 완화안 실행 전) |
| m1~m4 | dev | HP-005(웹 배포 활성화) 전 |
| C-16 V2·V4~V6 실측 기록 → ADR-0013 §8 갱신 | dev 기록, architect 갱신 | 첫 10개 파이프라인 후 |
