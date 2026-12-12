# 모노레포 스캐폴드 · CI 게이트 기록 (HP-003, HP-004, HP-007)

- 작성: Dev agent, 2026-12-12 (RUN-03 B2·B3). 근거: AP-002, ADR-0002/0006/0007/0011, `docs/architecture/briefs/RUN-03-constraints.md`
- 환경: Node 22.23.5, pnpm 10.28.0, rustc/cargo 1.97.0, Go 1.24.7(로컬 도구 설치용), Google Chrome(시스템)

## 1. 구조

```
apps/web            @dokyeong/web           Next.js 16.5.1 App Router, output: 'export' (Phase 1 정적 포트폴리오 자리표시자)
apps/gateway        @dokyeong/gateway       Cloudflare Worker(TS): GET|HEAD /healthz, 그 외 404, 잠금 보안 헤더
packages/design-tokens  @dokyeong/design-tokens  src/tokens.json(Design 소유) -> dist/tokens.css (README §4 계약)
packages/ui         @dokyeong/ui            컴포넌트 없음 + cssVar() 토큰 소비 헬퍼
crates/domain-core  UserId/EntityId(UUID newtype), UserScope, Provenance, Timestamp — 외부 의존성 uuid만
crates/ports        Clock, KeyProvider, Queue trait (구현 없음)
services/identity   svc-identity (bin: identity) axum /healthz, Clock 포트 주입, graceful shutdown
scripts/check-domain-deps.sh  도메인 crate 금지 의존성 검사(ADR-0011 §5)
```

`tools/*`는 pnpm workspace에 등록만 했다(B5 렌더 도구용, C2-14). `proto/`, `packages/contracts`, `crates/contracts`, `apps/desktop`, `crates/ontology-core`는 만들지 않았다(C2-15).

## 2. 명령

| 목적 | 명령 |
|---|---|
| 설치 | `pnpm install --frozen-lockfile` |
| TS 전체 | `pnpm typecheck` · `pnpm lint` · `pnpm format:check` · `pnpm test` · `pnpm build` |
| 웹 스모크(E2E) | `pnpm build && pnpm test:e2e` (시스템 Chrome 사용, 브라우저 다운로드 없음. `PLAYWRIGHT_CHROME_PATH`로 경로 지정 가능) |
| Rust | `cargo fmt --all -- --check` · `cargo clippy --workspace --all-targets --locked -- -D warnings` · `cargo test --workspace --locked` · `./scripts/check-domain-deps.sh` |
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
  - 현재는 **모든 페이지 해시의 합집합을 `/*` 한 규칙**에 둔다. ADR-0007 §3.2의 "경로별 CSP"는 `_headers`의 같은 헤더 중복 시 결합 규칙·줄 길이 한도 확인이 필요해 HP-006으로 넘긴다(확인 필요).
  - Next 기본 404는 인라인 `style` 속성을 써서 `style-src 'self'`와 충돌 → 자체 `not-found.tsx`로 대체.
- gateway: `src/security-headers.ts` — JSON 전용 잠금 CSP(`default-src 'none'`) + HSTS 등 모든 응답에 적용, 테스트로 검증.

## 6. CI 워크플로 (HP-004)

| 파일 | job(=필수 체크 이름) | 내용 |
|---|---|---|
| `ci.yml` | `ts` | install(frozen) → typecheck → lint → format:check → test(+대비 검사) → build → Playwright 스모크 → `"use server"` 0건 |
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
