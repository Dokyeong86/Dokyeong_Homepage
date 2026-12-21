# DEV-HANDOFF 2026-12-14 — HP-034 CI·의존성 보강 묶음

- 근거: REVIEW-RUN03 m4·n1·n5, ADR-0006 §3 E2, ADR-0011 §6(cargo-audit 보조), HP-015, BACKLOG HP-034(PO 341806f)
- 브랜치: `dev/hp-034-ci-hardening` (기준: PO 브랜치 341806f → PO 요청에 따라 HP-016이 반영된 PO 브랜치 b8ddea3를 병합(재작성 없이 merge). 병합 후 Rust 1.100.1·pnpm 10.34.10으로 `check-local.sh all` 재통과, 1분 54초)
- 실행 위치: 클라우드 Claude Code 세션

## 결론

네 항목을 모두 구현했고 `check-local.sh all`이 통과했다. 각 검사는 결함을 일부러 넣었을 때 실패하는 것까지 확인했다. 금지 의존성 목록 중 ADR 원문 예시 밖으로 넓힌 부분은 **Architect 확인이 필요**하다(아래 "확인 필요").

| # | 항목 | 결과 |
|---|---|---|
| ① | ADR-0006 E2 `apps/web` 금지 의존성 검사 | `scripts/ci/check-web-deps.ts` + 테스트 7건. `ts` job과 check-local에서 실행. 현재 트리 위반 0건 |
| ② | HP-015 cargo-audit 보조 실행 | `audit:weekly`에 cargo-audit 0.23.0을 추가했다(버전 고정, SHA-256 대조 후 설치). 예외 목록은 `deny.toml` 하나. 처리 기준은 `docs/dev/RUST-ADVISORIES.md`. 현재 취약점 0건 |
| ③ | `tokens.json` 누락 시 CI 실패 | `CI=true`이면 build는 exit 1, `to-css` 실파일 테스트는 skip하지 않음. 로컬은 경고 후 exit 0 |
| ④ | `tower` 표기 | `Cargo.toml` `0.5` → `0.5.3`(lockfile 0.5.3과 같음, `cargo metadata --locked` 통과) |
| — | check-ci-policy | 규칙 12(ts가 웹 의존성 검사 실행), 13(audit:weekly: cargo-deny 게이트, 정확한 버전, 64자리 hex SHA-256, 설치 전 `sha256sum -c`, `cargo install cargo-audit` 금지, `cargo-audit.sh` 실행) + 테스트 2건(변이 9종) |

## ① 금지 의존성 검사 상세

- 검사 범위
  - `apps/web/package.json`의 dependencies·devDependencies·optionalDependencies·peerDependencies 선언
  - `pnpm list --filter @dokyeong/web --json --depth Infinity`의 설치 트리(prod와 dev, 간접 의존 포함). 위반은 경로와 함께 보고한다. 예: `@dokyeong/web > x > pg`
- 규칙: 정확한 이름 일치, 또는 `@scope/*` 범위 일치. 접두어만 같은 이름은 걸리지 않는다(`pgpass`, `postgres-array`, `@aws-sdk/client-s3`, `prismjs` 테스트로 고정).
- 출처 표기
  - `adr`: ADR 원문 예시 5개(`pg`, `postgres`, `@prisma/*`, `drizzle-orm`, `@aws-sdk/client-kms`)
  - `extension`: 같은 4개 범주를 구체화한 49개
    - DB 드라이버: mysql2·better-sqlite3·mongodb·ioredis·@neondatabase/serverless·@supabase/supabase-js 등
    - ORM: prisma·drizzle-kit·typeorm·sequelize·knex·kysely·@mikro-orm/*·mongoose 등
    - KMS SDK: aws-sdk(v2 통합 SDK)·@google-cloud/kms·@azure/keyvault-*·node-vault
    - OAuth 토큰: openid-client·oauth4webapi·simple-oauth2·next-auth·@auth/*·google-auth-library·@octokit/oauth-*·arctic·grant 등
- 변이 확인: `apps/web/package.json`에 `"pg": "8.13.1"`을 넣으면 `pg@8.13.1 [db-driver, rule pg (adr)] via manifest`로 exit 1이 났다. 확인 후 원복했다.

## ② cargo-audit 상세

- 설치: `https://github.com/rustsec/rustsec/releases/download/cargo-audit%2Fv0.23.0/cargo-audit-x86_64-unknown-linux-musl-v0.23.0.tgz`
  - SHA-256 `4f01c74e…eb7811`(2026-12-14 계산)
  - crates.io 게시 2026-11-10으로 3일 규칙을 충족한다.
  - **upstream이 체크섬 파일을 내지 않는다**(`.sha256`·`.sha256sum`·`.sha512` 모두 404). 그래서 처음 내려받은 파일을 신뢰하는 고정(TOFU)이다. 한계와 대안(`cargo install --locked`)은 RUST-ADVISORIES.md §2에 적었다.
- 실행 순서: cargo-deny advisories(게이트)의 종료 코드를 보관한다 → cargo-audit을 실행한다 → 보관한 종료 코드로 job을 끝낸다. 게이트가 실패해도 두 보고가 한 로그에 남는다.
- `scripts/ci/cargo-audit.sh`
  - `deny.toml [advisories]` 구간의 `RUSTSEC-YYYY-NNNN`만 `--ignore`로 넘긴다(주석과 다른 구간은 제외).
  - `Cargo.lock`이 없으면 실패한다(cargo-audit이 lockfile을 새로 만드는 것을 막기 위해).
  - 테스트 4건(가짜 `cargo` 사용)
- 실제 실행: `cargo-audit.sh deny.toml`은 advisory 1,643건, crate 120개를 검사해 exit 0(약 4초). `cargo deny check advisories`는 ok.
- 중복 경보 기준(요약): 판정은 cargo-deny 하나. 같은 ID는 한 건으로 처리. cargo-audit에서만 나온 취약점은 `cargo tree -i`로 실제 포함 여부를 보고 `deny.toml` 보완 또는 사유를 붙인 예외로 처리. 예외는 사유와 재검토일(최대 90일)을 적고 Architect 리뷰를 받는다.

## 검증

| 명령 | 결과 |
|---|---|
| `bash scripts/check-local.sh all` | 통과, 2분 41초(secrets·ts·rust·pgdiff·npm·web, scripts/ci 테스트 69건, web e2e 134건, 갤러리 30건) |
| `node scripts/ci/check-ci-policy.ts` | ok |
| `CI=true pnpm --filter @dokyeong/design-tokens build` | 파일이 있으면 정상 생성 |
| 변이: tokens.json 없는 임시 패키지에서 build | `CI=true` exit 1, CI 미설정 exit 0(테스트로 고정) |
| 변이: `pg`를 apps/web 의존성에 추가 | exit 1 |

## CI 시간 (D-022 예산용)

| job | 증가분(로컬 실측 기반 추정) | 빈도 |
|---|---|---|
| `ts` | `pnpm list` 0.5초 + 검사 1초 미만 → 1분 미만 | MR·main(ts 경로 변경 시) |
| `audit:weekly` | tarball 6.5 MB 다운로드 + advisory DB fetch + 검사 약 5초 → 1분 미만 | 주 1회 → 월 +4분 이하 |

GitLab runner에서 실측하지 않았다(확인 필요). 첫 주간 스케줄 실행 후 RUNLOG에 기록이 필요하다.

## 확인 필요

- **Architect**: `extension` 규칙 49개의 범위가 적절한지. 판단할 것:
  - devDependencies와 간접 의존까지 막는 엄격한 방식이 맞는지(현재 위반 0건)
  - `jose` 같은 범용 JWT 라이브러리를 제외한 것이 맞는지
  - `@supabase/supabase-js`처럼 DB와 인증을 겸하는 클라이언트를 DB 드라이버로 분류한 것이 맞는지
- **cargo-audit 체크섬 방식**: TOFU로 고정할지, `cargo install --locked`로 바꿀지 Architect 판단이 필요하다. ADR-0011 §6은 두 방식을 모두 허용한다.
- **GitLab 실행**: `audit:weekly`의 YAML 병합 키(`<<: [*cargo_deny_vars, *cargo_audit_vars]`)는 `yaml` 패키지 파서로 확인했다. GitLab 실제 해석은 첫 스케줄 실행에서 확인해야 한다.

## 보안 영향

공급망·경계 통제를 강화했다(SEC-08, SEC-42). 신규 npm·cargo 의존성은 없다(cargo-audit은 CI 도구 바이너리이고 저장소 의존성이 아니다). 시크릿도 없다.
