# 모노레포 스캐폴드 · CI 게이트 기록 (HP-003, HP-004, HP-007)

- 작성: Dev agent, 2026-12-12 (RUN-03 B2·B3). 개정: 2026-12-13 REVIEW-RUN03 재작업(M1·M2·m1·m2·m3·m8 — §3.1·§5·§8, 남은 항목은 [FOLLOWUPS.md](FOLLOWUPS.md)). 근거: AP-002, ADR-0002/0006/0007/0011, `docs/architecture/briefs/RUN-03-constraints.md`
- 환경: Node 22.23.5, pnpm 10.28.0, rustc/cargo 1.97.0, Go 1.24.7(로컬 도구 설치용), Google Chrome(시스템)

## 1. 구조

```
apps/web            @dokyeong/web           Next.js 16.5.1 App Router, output: 'export' (Phase 1 정적 포트폴리오 자리표시자)
apps/gateway        @dokyeong/gateway       Cloudflare Worker(TS): GET|HEAD /healthz, 그 외 404, 잠금 보안 헤더
packages/design-tokens  @dokyeong/design-tokens  src/tokens.json(Design 소유) -> dist/tokens.css (README §4 계약)
packages/ui         @dokyeong/ui            컴포넌트 없음 + cssVar() 토큰 소비 헬퍼
crates/domain-core  UserId/EntityId(UUID newtype), UserScope, Provenance, Timestamp — 외부 의존성 uuid만
crates/ports        Clock, KeyProvider, Queue trait (구현 없음)
services/identity   svc-identity (bin: identity) axum /healthz, Clock 포트 주입, graceful shutdown(SIGTERM·SIGINT, 드레인)
scripts/check-domain-deps.sh  도메인 crate 금지 의존성 검사(ADR-0011 §5, `--target all`)
scripts/check-no-server-actions.sh  저장소 전체 소스의 "use server" 0건 검사(ADR-0006 E1)
```

`tools/*`는 pnpm workspace에 등록만 했다(B5 렌더 도구용, C2-14). `proto/`, `packages/contracts`, `crates/contracts`, `apps/desktop`, `crates/ontology-core`는 만들지 않았다(C2-15).

## 2. 명령

| 목적 | 명령 |
|---|---|
| 설치 | `pnpm install --frozen-lockfile` |
| TS 전체 | `pnpm typecheck` · `pnpm lint` · `pnpm format:check` · `pnpm test` · `pnpm build` |
| 웹 스모크(E2E) | `pnpm build && pnpm test:e2e` (시스템 Chrome 사용, 브라우저 다운로드 없음. `PLAYWRIGHT_CHROME_PATH`로 경로 지정 가능) |
| Rust | `cargo fmt --all -- --check` · `cargo clippy --workspace --all-targets --locked -- -D warnings` · `cargo test --workspace --locked` · `./scripts/check-domain-deps.sh` |
| Server Actions 금지 | `bash scripts/check-no-server-actions.sh` |
| 공급망 | `cargo deny check` (cargo-deny 0.22.3) · `pnpm audit` |
| identity 실행 | `cargo run -p svc-identity` (`IDENTITY_ADDR` 기본 `127.0.0.1:8080`) |

TS 테스트 러너는 `node:test` + Node 22 내장 타입 스트리핑(`node --test "test/**/*.test.ts"`)이다. 의존성 0, 상대 import는 `.ts` 확장자, `erasableSyntaxOnly`(enum·parameter property 금지).

## 3. 검증 결과 (2026-12-12, 깨끗한 node_modules·빌드 산출물 삭제 후 실행)

| 명령 | 결과 | 요약 |
|---|---|---|
| `pnpm install --frozen-lockfile` | PASS | Lockfile is up to date |
| `pnpm typecheck` | PASS | 4 패키지 `tsc` 통과 |
| `pnpm lint` | PASS | 오류 0, 경고 1(Design 소유 `src/contrast-check.mjs:39` 미사용 변수 `hex` — §7 후속) |
| `pnpm format:check` | PASS | Prettier 3.10.2 |
| `pnpm test` | PASS | design-tokens 7/7 + 대비 검사 178쌍 실패 0, ui 3/3, web 4/4, gateway 4/4 |
| `pnpm build` | PASS | gateway tsc, web `next build`(Turbopack, 정적 3페이지) + `out/_headers` 생성, tokens.css 생성(건너뛴 토큰 0) |
| `pnpm --filter @dokyeong/web test:e2e` | PASS | Playwright 2/2: `lang="ko"`, title, h1, 콘솔 오류 0(CSP 위반 포함), 외부 출처 요청 0, 404 페이지 |
| `"use server"` grep (apps/web/src) | PASS | 0건 |
| `cargo fmt --all -- --check` | PASS | |
| `cargo clippy --workspace --all-targets --locked -- -D warnings` | PASS | `clippy::all = deny` |
| `cargo test --workspace --locked` | PASS | domain-core 8, ports 3, svc-identity 3 |
| `./scripts/check-domain-deps.sh` | PASS | domain-core: {domain-core, uuid}, ports: {ports, domain-core, uuid} — 금지 crate 0 |
| `cargo deny check` | PASS | advisories ok, bans ok, licenses ok, sources ok |
| gitleaks 8.30.1 (`git` 이력 + 작업 트리 `dir`) | PASS | no leaks found (릴리스 tarball sha256 검증 후 실행) |
| actionlint 1.7.12 (3개 워크플로) | PASS | |
| `pnpm audit` | PASS | No known vulnerabilities found |
| identity 바이너리 수동 기동 | PASS | `curl /healthz` → 200, `cache-control: no-store`, `x-content-type-options: nosniff` |

CSP 실효성 대조 실험: 생성된 해시 CSP로 서빙 시 Chrome 콘솔 CSP 위반 0건, 해시를 제거한 CSP로 서빙 시 7건 → 해시 수집이 실제로 인라인 스크립트를 덮는다.

### 3.1 재작업 검증 (2026-12-13, REVIEW-RUN03 M1·M2·m1·m2·m3·m8)

| 명령 | 결과 | 요약 |
|---|---|---|
| `pnpm install --frozen-lockfile` | PASS | Already up to date (의존성 변경 없음) |
| `pnpm -r typecheck` | PASS | 4 패키지 |
| `pnpm -r lint` | PASS | 오류 0, 경고 1(기존 Design 소유 `contrast-check.mjs:39`) |
| `pnpm format:check` | PASS | |
| `pnpm -r test` | PASS | web **11/11**(+7: 한도 경계값 2,000/2,001자·UTF-8 바이트·규칙 100/101개·현재 규모 통과·초과 시 throw·CSP 지시어 정렬), gateway 4/4, ui 3/3, design-tokens 7/7 + 대비 178쌍 |
| `pnpm -r build` | PASS | 정적 3페이지, `out/_headers` 최장 줄 854자(CSP, 해시 11개) ≤ 2,000 |
| 한도 초과 시뮬레이션(인라인 스크립트 40페이지) | PASS(의도된 실패) | `generate-headers.ts` exit 1, CSP 줄 2,420자 보고, 이전 `_headers` 삭제됨(stale 파일 잔존 없음) |
| `pnpm --filter @dokyeong/web test:e2e` | PASS | 2/2, 새 CSP(`base-uri 'none'`, `img-src 'self'`)로 콘솔·CSP 위반 0, 외부 요청 0 |
| `cargo fmt --all -- --check` | PASS | |
| `cargo clippy --workspace --all-targets --locked -- -D warnings` | PASS | |
| `cargo test --workspace --locked` | PASS | domain-core 8, ports 3, svc-identity **7**(+drain 1, +shutdown 3), `tests/sigterm.rs` **1**(실제 바이너리에 SIGTERM → 로그 `received SIGTERM` → `identity stopped` → exit 0). svc-identity 20회 반복 실행 실패 0 |
| SIGTERM 테스트 변이 확인 | PASS | 재작업 전 `main.rs`(ctrl_c만)로 되돌리면 `sigterm` 테스트 FAILED — 테스트가 M1 회귀를 잡는다 |
| `bash scripts/check-domain-deps.sh` | PASS | `--target all`: domain-core 2 crate, ports 3 crate, 금지 crate 0 |
| `bash scripts/check-no-server-actions.sh` | PASS | 0건. `packages/ui`에 임시 `"use server"` 파일을 넣으면 exit 1 확인 후 삭제 |
| `cargo build --release -p svc-identity --locked` | PASS | `panic = "abort"` 제거 후 릴리스 빌드 |
| `cargo deny check` | 미실행 | 이번 환경에 cargo-deny 미설치. 의존성·lockfile 변경 없음 → CI `supply-chain` job에서 확인 |

## 4. 의존성 (SEC-02: 사유·대안·유지보수)

모든 버전은 `save-exact`로 고정, lockfile이 원천. pnpm `minimumReleaseAge`(3일) 때문에 ADR-0011 §4 조회 버전보다 낮은 것이 있다.

| 패키지 | 버전 | 위치 | 사유 | 대안·비고 |
|---|---|---|---|---|
| next / react / react-dom | 16.5.1 / 19.3.1 | web | ADR-0002 Accepted | — |
| typescript | 6.0.3 | 전체 | strict 타입체크 | 7.x는 typescript-eslint peer 범위 밖(C2-5) |
| @types/node | 22.20.7 | 전체 | Node 22 타입 | 22.20.8은 공개 3일 미만 → 1단계 낮춤 |
| @types/react, @types/react-dom | 19.3.3, 19.3.0 | web | | |
| eslint, @eslint/js | 10.16.0, 10.0.1 | 루트 | 9.x는 설치 시 deprecated 경고(지원 종료) | 10.17.0은 공개 3일 미만 |
| typescript-eslint | 8.75.0 | 루트 | TS 린트 | |
| @next/eslint-plugin-next | 16.5.1 | 루트(web 파일에만 적용) | Next 규칙 | **eslint-config-next 대신 사용(ADR-0011 목록과 차이)**: config 패키지는 eslint-plugin-import·react·jsx-a11y 등 10여 개 플러그인을 끌어와 공급망이 커짐. 필요 시 후속 PR로 교체 |
| prettier | 3.10.2 | 루트 | 포맷 | |
| @playwright/test | 1.65.2 | web | 스모크 E2E(AC3) | 1.66.0은 공개 3일 미만. 시스템 Chrome(`channel: chrome`) 사용 → 브라우저 다운로드·설치 스크립트 없음 |
| uuid (crate) | 1.29.3, `default-features=false, std` | domain-core | UserId/EntityId(C2-7). 도메인 허용 목록 | 생성(v7)은 포트 뒤 어댑터에서 |
| axum | 0.8.9, `http1,json,tokio`만 | svc-identity | ADR-0011 허용(서비스) | 0.x — 서비스 계층에만 |
| tokio | 1.54.2, `macros,net,rt-multi-thread,signal` | svc-identity | 〃 | |
| serde | 1.0.230 (+derive) | svc-identity | 헬스 응답 직렬화 | |
| tower (dev) | 0.5.3, `util` | svc-identity 테스트 | `oneshot`으로 네트워크 없이 라우터 테스트 | axum이 이미 의존(트리 증가 없음) — ADR-0011 목록 밖, 사유 기록 |

**추가하지 않은 것**: Vitest(vite 트리 필요 → `node:test`, C2-11), wrangler(workerd·miniflare·esbuild·sharp 트리, 설치 스크립트 다수 → 배포 워크플로에서 `npx wrangler@4.173.1` 정확 버전 실행, HP-005에서 lockfile 편입 재검토), @cloudflare/workers-types(바인딩 없음 — 표준 `WebWorker` lib로 충분).

pnpm 공급망 설정 인식 확인(C2-12): `pnpm config get` → `minimumReleaseAge=4320`, `trustPolicy=no-downgrade`, `blockExoticSubdeps=true`, `strictDepBuilds=true`. 실제 동작 증거: 공개 3일 미만 버전 설치 시 실패(@types/node 22.20.8), `ERR_PNPM_TRUST_DOWNGRADE`(undici-types 6.21.0) — 후자는 `trustPolicyExclude`에 정확 버전으로 예외 등록(타입 전용 패키지, 사유 주석). 빌드 스크립트 허용 목록은 빈 배열이며 현재 설치에서 대기 중인 빌드 0(`pendingBuilds: []`).

## 5. 보안 헤더 (SEC-05 준비 — 최종 방식은 HP-006, ADR-0007 §3.2 Proposed)

- web(정적 export): `scripts/generate-headers.ts`가 빌드 후 `out/**/*.html`의 인라인 `<script>`/`<style>` SHA-256 해시를 모아 `out/_headers`(Cloudflare 정적 자산 형식) 생성. `script-src 'self' 'sha256-…'`, `unsafe-inline`/`unsafe-eval` 없음, `object-src 'none'`, `frame-ancestors 'none'`, HSTS, nosniff, Referrer-Policy, Permissions-Policy, COOP.
  - 현재는 **모든 페이지 해시의 합집합을 `/*` 한 규칙**에 둔다. ADR-0007 §3.2의 "경로별 CSP"는 `_headers`의 같은 헤더 중복 시 결합 규칙 확인이 필요해 HP-006으로 넘긴다(REVIEW-RUN03 D4, 사유는 [FOLLOWUPS.md](FOLLOWUPS.md)).
  - **한도 fail-closed(REVIEW-RUN03 M2)**: `validateHeadersFile`이 줄 길이 ≤ 2,000자(UTF-8 바이트 기준, 보수적)와 규칙 수 ≤ 100을 검사하고, `renderHeadersFile`은 초과 시 throw → `generate-headers.ts`가 exit 1로 빌드를 실패시킨다. 실패 전에 기존 `out/_headers`를 지워 stale 파일이 배포되지 않게 한다. 출처: developers.cloudflare.com/workers/static-assets/headers(조회 2026-12-13). 초과 시 Cloudflare 동작(거부/무시)은 확인 필요.
  - CSP 지시어는 ADR-0007 §3.2 기본 정책(Proposed)과 정렬: `img-src 'self'`(`data:` 제거), `media-src 'self'` 명시, `base-uri 'none'`(REVIEW-RUN03 m2).
  - Next 기본 404는 인라인 `style` 속성을 써서 `style-src 'self'`와 충돌 → 자체 `not-found.tsx`로 대체.
- gateway: `src/security-headers.ts` — JSON 전용 잠금 CSP(`default-src 'none'`) + HSTS 등 모든 응답에 적용, 테스트로 검증.

## 6. CI 워크플로 (HP-004)

> **이력(GitHub 시기)**: 아래 `.github/` 워크플로·Dependabot은 HP-020(D-021, gitlab.com 이전)에서 삭제되었다(git 이력에 남음). 현행 CI/CD는 `.gitlab-ci.yml`(ADR-0013, [HP-020 제약](../architecture/briefs/HP-020-constraints.md)), 의존성 갱신은 `renovate.json5`, 저장소 보호는 [BRANCH_PROTECTION.md](BRANCH_PROTECTION.md). 대응: `ts`·`rust`·`secrets-scan`은 같은 이름 유지, `supply-chain` → `supply-chain:rust`(cargo-deny 체크섬 검증 바이너리) + `supply-chain:npm`(`pnpm audit` + 라이선스 허용 목록), `dependency-review` → `supply-chain:npm`, CodeQL → `semgrep-sast` + `sast:gate`(Rust SAST 공백은 ADR-0013 §4 보완 통제), `deploy.yml` → `deploy:production:web`(수동)·`deploy:preview`·`verify:production`·`rollback:production`, Playwright 브라우저는 CI에서 `playwright install --with-deps chromium`.

| 파일 | job(=필수 체크 이름) | 내용 |
|---|---|---|
| `ci.yml` | `ts` | install(frozen) → typecheck → lint → format:check → test(+대비 검사) → build → Playwright 스모크 → `"use server"` 저장소 전체 0건(`scripts/check-no-server-actions.sh`) |
| | `rust` | 툴체인 설치(rust-toolchain.toml) → fmt → clippy -D warnings → test → 도메인 의존성 검사 |
| | `supply-chain` | cargo-deny-action v2.1.5(SHA 고정) `check --all-features` |
| | `secrets-scan` | gitleaks 8.30.1 바이너리, tarball sha256 하드코딩 검증, 전체 이력(`fetch-depth: 0`) |
| | `dependency-review` | PR만. High 이상 취약점, GPL/AGPL/SSPL/BUSL 차단 |
| `codeql.yml` | `codeql (javascript-typescript)`, `codeql (rust)` | security-extended, build-mode none, 주 1회 스케줄 |
| `deploy.yml` | `Deploy to Cloudflare (production)` | **비활성**: 저장소 변수 `CLOUDFLARE_DEPLOY_ENABLED=true`가 없으면 job 자체가 skip(어떤 단계도 실행 안 됨). 변수가 있어도 시크릿이 없으면 안내 외 단계 skip |

- 최상위 `permissions: contents: read`, CodeQL job만 `security-events: write`. 모든 checkout `persist-credentials: false`, 모든 job `timeout-minutes`, `concurrency`로 PR 중복 실행 취소.
- Action SHA는 `git ls-remote`로 태그를 조회해 확인했다(주석 태그 → peeled 커밋 SHA): checkout v7.0.1 `3d3c42e5…`, setup-node v7.2.0 `8fccf151…`, pnpm/action-setup v6.1.1 `73e46992…`, dependency-review v5.0.1 `bbc44d14…`, codeql-action v4.39.6 `81959589…`, cargo-deny-action v2.1.5 `bb119f76…`.
- `ci.yml`·`codeql.yml`의 `secrets.` 참조 0건(gitleaks는 Action 대신 바이너리라 토큰 불필요). `deploy.yml`만 Cloudflare 시크릿을 참조(C3-1과 충돌 — §7).
- 캐시: setup-node의 pnpm 캐시만 사용. Rust 캐시는 C3-11(공식 setup Action 캐시만)에 따라 두지 않음.
- Dependabot: npm(pnpm lockfile)·cargo·github-actions 주 1회, minor/patch 그룹, `cooldown.default-days: 3`(minimumReleaseAge 정합).

## 7. 미해결·확인 필요·후속 제안

- 확인 필요: CodeQL Rust 지원 등급(codeql-action v4.39.6 `builtin.json`에 `rust` 존재 확인, GA·build-mode 지원은 첫 CI 실행으로 확인), dependency-review·CodeQL의 비공개 저장소 사용 조건(GitHub Advanced Security), Dependabot의 pnpm lockfile v9·cooldown 지원, cargo-deny-action 내부 Docker 이미지가 태그 기준(다이제스트 미고정).
- C3-1 충돌: `deploy.yml`은 배포 특성상 `secrets.` 참조가 필요. 변수 게이트로 비활성 유지. Architect/PM 판단 필요.
- 경로 차이: 브리프·C3-12는 브랜치 보호 문서를 `docs/security/`에 두라고 하나, 이번 런 동시 편집 규칙(오케스트레이터)에 따라 `docs/dev/BRANCH_PROTECTION.md`에 작성. 이동은 오케스트레이터/Architect 판단.
- `packageManager`에 `+sha512` 무결성 접미사 미적용(pnpm/action-setup v6 호환성 미확인).
- 후속: Design 소유 `contrast-check.mjs` 미사용 변수 정리, `tokens.ts`(README §4 흐름) 생성기, 경로별 CSP·`_headers` 한도 확인(HP-006), wrangler lockfile 편입·정적 자산 배포 대상(HP-005), cargo-audit 보조 실행(C3-6), HP-005 전 툴체인 상향(ADR-0011 §3).

## 8. 컨테이너 종료 시그널·PID 1 (REVIEW-RUN03 M1)

- `services/identity/src/shutdown.rs`: `ShutdownSignals::install()`이 **리스너 바인딩 전에** SIGINT·SIGTERM 핸들러를 설치(`tokio::signal::unix`, `#[cfg(unix)]`; 비 Unix는 `ctrl_c()`로 빌드 유지). `recv()`는 `first_signal()`(`tokio::select!`)로 먼저 온 신호를 반환.
- `svc_identity::serve()`: `axum::serve(..).with_graceful_shutdown(..)` — 신호 후 새 연결 수락을 멈추고 진행 중 요청이 끝난 뒤 반환, 프로세스는 exit 0.
- 드레인 상한은 런타임 유예 시간(이후 SIGKILL)이다. 서비스 자체 timeout은 두지 않았다(Phase 0 `/healthz`만, 후속 [FOLLOWUPS.md](FOLLOWUPS.md)).
- **PID 1 판단 — init shim(tini 등) 불필요**: 커널은 PID 1에 대해 핸들러가 없는 신호의 기본 동작(종료)을 적용하지 않는다. identity는 시작 시 SIGTERM·SIGINT 핸들러를 직접 설치하므로 PID 1로 실행돼도 종료 요청을 받는다(`tests/sigterm.rs`가 실제 바이너리로 검증 — PID 1 자체는 테스트 환경에서 재현하지 않음). 자식 프로세스를 만들지 않으므로 좀비 회수도 필요 없다. 이미지에서 셸 래퍼(`sh -c`, shell 형식 `ENTRYPOINT`)를 쓰면 셸이 PID 1이 되어 신호가 전달되지 않으므로 **exec 형식 `ENTRYPOINT ["/identity"]`로 바이너리를 직접 실행**해야 한다. Dockerfile은 Phase 0 제약에 없어 만들지 않았다(이미지 규칙은 ADR-0007 §2.3, Proposed).
- 릴리스 프로필: `panic = "abort"` 제거(REVIEW-RUN03 m1) — 요청 처리 중 panic은 해당 연결 태스크에 격리된다.
