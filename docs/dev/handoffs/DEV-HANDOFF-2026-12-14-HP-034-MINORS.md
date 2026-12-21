# DEV-HANDOFF 2026-12-14 — HP-034 minor m1·m2 (REVIEW-HP-034)

- 근거: REVIEW-HP-034(Architect 승인, PO 80705cc) minor 2건
- 브랜치: `dev/hp-034-minors` (기준: PO 브랜치 ee79813)
- 실행 위치: 클라우드 Claude Code 세션

## 결론

m1(금지 규칙 확장)과 m2(cargo-audit 설치 방식)를 처리했다. m2는 GitHub 릴리스 API에 이 세션에서 접근할 수 없어(403), 리뷰 기준대로 **`cargo install --locked`로 전환**했다. CI 이미지에서 2 CPU로 실측한 빌드 시간은 3분 41초다.

## m1 — check-web-deps

| 변경 | 내용 |
|---|---|
| supabase | `@supabase/supabase-js`·`@supabase/postgrest-js` → `@supabase/*` 스코프 전체(auth-js 포함, db-driver 분류) |
| oauth-token 추가 | `better-auth`, `@better-auth/*`, `@cloudflare/workers-oauth-provider` |
| 테스트 | 신규 1건: 스코프 전체 일치, 세 규칙의 분류, 이웃 이름 미일치(`@cloudflare/workers-types`, `better-sqlite`, `supabase-like`) |
| 문서 주석 | ADR-0006 E2 개정("금지 목록 원천 = FORBIDDEN")을 반영 |

규칙 수는 54개에서 56개가 됐다: supabase 2개를 1개로 합치고 3개를 추가했다. 현재 `apps/web`의 위반은 0건이다.

## m2 — cargo-audit

| 확인 | 결과 |
|---|---|
| 릴리스 API 자산 digest | 대조할 수 없음. `api.github.com/repos/rustsec/rustsec/releases/tags/cargo-audit%2Fv0.23.0` → 403(세션 GitHub 범위 밖). `add_repo`(read)는 git 읽기만 주고 API는 다른 저장소에 push 권한 연결이 필요해 요청하지 않았다 |
| 조치 | `.gitlab-ci.yml`: 릴리스 tarball 다운로드·`CARGO_AUDIT_SHA256`을 지우고 `cargo install --locked "cargo-audit@${CARGO_AUDIT_VERSION}"`로 바꿨다 |
| 정책 | `check-ci-policy` 규칙 13 갱신: 위 한 줄이 반드시 있어야 하고, 그 밖의 `cargo install cargo-audit`나 릴리스 tarball이 있으면 실패, 실행은 설치 다음. 테스트 변이 7종 |
| CI 시간 | `rust:1.100.1-slim-bookworm`(CI digest)에서 `docker run --cpus 2`로 3분 41초(크레이트 290개, cmake 불필요). 주 1회 → 월 약 +15분. `audit:weekly` 10분 제한 안 |
| 문서 | `docs/dev/RUST-ADVISORIES.md` §2.1 신설(확인 결과·결정·시간) |

## 검증

| 명령 | 결과 |
|---|---|
| `bash scripts/check-local.sh ts secrets` | 통과 |
| `node scripts/ci/check-ci-policy.ts` | ok |
| `check-ci-policy.test.ts` / `check-web-deps.test.ts` | 27 / 8 통과 |
| CI 이미지에서 `cargo install --locked cargo-audit@0.23.0` | 성공, `cargo-audit 0.23.0` |

## 확인 필요

- GitLab SaaS runner에서 `audit:weekly` 전체 소요 시간을 첫 주간 실행 때 기록해야 한다.

## 보안 영향

공급망 검증을 TOFU 바이너리에서 crates.io 체크섬과 crate Cargo.lock 검증으로 바꿨다. 웹 금지 의존성 범위가 넓어졌다. 시크릿은 없다.
