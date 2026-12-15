# ADR-0011 저장소 구조·툴체인: pnpm workspace + Cargo workspace, 버전 고정, 공급망 통제

- 상태: **Accepted** — §1 구조 원칙(pnpm + Cargo workspace, `apps/`·`packages/`·`services/`·`crates/` 배치, 포트 & 어댑터, lockfile 커밋)(Owner 결정 D-001e·D-001f: AP-002 §2.3·§3.4) / **Proposed** — §3 버전 고정값, §4 초기 허용 의존성, §5 금지 목록, §6 공급망 도구 설정 세부
- 일자: 2026-12-12
- 결정자: Owner (Architect 초안, PM 리뷰)
- 관련 Duet: D-001e, D-001f
- 관련: ADR-[0002](0002-application-stack.md), [0006](0006-server-boundary-no-rsc.md), [0007](0007-runtime-platform.md), [0008](0008-service-contracts.md), [0009](0009-local-compute-l1-hybrid.md), [0010](0010-landing-3d-and-media.md), [RUN-03 기술 제약](../architecture/briefs/RUN-03-constraints.md), BASELINE SEC-01·02·08·09

## 1. 결론
- 단일 저장소에 **pnpm workspace(TypeScript)** 와 **Cargo workspace(Rust)** 를 루트에 나란히 둔다.
- 플랫폼 비의존 도메인 crate와 플랫폼 어댑터 crate를 디렉터리·이름으로 구분하고, **도메인 crate의 금지 의존성**을 CI로 검사한다(§5).
- 모든 도구 버전은 파일로 고정하고(`packageManager`, `engines`, `rust-toolchain.toml`), lockfile(`pnpm-lock.yaml`, `Cargo.lock`)을 커밋하며 CI는 lockfile 변경 없이만 설치한다.
- 의존성 설치 스크립트는 기본 차단(pnpm), Rust 의존성은 cargo-deny·cargo-audit로 검사한다.

## 2. 디렉터리 트리

```
/
├─ apps/
│  ├─ web/                 @dokyeong/web       Next.js (UI + BFF). Phase 1 정적 export
│  ├─ gateway/             @dokyeong/gateway   Cloudflare Worker (TS). Phase 0 /healthz, Phase 2 활성
│  └─ desktop/             (Phase 4 PoC 전까지 만들지 않음 — Tauri UI, src-tauri는 Cargo 멤버로 추가)
├─ packages/
│  ├─ design-tokens/       @dokyeong/design-tokens  토큰 JSON 단일 원천 → CSS 변수 (Design 소유)
│  ├─ ui/                  @dokyeong/ui             공용 UI 컴포넌트
│  └─ contracts/           (Phase 2) Protobuf 생성 TS 클라이언트 — ADR-0008
├─ tools/
│  └─ render/quest/        @dokyeong/render-quest   오프라인 에셋 렌더(three.js) — ADR-0010
├─ crates/
│  ├─ domain-core/         공유 커널: UserId·UserScope newtype, 공통 오류 (플랫폼 비의존)
│  ├─ domain-<context>/    바운디드 컨텍스트별 도메인 로직 (예: domain-identity)
│  ├─ ports/               플랫폼 비의존 포트 trait (Queue, KeyProvider, Clock, 저장소 trait)
│  ├─ ontology-core/       서버·데스크톱·WASM 공용 — ADR-0009·ADR-0012
│  ├─ <ctx>-wasm/          (R3, D-024) Wasm 어댑터 crate: 도메인 crate를 wasm-bindgen 경계로 노출 (예: ontology-wasm) — §2.1
│  ├─ contracts/           (Phase 2) Protobuf 생성 Rust 코드 — ADR-0008
│  └─ adapter-<tech>/      어댑터 (예: adapter-postgres, adapter-http, adapter-rpc, adapter-cf-queues, adapter-aws-kms)
├─ workers/                (R3, D-024) 내부 서비스 Worker·Durable Object = TS 껍데기 `@dokyeong/worker-<name>` — §2.1
│  └─ <name>/              바인딩(Hyperdrive·Queues·Secrets Store)·RPC·트랜잭션, 도메인 로직은 `crates/*-wasm` 호출
├─ services/
│  └─ <name>/              네이티브 서비스 바이너리 `svc-<name>` — R3 이후 Containers(무거운 작업) 전용
├─ proto/                  (Phase 2) dokyeong/<service>/v1/*.proto, buf.yaml
├─ docs/
├─ Cargo.toml  Cargo.lock  rust-toolchain.toml  deny.toml
└─ package.json  pnpm-workspace.yaml  pnpm-lock.yaml  .npmrc  tsconfig.base.json
```

의존 방향(위반 시 리뷰 반려): `services/*` → `adapter-*` → `ports` → `domain-*`(→ `domain-core`). `domain-*`·`ports`·`ontology-core`는 `adapter-*`·`services/*`·`*-wasm`에 의존하지 않는다. TS 쪽은 `apps/*` → `packages/*`, `packages/*`는 `apps/*`에 의존하지 않는다. R3: `workers/*` → `packages/*` + `crates/*-wasm` 빌드 산출물, `crates/*-wasm` → `domain-*`·`ontology-core`·`ports`.

### 2.1 R3 배치 규칙 — TS 껍데기 + Rust Wasm (Proposed — D-024 승인에 따른 세부, 2026-12-13)

| 항목 | 규칙 |
|---|---|
| 책임 분리 | **TS 껍데기(`workers/*`)**: 바인딩(Hyperdrive·Queues·Secrets Store·service binding), RPC 진입, 트랜잭션 경계, 인증 컨텍스트(검증된 토큰 → `OwnerId`) 전달. **업무 규칙·검증·상태 전이는 Rust(`crates/*-wasm` 경유)에만** — TS에 도메인 로직을 복제하지 않는다 |
| Wasm 어댑터 crate | `crates/<ctx>-wasm`: `crate-type = ["cdylib", "rlib"]`, 의존 = 해당 도메인 crate + `wasm-bindgen` + (경계 직렬화용) `serde_json`. **I/O·시계·난수 없음** — 시각·ID는 TS가 인자로 전달(AP-003 §1 포트 원칙) |
| 경계 형태 | 거친 단위 API(예: `apply_batch(events_json) -> result_json`) — 호출 횟수를 줄여 직렬화 비용 최소화. 오류는 구조화된 JSON(코드·메시지), panic은 경계에서 오류로 변환(`panic = "unwind"` 유지 시 wasm에서는 abort — 경계 함수는 `Result` 반환으로 panic 경로를 두지 않는다) |
| 빌드 | `cargo build -p <ctx>-wasm --target wasm32-unknown-unknown --release --locked` → `wasm-bindgen`(CLI 버전 = crate 버전 **정확히 일치**) → (선택) `wasm-opt`. `--target` 값(`web`/`bundler`)은 PoC C1′에서 wrangler 번들링과 함께 확정 |
| 산출물 | `workers/<name>/generated/`(git 제외), CI에서만 생성. 커밋 금지 |
| CI | `rust` job은 도메인 crate wasm32 빌드(AP-003 AC-O-01)만. **`*-wasm` → 생성물은 별도 job `wasm:<ctx>`(RUST 이미지, artifact), `workers/*` typecheck·test는 별도 job `workers`(NODE 이미지, `needs`는 optional 아님)이며 두 job의 rules를 동일하게 둔다**(2026-12-14 결정 — ts·rust 이미지에 다른 런타임 설치 금지(C-2)와 테스트 누락 방지. 세부: DEV-POC-LOCAL-02 제약 L0-7) |
| 크기 | Worker 스크립트 크기 한도(**확인 필요**) 대비 wasm 크기를 PoC C1′에서 측정·기록 |
| PG 드라이버(TS) | Hyperdrive 호환 드라이버 1개로 통일(`pg` 또는 `postgres` — Phase 2 브리프에서 결정, Cloudflare 권장 확인 필요). SQL은 저장소 어댑터 모듈에만, `SET LOCAL app.user_id`는 트랜잭션 헬퍼가 강제(ADR-0003 §10) |
| pnpm | 루트 `pnpm-workspace.yaml`에 `workers/*` 추가(Dev 작업) |


## 3. 명명·버전 고정 (Proposed — 값은 2026-12-12 개발 환경 가용 버전 기준, PM 브리프 RUN-03 AC3)

| 항목 | 규칙·값 | 고정 위치 |
|---|---|---|
| npm 패키지 이름 | `@dokyeong/<디렉터리명>`, 모두 `"private": true` | 각 `package.json` |
| Rust crate 이름 | `crates/*`: 디렉터리명 = 패키지명(kebab-case). `services/<name>`: 패키지명 `svc-<name>`, 바이너리명 `<name>`. 전부 `publish = false` | 각 `Cargo.toml` |
| Node | **22.x LTS**, 하한 `>=22.19.0`(wrangler 4.173.1의 `engines` 요구) — `"engines": { "node": ">=22.19.0 <23" }` + `.node-version`(정확한 버전, 예: 22.23.5) | `package.json`, `.node-version`, `.npmrc engine-strict=true` |
| pnpm | **10.34.10** — `"packageManager": "pnpm@10.34.10+sha512.<hex>"`(무결성 접미사 필수 — corepack이 불일치 시 실행 거부), `"engines": { "pnpm": ">=10.34.10 <11" }` (HP-016, 2026-12-14) | 루트 `package.json` |
| Rust | **1.100.1** — `rust-toolchain.toml`: `channel = "1.100.1"`, `components = ["rustfmt", "clippy"]`, `profile = "minimal"`. CI는 `rust-toolchain.toml`을 따름(GitHub Actions — D-036; GitLab 시기 이미지 digest 고정 기록은 HP-016) (HP-016, 2026-12-14) | `rust-toolchain.toml`, `.github/workflows/*` |
| MSRV | 애플리케이션 저장소이므로 MSRV = 고정 툴체인. `[workspace.package] rust-version = "1.100"`, `edition = "2024"`, 루트 `resolver = "3"` | 루트 `Cargo.toml` |
| TypeScript | 6.0.x(6.0.3) — `strict: true` 공통(`tsconfig.base.json`) | 각 `package.json` |

툴체인 상향 정책(Proposed):
- **2026-12-14 HP-016 상향 완료**: Rust 1.97.0 → 1.100.1(2026-11-25), pnpm 10.28.0 → 10.34.10(2026-12-10, `+sha512`), 둘 다 조회 시점 해당 라인 최신·3일 경과. Node 22.23.5는 유지(22.24.0 존재 — 별도 판단). 이하 원래 기록: 최초 고정값은 세션 개발 환경 가용 버전(rustc 1.97.0, Node 22.23.5, pnpm 10.28.0)에 맞춘 것이다. 2026-12-12 기준 최신은 Rust 1.100.1(static.rust-lang.org), Node 26.15.0 LTS·22.24.0(nodejs.org), pnpm 10 라인 10.34.10·최신 12.29.0(npm).
- Rust는 최신 stable만 보안 패치 릴리스를 받으므로, **HP-005(첫 prod 배포) 전에 Rust 최신 stable, pnpm 10 라인 최신으로 상향**한다(별도 PR, CI 통과 조건).
- Node 22 지원 종료 일자 확인 필요(2027년 상반기로 파악) — 종료 6개월 전 다음 LTS로 상향.
- 의존성 MSRV가 고정 툴체인을 넘으면 의존성을 낮추지 말고 툴체인 상향 PR을 먼저 만든다.

Cargo 워크스페이스 기본 설정(Proposed): `[workspace.lints.rust] unsafe_code = "forbid"`(예외는 crate 단위 ADR 기록), `[workspace.lints.clippy] all = { level = "deny", priority = -1 }`, `unwrap_used`·`expect_used`는 비테스트 코드에서 `warn`. `[profile.release] overflow-checks = true`, **`panic`은 기본값(unwind) 유지** — 서비스에서 요청 하나의 panic이 프로세스 전체 종료로 번지지 않도록 tokio/hyper 태스크 단위 격리를 쓴다(`panic = "abort"` 도입은 이 ADR 개정으로만, REVIEW-RUN03 m1). 공통 의존성 버전은 `[workspace.dependencies]`에서만 선언.

## 4. 초기 허용 의존성 (Proposed — 조회 2026-12-12, 출처 registry.npmjs.org / crates.io API)

목록 밖 의존성 추가는 PR에 사유·대안·유지보수 상태를 기록(CLAUDE.md §4)하고, Rust crate는 Architect 리뷰를 받는다. 표의 버전은 조회 시점 최신이며, pnpm `minimumReleaseAge`(3일)로 실제 해석되는 버전이 더 낮을 수 있다 — **실제 고정 버전은 lockfile이 원천**.

### 4.1 TypeScript (devDependencies 중심)
| 패키지 | 조회 버전 | 라이선스 | 용도·범위 | 비고 |
|---|---|---|---|---|
| next | 16.5.1 | MIT | `apps/web` | |
| react, react-dom | 19.3.1 | MIT | `apps/web`, `packages/ui` | |
| typescript | 6.0.3 | Apache-2.0 | 전체 | 7.x 보류: `typescript-eslint` 8.75.0 peer `typescript <6.1.0` |
| @types/node | 22.x(22.20.8) | MIT | 전체 | Node 22에 맞춤. 스캐폴드 실제 고정 22.20.7(`minimumReleaseAge`) — REVIEW-RUN03 D2 |
| @types/react | 19.3.3 | MIT | web, ui | |
| eslint, @eslint/js | 10.x(10.17.0) | MIT | 전체 | **10.x로 통일**(9.x 지원 종료 경고). 스캐폴드 실제 고정 10.16.0 / 10.0.1 — REVIEW-RUN03 D2 |
| typescript-eslint | 8.75.0 | MIT | 전체 | |
| @next/eslint-plugin-next | 16.5.1 | MIT | `apps/web` 파일에만 적용(루트 flat config) | **`eslint-config-next` 대체**(REVIEW-RUN03 D1): config 패키지는 import·react·jsx-a11y 등 10여 개 플러그인을 끌어와 공급망이 큼. 플러그인의 `recommended`·`core-web-vitals` 규칙으로 동일 적용. 접근성 린트는 UI 컴포넌트 착수 시 별도 판단. `@next/next/no-html-link-for-pages`는 `apps/web/**` 블록에서 **끔**(정적 export 문서 간 전체 이동 = 일반 `<a>`, RSC 프리페치 없음, JS 꺼도 동일 — 내부 링크는 빌드 산출물 검사 AC-107이 검증) — REVIEW-HP-103a A5 |
| prettier | 3.10.2 | MIT | 루트 | |
| @playwright/test | 1.66.0 | Apache-2.0 | E2E 스모크, 오프라인 렌더 브라우저 | 스캐폴드 실제 고정 1.65.2(`minimumReleaseAge`). 시스템 Chrome(`channel: chrome`) 사용 — 브라우저 다운로드 없음 |
| wrangler | 4.173.1 | MIT OR Apache-2.0 | `apps/gateway`, web 배포 | Node ≥ 22.19.0 요구. 스캐폴드에는 미도입(배포 초안이 `npx` 정확 버전 실행) — **배포 활성화 전 lockfile 편입 필수**(REVIEW-RUN03 M3, RUN-03 C3-13) |
| @cloudflare/workers-types | 5.20261210.1 | MIT OR Apache-2.0 | `apps/gateway` | `wrangler types` 생성으로 대체 가능. 바인딩이 생길 때까지 미도입(표준 `WebWorker` lib) |
| 테스트 러너 | Node 내장 `node:test`(의존성 0) 우선 | — | 패키지 단위 테스트 | Vitest 5.1.2 도입 시 주의: `@cloudflare/vitest-pool-workers` 0.23.0은 `vitest ^4.1` peer → Workers 테스트에 Vitest를 쓰면 4.1.x 라인 |
| zod | 4.6.7 | MIT | Phase 2 BFF·Gateway 입력 검증 | Phase 0 불필요 |
| three | 0.187.0 | MIT | **`tools/render/quest`에만** | `apps/web` 금지(ADR-0010) |
| yaml | 2.9.1 (2026-09-11 게시) | ISC | `apps/web` 빌드 타임 콘텐츠 파싱만 | 전이 의존성 0. 기본 스키마만 사용(사용자 정의 태그 금지). MDX 대체 — ADR-0007 §3.1, REVIEW-HP-103a A2·A4 |
| @fontsource/barlow-condensed, @fontsource-variable/jetbrains-mono | 5.3.1 (2026-12-06 게시) | OFL-1.1 | `apps/web` self-host 폰트(CSS·woff2만, 런타임 JS 0) | 전이 의존성 0. 서브셋 CSS만 import. 새 폰트 패키지는 생성 30일 미만이면 보류(Pretendard 사례 — 체크섬 검증 벤더링 우선) — REVIEW-HP-103a A4 |
| @axe-core/playwright (dev) | 4.14.1 (2026-11-24 게시) | MPL-2.0 (→ `axe-core` 4.14.1 MPL-2.0) | `apps/web` E2E 접근성 검사만 | devDependency·무수정 사용 한정으로 MPL-2.0 허용. dependency-review 허용 목록 전환(REVIEW-RUN03 m5) 시 OFL-1.1·ISC·MPL-2.0(dev) 포함 — REVIEW-HP-103a m4 |

### 4.2 Rust
| crate | 조회 버전 | MSRV | 라이선스 | 허용 위치 |
|---|---|---|---|---|
| serde (+derive) | 1.0.230 | 1.71 | MIT OR Apache-2.0 | 전체(도메인 포함) |
| thiserror | 2.0.21 | 1.77 | MIT OR Apache-2.0 | 전체(도메인 포함) |
| uuid (v7) | 1.29.3 | 1.89 | Apache-2.0 OR MIT | 전체(도메인 포함) |
| tracing | 0.1.44 | 1.65 | MIT | 전체(파사드만 — 도메인 포함) |
| serde_json | 1.0.157 | 1.71 | MIT OR Apache-2.0 | 어댑터·서비스 |
| tokio | 1.54.2 | 1.85 | MIT | 어댑터·서비스만 |
| axum | 0.8.9 | 1.80 | MIT | `adapter-http`·서비스만 |
| tracing-subscriber | 0.3.23 | 1.65 | MIT | 서비스 바이너리만 |
| anyhow | 1.0.105 | 1.68 | MIT OR Apache-2.0 | 서비스 바이너리만(라이브러리 crate는 thiserror) |
| tower (`util`, dev-dependency) | 0.5.3 | 확인 필요 | MIT | 서비스 테스트만(`oneshot` 라우터 테스트). axum 전이 의존성이라 트리 증가 0 — REVIEW-RUN03 D8 |
| (Phase 2) sqlx | 0.9.1 | 1.94 | MIT OR Apache-2.0 | `adapter-postgres`만 |
| (Phase 2) rustls / aws-lc-rs | 0.23.49 / 1.20.0 | 1.71 | Apache-2.0 OR ISC OR MIT / ISC AND (Apache-2.0 OR ISC) | 어댑터만 |
| (Phase 2) connectrpc 또는 tonic | 0.10.0 / 0.14.10 | 1.88 | Apache-2.0 / MIT | `adapter-rpc`만(ADR-0008) |
| (Phase 2) opentelemetry | 0.33.1 | 1.75 | Apache-2.0 | 서비스·어댑터 |
| (시험) tokio-postgres | 0.7.19(2026-12-03) | 1.85 | MIT OR Apache-2.0 | **`crates/ontology-pgdiff` dev 전용**(PG 차분 시험, AP-003 부록 A §6). 운영 코드 사용 금지 — 조회 2026-12-13 crates.io |
| (R3) wasm-bindgen | 0.2.130(2026-10-30) | 1.81 | MIT OR Apache-2.0 | `crates/*-wasm`만 — 조회 2026-12-13 crates.io |
| (R3 도구) wasm-bindgen-cli | 0.2.130 | — | MIT OR Apache-2.0 | CI·PC 빌드 도구 — **crate 버전과 정확히 일치**, `cargo install --locked --version` |
| (R3 도구, 선택) binaryen(`wasm-opt`) | 132.0.0(npm, 2026-08-13) | — | Apache-2.0(확인 필요) | 크기 최적화 필요 시에만 |
| (개발 도구, Python) fonttools / brotli | 4.69.1(2026-11-25) / 1.2.1(2026-10-22) | — | MIT / MIT | **폰트 서브셋 재생성 스크립트 전용**(`apps/web/scripts/fonts/`, HP-035). 규칙: `requirements.txt`에 모든 산출물 sha256 + `pip --require-hashes --only-binary=:all: --no-deps`, 일회용 venv, **CI에서 실행하지 않음**(CI는 커밋된 산출물만 검사), 런타임 의존성 아님. Dev Container에 `python3-venv` 필요(D-034 결정 후 반영). 다른 Python 도구 추가도 같은 규칙 |

## 5. 도메인 crate 금지 의존성 (Proposed — CI 검사)

대상: `crates/domain-*`, `crates/ports`, `crates/ontology-core`(**`crates/*-wasm`은 어댑터이므로 대상 아님** — 대신 `domain-*`가 `wasm-bindgen`을 끌어오지 않는지 이 검사로 보장). 검사: `cargo tree -p <crate> -e normal --prefix none` 출력에 아래 이름이 있으면 실패.

| 분류 | 금지 crate |
|---|---|
| 비동기 런타임 | `tokio`, `async-std`, `smol` |
| HTTP·RPC 프레임워크 | `axum`, `hyper`, `tower`, `tower-http`, `actix-web`, `warp`, `reqwest`, `connectrpc`, `tonic` |
| 플랫폼 | `worker`(workers-rs), `aws-sdk-*`, `aws-config`, `tauri`, `wasm-bindgen`(바인딩은 별도 crate) |
| DB | `sqlx`, `tokio-postgres`, `postgres`, `diesel`, `sea-orm`, `rusqlite` |
| 암호·TLS 구현 | `rustls`, `aws-lc-rs`, `ring`, `openssl` (암호 연산은 `KeyProvider` 등 포트 뒤 어댑터에서) |
| 바이너리 전용 | `anyhow`, `tracing-subscriber` |

## 6. 공급망 통제 (Accepted 원칙 / Proposed 설정)

| 통제 | 내용 | BASELINE |
|---|---|---|
| lockfile | `pnpm-lock.yaml`·`Cargo.lock` 커밋. CI: `pnpm install --frozen-lockfile`, `cargo … --locked` | SEC-02 |
| pnpm 설치 스크립트 | 의존성 lifecycle 스크립트 기본 차단 유지(pnpm 10 기본값), 허용은 `onlyBuiltDependencies` 명시 목록 + PR 사유. `strictDepBuilds: true`로 미승인 빌드 스크립트 시 설치 실패 | SEC-09 |
| pnpm 해석 정책 | `minimumReleaseAge: 4320`(3일), `trustPolicy: no-downgrade`, `blockExoticSubdeps: true`, `save-exact=true` — pnpm 10.28.0 인식·동작 확인됨(2026-12-12, `docs/dev/SCAFFOLD.md` §4: 3일 미만 버전 설치 실패, `ERR_PNPM_TRUST_DOWNGRADE` 발생). `trustPolicyExclude`는 **정확 버전 + 사유 주석**만 허용(현재 `undici-types@6.21.0` — 타입 전용, REVIEW-RUN03 D9) | SEC-09 |
| cargo-deny (0.22.3) | `advisories`(RustSec, yanked = deny), `licenses`(허용 목록: MIT, Apache-2.0, Apache-2.0 WITH LLVM-exception, BSD-2-Clause, BSD-3-Clause, ISC, Unicode-3.0, Zlib, CC0-1.0; MPL-2.0은 사유 기록 시 허용; GPL·AGPL·SSPL·BUSL 금지), `bans`(wildcard 버전 금지, 중복 버전 warn), `sources`(crates.io만, git·기타 레지스트리 금지) | SEC-08 |
| cargo-audit (0.23.0) | RustSec 검사 보조(일 1회 또는 PR) — cargo-deny advisories가 필수 게이트 | SEC-08 |
| 도구 설치 | CI에서 cargo-deny 등은 버전 고정 설치(`cargo install --locked cargo-deny@0.22.3`) 또는 체크섬 검증 바이너리. SHA 고정 Action을 쓸 때는 Action 내부 도구 버전·다운로드 검증 여부를 확인한다(`EmbarkStudios/cargo-deny-action` v2.1.5는 내부 cargo-deny 0.22.2를 체크섬 없이 다운로드 — REVIEW-RUN03 m6) | SEC-02 |
| 자동 의존성 갱신 | **Dependabot**(2026-12-15, D-036 — Renovate는 GitLab 시기 결정으로 대체): npm·cargo·github-actions(·pip — 지원 확인 필요), 주 1회, cooldown `default-days: 3`(pnpm `minimumReleaseAge`와 일치)·major 14일, 생태계별 minor+patch 그룹, 액션은 SHA 고정 유지. 세부 ADR-0014·HP-036 제약 §8 | SEC-02 |
| 신규 의존성 | 1.x 이상 우선, 0.x는 어댑터 뒤 + 사유. 최근 12개월 릴리스, 라이선스 허용 목록, 유지보수 주체 확인 | SEC-02, SEC-08 |

## 7. 결정의 결과
| 구분 | 내용 |
|---|---|
| 장점 | 언어별 표준 도구로 재현 가능한 빌드. 도메인 crate 이식성을 기계적으로 보장(L1·AWS 이전). 공급망 공격 표면 축소 |
| 비용 | 두 생태계의 lockfile·업데이트 관리, 금지 목록 유지 |
| 되돌리기 | 디렉터리 재배치는 낮은 비용(초기). 포트 & 어댑터 해체는 높은 비용(그래서 지금 고정) |

## 8. 확인 필요 사항
- Node 22 LTS 지원 종료 일자(nodejs.org 릴리스 일정)
- pnpm 10.28.0에서 `trustPolicy`·`blockExoticSubdeps`·`strictDepBuilds` 설정 인식 여부
- Dependabot의 pnpm lockfile(v9)·워크스페이스 지원 범위 — 쿨다운은 2026-07부터 기본 3일(ADR-0014, D-036으로 Dependabot 확정)
- GitHub CodeQL의 Rust 분석 지원 등급 — D-036으로 GitHub 유지. 공개 저장소면 CodeQL(JS/TS) 무료, Rust는 보완 통제(ADR-0014, SEC-03). Rust 지원 범위 **확인 필요**
- `packageManager`의 `+sha512` 무결성 접미사 — 적용 완료(HP-016). CI(GitHub Actions)도 corepack 경유 — ADR-0014

## 9. 개정 이력
| 일자 | 내용 |
|---|---|
| 2026-12-13 | REVIEW-RUN03 반영(Architect): §4.1 ESLint 10.x 통일·`@next/eslint-plugin-next`로 대체, 스캐폴드 실제 고정 버전 주석, §4.2 `tower`(dev) 추가, §3 release `panic` 정책, §6 `trustPolicyExclude`·도구 설치 검증, §8 갱신. 상태 변경 없음(Proposed 유지) |
| 2026-12-13 | D-021 반영(Architect): §6 Dependabot → Renovate(→ D-036으로 Dependabot 복귀, 2026-12-15), §8 CodeQL 항목 종료·`+sha512` 항목 갱신(ADR-0013). 상태 변경 없음 |
| 2026-12-13 | REVIEW-HP-103a 반영(Architect): §4.1 `yaml`·`@fontsource/*`·`@axe-core/playwright`(dev) 추가, `no-html-link-for-pages` 해제 기록. 상태 변경 없음(Proposed 유지) |
| 2026-12-13 | D-024 R3 반영(Architect, HP-030): §2 디렉터리(`workers/*`, `crates/*-wasm`)·의존 방향, §2.1 R3 배치 규칙 신설, §4.2 wasm-bindgen·도구 추가, §5 대상 설명. 상태 변경 없음(Proposed) |
| 2026-12-14 | HP-016 반영(Architect): §3 Rust 1.100.1·MSRV 1.100·pnpm 10.34.10(+sha512 필수)·CI 이미지 digest. 상태 변경 없음 |
| 2026-12-14 | HP-035 반영(Architect): §4.2에 Python 개발 도구(fonttools·brotli) 행과 해시 고정·CI 비실행 규칙 추가. 상태 변경 없음 |
| 2026-12-15 | D-036 반영(Architect): 의존성 업데이트 = Dependabot(cooldown 3일), CI = GitHub Actions(ADR-0014) 언급 정리. 상태 변경 없음 |
