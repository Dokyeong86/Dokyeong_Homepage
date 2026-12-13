# DEV-HANDOFF 2026-12-13 — HP-024 GitLab CI 검수 후속 (REVIEW-HP-020 §3)

- 브리프: `docs/pm/briefs/DEV-LOCAL-01.md` T1
- 브랜치: `dev/hp-024-ci-hardening` (기준: `claude/tender-ramanujan-e9yruj` @ 66edb4f)
- 커밋: `2cee153` fix(ci) 본 변경, 이 문서 커밋
- 실행 위치: **클라우드 Claude Code 세션**(Owner PC 아님) — 아래 "편차" 참조

## 결론

REVIEW-HP-020 §3의 M1, m1~m4를 "필요한 변경" 그대로 구현했다. `node scripts/ci/check-ci-policy.ts` 통과, `scripts/ci` 테스트 55건 통과(신규 M1 6건·m2 1건 + 셸 m1~m4 7건 포함), 변이 시험 10건이 모두 검출됐다. `.gitlab-ci.yml`의 실제 GitLab 동작(규칙 평가·runner 배정)은 gitlab.com 이전 후 첫 MR 파이프라인에서 확인해야 한다(확인 필요).

## 변경 요약

| ID | 파일 | 변경 |
|---|---|---|
| M1 | `.gitlab-ci.yml` | 조건 `&MR_SAME`(`merge_request_event && SOURCE_PROJECT_ID == PROJECT_ID`) 추가. `rust`·`build:web:preview`·`e2e:web`의 MR 규칙을 둘로 분리: ① MR_SAME → `RUNNER_TAG: $HEAVY_RUNNER_TAG`, ② 나머지 MR(fork) → `saas-linux-small-amd64`. GitLab은 첫 일치 규칙을 쓰므로 fork MR은 ②로 떨어진다 |
| M1 | `scripts/ci/check-ci-policy.ts` | 규칙 10: `$HEAVY_RUNNER_TAG`는 `if`가 **정확히** MR_SAME 조건인 규칙의 `RUNNER_TAG`로만 허용(`||` 확장·다른 job·job 변수·tags·default·workflow 사용 금지). 각 heavy 규칙 뒤에 SaaS 태그 MR 규칙(fork용) 필수. 전역 `HEAVY_RUNNER_TAG` 기본값 = SaaS 태그 |
| M1 | `docs/dev/PC-SETUP.md` §F | PC runner 가이드: 프로젝트 runner, 태그 `dokyeong-pc`만, "Run untagged jobs" 끔, Protected 전용 아님(MR 브랜치는 비보호), Docker executor 제한, 켜기/끄기 |
| M1 | `docs/dev/GITLAB-MIGRATION.md` §5.3 | `HEAVY_RUNNER_TAG` 행에 "같은 프로젝트 MR에만" 명시 |
| m1 | `scripts/ci/check-access-protected.sh` | `-D -`로 응답 헤더를 받아 403에 `cf-mitigated` 헤더가 있으면 실패. 값은 `[A-Za-z0-9_()-]`만 남겨 출력 |
| m2 | `scripts/ci/check-version-id.sh`(신규), `.gitlab-ci.yml` | `ROLLBACK_VERSION_ID`는 빈 값 또는 UUID(8-4-4-4-12 hex, 대소문자 허용)만 통과. `rollback:production` 첫 스크립트 줄(설치·토큰 사용 전). 정책 규칙 11이 "첫 줄" 위치를 강제. 거부된 값은 출력하지 않음 |
| m3 | `scripts/ci/verify-production.sh` | 1회 + 재시도 3회(10·20·40초 대기). 라운드마다 결과 출력, 마지막 라운드 실패 시에만 실패. `VERIFY_RETRY_DELAYS`(테스트용, 숫자만 허용)로 대기 시간 대체 |
| m4 | `check-access-protected.sh` `post-upload` 모드, `.gitlab-ci.yml`, `GITLAB-MIGRATION.md` §7.1 | 업로드 후 G4 실패 시 `OWNER ACTION REQUIRED` 안내(Preview URLs 끄기 → Access 정책 확인 → 시크릿 창 확인 → 재실행) 출력. §7.1에 상태별 원인·기록 절차 추가 |

## 검증

| 명령 | 결과 |
|---|---|
| `node scripts/ci/check-ci-policy.ts` | ok |
| `node --test scripts/ci/test/*.test.ts` (`pnpm test` 일부) | 55 pass / 0 fail |
| `bash scripts/check-local.sh all` (gitleaks 8.30.1, cargo-deny 0.22.3, Chrome for Testing 158) | exit 0, 58초 — secrets·ts·rust·npm·web(e2e 134 passed) |
| `pnpm typecheck` / `pnpm lint` / `pnpm format:check` | 모두 exit 0 |

### 신규 테스트

- `check-ci-policy.test.ts`: 규칙 평가기(`==`·`!=`·`&&`)로 실제 `.gitlab-ci.yml`을 평가해 **fork MR → SaaS 태그, 같은 프로젝트 MR → `$HEAVY_RUNNER_TAG`, main·web → SaaS**임을 3개 job 모두 확인. fork 규칙에 heavy 태그, `||`로 넓힌 조건, fork 규칙 삭제, 다른 job·tags·default에서 사용, 전역 기본값 변경 → 각각 위반. m2: 검증 줄 삭제·이동 → 위반.
- `shell-scripts.test.ts`: m1(cf-mitigated 403 실패, 일반 403·401·Access 302 통과, 값 정제), m2(UUID·빈 값 통과, 플래그·공백·개행·비hex 거부), m3(2라운드 실패 후 3라운드 통과, 4라운드 모두 실패 시 요청 8회·실패, 기본 대기 10 20 40), m4(post-upload 실패 시 안내 출력, 성공·사전 검사 시 미출력).

### 변이 시험 (규칙을 일부러 깨서 실패하는지)

| 변이 | 정책 검사 | 단위 테스트 실패 수 |
|---|---|---|
| M1a `rust` fork 규칙에 `$HEAVY_RUNNER_TAG` | 실패 | 3 |
| M1b `&MR_SAME`을 모든 MR 조건으로 넓힘 | 실패 | 5 |
| M1c 정책 코드가 모든 MR 규칙에 heavy 허용 | 통과(실제 YAML은 준수) | 2 |
| M1d 정책 코드에서 fork 규칙 요구 제거 | 통과 | 1 |
| M1e 전역 `HEAVY_RUNNER_TAG` = `dokyeong-pc` | 실패 | 2 |
| m1 `cf-mitigated` 검사 제거 | 통과 | 2 |
| m2a 버전 ID 검사가 모든 값 허용 | 통과 | 1 |
| m2b 검증 줄을 설치 뒤로 이동 | 실패 | 3 |
| m3 재시도 끔(1라운드) | 통과 | 2 |
| m4 Owner 안내 미출력 | 통과 | 1 |
| 복원 후 기준선 | 통과 | 0 |

10건 모두 정책 검사 또는 단위 테스트에서 검출됐다. 스크립트·정책 코드 변이에서 "정책 검사 통과"는 실제 `.gitlab-ci.yml`이 여전히 규칙을 지키기 때문이며 정상이다.

## 편차

1. **실행 위치**: D-023은 Dev = Owner PC지만 이 세션은 클라우드 컨테이너에서 실행됐다. Owner PC 폴더(DESKTOP-1MAF3D8)는 클라우드 세션에 연결할 수 없는 상태였다. Owner가 세션 중 "Architect role session과 동일한 레벨에서 진행"을 지시함 → D-023 개정(Dev도 클라우드 세션 허용) 등록 여부는 PO 판단.
2. **m2 정규식**: 리뷰 예시(`^[0-9a-f-]{36}$`)보다 좁은 8-4-4-4-12 형식을 썼다(`------------------------------------` 같은 값 거부). 대문자 hex도 허용.
3. **m3 횟수 해석**: "최대 3회(10·20·40초) 재시도" = 첫 시도 + 재시도 3회(대기 3번)로 해석. 최악 시간 = 4라운드 × 2요청 × curl 최대 20초 + 대기 70초 ≈ 230초 + apt ≈ 30초 → `verify:production` timeout 5분 안이지만 여유가 크지 않다.
4. **m4 범위**: 정책 검사에 "`deploy:preview` G4-post가 `post-upload` 모드인지" 규칙은 넣지 않았다(브리프 범위 밖, 후속 제안).

## 확인 필요

- GitLab에서 `$CI_MERGE_REQUEST_SOURCE_PROJECT_ID == $CI_PROJECT_ID` 비교와 rules 변수 `RUNNER_TAG`의 태그 확장이 기대대로 동작하는지(첫 MR 파이프라인, GITLAB-MIGRATION §12-2).
- CI 이미지(bookworm curl)에서 `-D - -w '\n…'` 출력 순서가 테스트 가정(헤더 후 write-out)과 같은지 — curl 문서상 그렇다고 알고 있으나 실측 없음.
- Cloudflare Access 응답 고유 신호로 G4 조건을 더 좁힐 수 있는지(리뷰 m1 "가능하면" 부분) — 첫 미리보기에서 확인.
- Workers 버전 ID가 항상 UUID 형식인지 — 첫 `wrangler versions list`로 확인.
- ADR-0013 §8.3 표의 "대상" 행은 아직 "MR 파이프라인"으로만 적혀 있다. "같은 프로젝트 MR"로 고치는 것은 Architect 소유 문서라 손대지 않았다.

## Owner 조치

- 없음(코드·문서 변경만). PC runner 등록은 선택이며 `PC-SETUP.md` §F를 따른다.

## 후속 제안

- 정책 규칙: `deploy:preview` 마지막 줄이 `check-access-protected.sh … post-upload`인지 강제.
- Architect: ADR-0013 §8.3 "대상"·"등록" 행에 same-project 조건과 Protected 끔 반영.
