# RUN-03 Architect 기술 제약 (B2 · B3 · B5)

> Architect agent, 2026-12-12 (HP-011 / 브리프 `docs/pm/briefs/RUN-03.md` B1 산출물 6).
> 근거: ADR-[0002](../../adr/0002-application-stack.md), [0006](../../adr/0006-server-boundary-no-rsc.md), [0007](../../adr/0007-runtime-platform.md), [0010](../../adr/0010-landing-3d-and-media.md), [0011](../../adr/0011-monorepo-and-toolchain.md), [BASELINE v0.2](../../security/BASELINE.md).
> **2026-12-13 갱신**: 형상관리·CI/CD가 gitlab.com으로 이전(D-021). B3(C3-1~C3-14)의 GitHub Actions 전용 항목은 [HP-020 기술 제약](HP-020-constraints.md)으로 대체된다(보안 원칙은 유지).
> 이 문서의 각 항목은 Dev가 그대로 따를 수 있는 수준으로 쓴다. 따를 수 없으면 구현하지 말고 사유를 RUNLOG에 남긴 뒤 Architect 확인을 받는다.

## B2 — HP-002 + HP-003 Legacy 정리 · 모노레포 스캐폴드

| # | 제약 | 근거 | 검증 |
|---|---|---|---|
| C2-1 | 디렉터리·이름은 ADR-0011 §2·§3을 따른다. npm `@dokyeong/<dir>`(private), crate는 디렉터리명 = 패키지명, 서비스 패키지명 `svc-<name>`(예: `services/identity` → `svc-identity`), 모든 crate `publish = false` | ADR-0011 | 파일 검토 |
| C2-2 | 버전 고정: 루트 `package.json` `"packageManager": "pnpm@10.28.0"`, `"engines": { "node": ">=22.19.0 <23", "pnpm": ">=10.28.0 <11" }` (wrangler 4.x가 Node ≥ 22.19.0 요구 — 현재 `>=22.18.0`은 상향 필요), `.node-version`에 정확한 버전(예: 22.23.5), `.npmrc engine-strict=true` | ADR-0011 §3 | `pnpm install` 성공 |
| C2-3 | `rust-toolchain.toml`: `channel = "1.97.0"`, `components = ["rustfmt", "clippy"]`, `profile = "minimal"`. 루트 `Cargo.toml`: `[workspace] members = ["crates/*", "services/*"]`, `resolver = "3"`, `[workspace.package] edition = "2024"`, `rust-version = "1.97"`, `publish = false` | ADR-0011 §3 | `cargo metadata` |
| C2-4 | `[workspace.lints.rust] unsafe_code = "forbid"`, `[workspace.lints.clippy] all = { level = "deny", priority = -1 }`, 각 crate `[lints] workspace = true`. `[profile.release] overflow-checks = true`. 공통 의존성 버전은 `[workspace.dependencies]`에서만 | ADR-0011 §3 | clippy 통과 |
| C2-5 | 의존성은 ADR-0011 §4 초기 허용 목록 안에서만. 목록 밖 추가 시 커밋 본문 또는 README 의존성 표에 사유·대안·유지보수 상태. TypeScript는 6.0.x(7.x 금지 — lint peer 범위 밖) | ADR-0011 §4, SEC-02 | 리뷰 |
| C2-6 | 도메인 crate(`crates/domain-*`, `crates/ports`)의 정상(normal) 의존성 트리에 ADR-0011 §5 금지 목록 0건. 허용: `serde`, `thiserror`, `uuid`, `tracing`(파사드)만. 검사 스크립트(예: `scripts/check-domain-deps.sh`)를 만들고 B3 CI에서 재사용 | ADR-0011 §5, SEC-08·20 | `cargo tree -p <crate> -e normal --prefix none` |
| C2-7 | `crates/domain-core`에 `UserId`(UUID newtype)와 `UserScope`(생성자 비공개 또는 `pub(crate)` + 인증 어댑터 전용 생성 경로 — Phase 2에서 확정, 지금은 타입과 문서 주석만)를 둔다 | ADR-0003 §3.3, SEC-20 | 단위 테스트 |
| C2-8 | `services/identity`는 Phase 0에 `GET /healthz`만(axum + tokio). 도메인 로직 없음. 바인딩 주소·포트는 환경 변수, 기본값 `127.0.0.1`(컨테이너 이미지 단계에서 `0.0.0.0` 지정). 종료 시그널 처리(graceful shutdown) | ADR-0007 | 단위 테스트 |
| C2-9 | `apps/web`: Next.js 16.x, `output: 'export'`, `images.unoptimized: true`(또는 자체 `<picture>`), `"use server"` 0건, DB 드라이버·KMS SDK·토큰 라이브러리 의존성 0건, 외부 출처 요청 0건(폰트·이미지 self-host) | ADR-0006 §3, ADR-0007 §3.1, SEC-40·42 | Playwright 스모크(AC3), `grep` |
| C2-10 | `apps/gateway`: 도메인 로직·DB 자격 증명 없음. `wrangler.toml`에 `account_id`·route·시크릿 값 없음. 보안 헤더는 현재 `security-headers.ts` 방식 유지(JSON 응답 전용 잠금 CSP) | ADR-0007, SEC-01·05 | 단위 테스트, `grep` |
| C2-11 | 테스트 러너는 `node:test`(의존성 0) 우선. Workers 런타임 통합 테스트가 필요해져 `@cloudflare/vitest-pool-workers`를 쓰면 Vitest는 4.1.x 라인(0.23.0 peer `vitest ^4.1`) | ADR-0011 §4.1 | — |
| C2-12 | pnpm 공급망 설정(`onlyBuiltDependencies: []`, `strictDepBuilds`, `minimumReleaseAge`, `trustPolicy`, `blockExoticSubdeps`)은 유지하되, pnpm 10.28.0이 각 키를 인식하는지 설치 출력으로 확인하고 결과를 RUNLOG에 기록(미인식 시 해당 키 제거 + 사유) | ADR-0011 §6, SEC-09 | 설치 로그 |
| C2-13 | `.gitignore`에 `node_modules/`, `target/`, `.next/`, `out/`, `.wrangler/`, `.env*`(단 `.env.example` 허용), `*.pem`, `*.key` | SEC-01 | 파일 검토 |
| C2-14 | `pnpm-workspace.yaml` `packages`에 B5 렌더 도구용 `tools/*` 추가(lockfile로 three.js 고정). 단 `apps/web`은 `tools/*`에 의존하지 않는다 | ADR-0010 §4 | 리뷰 |
| C2-15 | `proto/`, `packages/contracts`, `crates/contracts`, `apps/desktop`, `crates/ontology-core`는 **만들지 않는다**(Phase 2·4) | ADR-0008·0009 | `ls` |

## B3 — HP-004 + HP-007 CI 보안 게이트 · PR 거버넌스

| # | 제약 | 근거 | 검증 |
|---|---|---|---|
| C3-1 | 워크플로 최상위 `permissions: contents: read`. 추가 권한은 job 단위로만(CodeQL `security-events: write`). `pull_request_target` 0건. `secrets.` 참조는 **CI·CodeQL 워크플로 0건**, 배포 워크플로만 예외 — 단 `pull_request` 트리거 없음, `environment: production`의 **Environment 시크릿**만 사용, 시크릿은 배포 단계 `env`에만 주입(2026-12-13 개정, REVIEW-RUN03 D5) | BASELINE §3, SEC-04 | `grep` |
| C3-2 | 모든 서드파티 Action은 40자 커밋 SHA 고정 + 버전 주석. `actions/checkout`은 `persist-credentials: false`. job마다 `timeout-minutes` 설정. `concurrency`로 같은 ref 중복 실행 취소 | BASELINE §3 | `grep` |
| C3-3 | job 이름은 브랜치 보호 필수 체크로 쓰이므로 **고정**: `ts`, `rust`, `supply-chain`, `secrets-scan`, `dependency-review`(PR만), `codeql` — 매트릭스 체크 이름 `codeql (javascript-typescript)`·`codeql (rust)` (변경 시 브랜치 보호 문서 동시 수정; 2026-12-13 개정, REVIEW-RUN03 D7) | HP-007 AC3 | 문서 대조 |
| C3-4 | `ts`: `pnpm install --frozen-lockfile` → typecheck → lint → test → `pnpm --filter @dokyeong/web build` → Playwright 스모크 → `"use server"` 0건 검사(SEC-42) | SEC-02·42 | CI 로그 |
| C3-5 | `rust`: `cargo fmt --all --check` → `cargo clippy --workspace --all-targets --locked -- -D warnings` → `cargo test --workspace --locked` → 도메인 금지 의존성 스크립트(C2-6) | SEC-08 | CI 로그 |
| C3-6 | `supply-chain`: `cargo deny check`(advisories·bans·licenses·sources). cargo-deny는 `cargo install --locked cargo-deny@0.22.3` 또는 SHA 고정 Action. `deny.toml`은 ADR-0011 §6 허용 라이선스·crates.io 단일 출처·git 의존성 금지·yanked deny. cargo-audit 0.23.0은 같은 job에서 보조 실행 또는 주 1회 스케줄 | SEC-08 | 로컬 `cargo deny check` |
| C3-7 | `secrets-scan`: gitleaks 바이너리를 릴리스 체크섬 검증 후 실행(Action 라이선스 요건 확인 필요 — 회피 시 바이너리 방식). 전체 이력 스캔(`fetch-depth: 0`) | SEC-01 | 로컬 스캔 |
| C3-8 | `dependency-review`: PR에서 High 이상 취약점·금지 라이선스(GPL·AGPL·SSPL·BUSL) 차단 | SEC-02 | — |
| C3-9 | `codeql`: JavaScript/TypeScript 필수. Rust는 GitHub CodeQL 지원 등급 확인 후 지원되면 포함, 아니면 사유 기록 | SEC-03 | — |
| C3-10 | Dependabot: `npm`(pnpm lockfile)·`cargo`·`github-actions`, 주 1회, 생태계별 그룹. 쿨다운 옵션 지원 시 3일 이상(pnpm `minimumReleaseAge`와 정합) | SEC-02 | 파일 검토 |
| C3-11 | 캐시는 공식 setup Action의 캐시 기능만 사용, 캐시 키에 lockfile 해시 포함. 배포 워크플로 초안(HP-005)은 시크릿·변수가 없으면 어떤 단계도 실행되지 않는 조건(`if:`)으로만 | SEC-01 | 리뷰 |
| C3-12 | 브랜치 보호 문서는 `docs/security/` 하위(Dev 작성 허용 — 브리프 B3 산출물). RUN-03에서는 동시 편집 규칙에 따라 `docs/dev/BRANCH_PROTECTION.md`로 작성 — 수용(REVIEW-RUN03 D6), 이동은 선택. 필수 체크 이름은 C3-3과 일치 | HP-007 | 대조 |
| C3-13 | (2026-12-13 신설) 배포 워크플로 **활성화(`CLOUDFLARE_DEPLOY_ENABLED=true`) 전 필수**: wrangler를 lockfile에 편입해 `--frozen-lockfile` 설치본으로 실행(`npx` 런타임 해석 금지 — 전이 의존성이 `minimumReleaseAge`·`strictDepBuilds` 밖), 필요한 빌드 스크립트만 `onlyBuiltDependencies`에 사유와 허용, Cloudflare 토큰은 `production` Environment 시크릿(Required reviewers = Owner, 배포 브랜치 `main`만), 배포는 CI 성공 후에만(`workflow_run` 또는 `needs`) | SEC-01·09, REVIEW-RUN03 M3·m9 | 리뷰 |
| C3-14 | (2026-12-13 신설) **웹 배포 활성화 전 필수**: (1) `_headers` 기본 거부 — `/*`에 404 정책 CSP, 경로 규칙은 `! Content-Security-Policy` 후 재설정, 모든 경로 CSP 값 1개(ADR-0007 §3.2 R2·R3), 실환경 동작 3건 확인(ADR-0007 §5), (2) 빌드 모드 가드 G1~G4(ADR-0007 §3.4) — 배포 job이 `DK_CONTENT_MODE` 미설정/`production` 확인 + 모드와 무관한 산출물 검사(`data-preview-band`·`{{TBD`·noindex·`Disallow: /` 0건), (3) CI build의 `DK_CONTENT_MODE: preview` 제거(HP-103b) 후 production 빌드 통과, (4) 웹·gateway 빌드·배포 단계 분리, (5) 존의 HTML 변형 기능(Email Obfuscation·Rocket Loader·자동 분석 주입) 끔(ADR-0007 §3.2 R7) | SEC-05·12, REVIEW-HP-103a M1·M2·m1·n2 | 리뷰 + 배포 PoC 기록 |

## B5 — HP-107 Quest 에셋 (렌더 도구 경로)

| # | 제약 | 근거 |
|---|---|---|
| C5-1 | 렌더 소스 경로: `tools/render/quest/`(패키지 `@dokyeong/render-quest`). three.js(0.187.0 라인)는 이 패키지 devDependencies에만 | ADR-0010 §4 |
| C5-2 | headless Chromium은 `@playwright/test`의 브라우저 재사용. puppeteer 등 별도 브라우저 자동화 패키지 추가 금지 | ADR-0010 §4, SEC-09 |
| C5-3 | 렌더 입력에 외부 이미지·텍스처·네트워크 요청 0건(렌더 시 네트워크 차단 권장). 시드 고정 | SEC-40·41 |
| C5-4 | AVIF/WebP 인코더가 네이티브 설치 스크립트를 요구하면 pnpm 스크립트 차단 정책과 충돌 → 시스템 CLI(가용 시) 또는 WebP만 우선 생성 후 AVIF는 후속 항목으로 기록 | SEC-09, HP-107 AC3 |
| C5-5 | 웹 파생본은 `apps/web/public/` 하위로 복사 시 EXIF·GPS 제거. 출처는 `docs/design/assets/PROVENANCE.md` | SEC-40·41 |

## DUET 등록용 문안 (PM이 등록, 한 줄 답변 가능)

**D-후보 A — Phase 1 웹 실행 방식** · 가역·저비용 — 답이 없으면 권고안 진행
> 권고: **Next.js 정적 export를 Cloudflare 정적 자산으로 서빙**(서버 런타임 없음 → RSC 서버 공격 표면 0, 운영 최소). CSP는 빌드 타임 해시 방식. OpenNext(서버 실행)는 Phase 2 로그인 화면 설계 때 재검토. 근거: ADR-0007 §3. — 답변 예: "권고대로" / "Phase 1부터 OpenNext"

**D-후보 B — Phase 2 BFF 실행 방식** · Phase 2 착수 전
> 권고: **Next.js는 정적 export 유지 + Gateway Worker가 BFF 역할**(B2). v3의 "Next.js = UI + BFF" 정의를 "Next.js = UI, BFF = Gateway"로 조정하는 안. 대안 B1(OpenNext로 Next.js 서버 실행)은 RSC 서버 표면·어댑터 공급망 부담. PoC 후 최종 확인. 근거: ADR-0006 §5. — 답변 예: "B2 PoC 진행" / "B1 유지"

**D-006 보강(Architect 권고)** — PostgreSQL·KMS 제공자
> 권고: **AWS RDS for PostgreSQL(서울) + AWS KMS**. AWS 이전 경로와 동일 제공자, KEK·DB 키를 한 KMS 체계에서 관리. 유료 리소스이므로 비용 견적(PM) 후 결정. 리스크: Cloudflare Containers에서 AWS 자격 증명 연동 방식 확인 필요(불가 시 token-vault만 AWS 배치 대안). 근거: ADR-0003 §5, ADR-0004 §3.2.

**D-007 보강(Architect 권고)** — IdP 제품
> 권고: **관리형 OIDC IdP + 자사 커스텀 도메인** 우선 검토, Passkey 이식성·사용자 내보내기·서울 보관을 PoC로 확인. 자체 운영(Keycloak 등)은 패치 운영 부담. 근거: ADR-0004 §4.
