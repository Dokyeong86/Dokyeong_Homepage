# REVIEW-RUN03 — 스캐폴드 아키텍처·보안 게이트 (HP-002 · HP-003 · HP-004 · HP-007)

- 리뷰어: Architect agent, 2026-12-13 (CLAUDE.md §3 step 4)
- 대상: `3c807be`(legacy 제거), `60be930`(모노레포 스캐폴드·CI·PR 템플릿)
- 기준: [RUN-03 기술 제약](../briefs/RUN-03-constraints.md) C2-*·C3-*·C5-*, ADR-[0006](../../adr/0006-server-boundary-no-rsc.md)·[0007](../../adr/0007-runtime-platform.md)·[0008](../../adr/0008-service-contracts.md)·[0011](../../adr/0011-monorepo-and-toolchain.md), [BASELINE v0.2](../../security/BASELINE.md), `.claude/agents/architect.md` 리뷰 체크(경계·계약·보안·관측성·의존성 성숙도), Dev 기록 [`docs/dev/SCAFFOLD.md`](../../dev/SCAFFOLD.md)

## 1. 판정: **조건부 승인**

blocker 0건. **major 3건** 중 M1·M2는 머지 전 1회 재작업으로 처리한다(각 수 줄 규모). M3은 배포 워크플로가 지금 비활성(변수 게이트)이므로 머지는 막지 않되, **`CLOUDFLARE_DEPLOY_ENABLED` 활성화(HP-005)의 선행 조건**으로 걸어 둔다(C3-13 신설).

전체적으로 제약 준수 수준이 높다: 디렉터리·명명(C2-1), 버전 고정(C2-2·C2-3), 워크스페이스 lint(C2-4), 도메인 crate 의존성 0건(C2-6), `UserScope` 생성자 비공개(C2-7), `"use server"` 0건(C2-9), 금지 디렉터리 미생성(C2-15), 최소 권한 워크플로·40자 SHA 고정·`persist-credentials: false`·`timeout-minutes`·`concurrency`(C3-1·C3-2), gitleaks 체크섬 검증(C3-7)을 직접 확인했다.

## 2. 검증에 쓴 명령 (2026-12-13, 로컬)

| 확인 | 명령 | 결과 |
|---|---|---|
| Server Actions | `grep -rnE "[\"']use server[\"']"` (저장소 전체, node_modules·out·.next 제외) | 0건 |
| Action 고정 | `grep -hnE "uses:" .github/workflows/*.yml` | 서드파티 Action 6종 모두 40자 SHA + 태그 주석 |
| 시크릿 참조 | `grep -n "secrets\." .github/workflows/*.yml` | `deploy.yml`만 3건(§4 D5에서 수용) · `pull_request_target` 0건 |
| 도메인 의존성 | `cargo tree --locked -p domain-core\|ports -e normal [--target all]` | domain-core: {domain-core, uuid}, ports: {ports, domain-core, uuid} — 호스트·전체 타깃 동일, 금지 crate 0 |
| 생성 CSP 길이 | `awk '{print length}' apps/web/out/_headers` | CSP 줄 **842자**, 해시 11개(정적 3페이지) |
| dependency-review 입력 | 고정 SHA의 `action.yml`·README 조회 | `deny-licenses` 지원되나 **deprecated**(차기 major 제거 예정, 상류 이슈 #938) |
| cargo-deny-action 내부 | 고정 SHA의 `Dockerfile` 조회 | 베이스 `rust:1.85.0-alpine3.20@sha256:…`(다이제스트 고정), **cargo-deny 0.22.2** 바이너리를 `curl`로 받으며 체크섬 검증 없음 |
| Cloudflare `_headers` 한도 | Workers 정적 자산 문서(developers.cloudflare.com/workers/static-assets/headers, 조회 2026-12-13) | 규칙 100개, **한 줄 2,000자**(헤더 이름·공백 포함). Pages 한도 문서는 "헤더당 2,000자"로 표현 — 초과 시 동작(거부/무시) **확인 필요** |

## 3. 지적 사항

심각도: blocker = 머지 불가 · major = 조건(머지 전 또는 명시된 시점 전 필수) · minor = 후속 백로그 · nit = 선택

| ID | 심각도 | 위치 | 지적 | 필요한 변경 | 근거 |
|---|---|---|---|---|---|
| M1 | **major** | `services/identity/src/main.rs:22-24` | graceful shutdown이 `tokio::signal::ctrl_c()`(SIGINT)만 기다린다. 컨테이너 런타임(Cloudflare Containers·ECS·K8s)은 **SIGTERM**으로 종료를 요청하므로 드레인 없이 즉시 종료되거나, PID 1로 실행 시 기본 시그널 처리가 없어 SIGTERM이 무시되고 유예 시간 후 SIGKILL된다 | SIGINT와 SIGTERM(`tokio::signal::unix::signal(SignalKind::terminate())`, `#[cfg(unix)]`)을 `select!`로 함께 대기. 단위 테스트가 어렵다면 종료 future를 함수로 분리하고 문서 주석에 SIGTERM 명시 | C2-8 "종료 시그널 처리", 안정성 우선순위 |
| M2 | **major** | `apps/web/scripts/headers.ts:58-65`, `generate-headers.ts:17` | 전 페이지 해시 합집합을 `/*` 한 줄 CSP에 넣는다. 현재 3페이지 842자, 페이지당 인라인 RSC 스크립트 해시(약 50자)가 2~4개 늘어 **약 10페이지 전후에서 2,000자 한도 초과** 예상. 초과 시 Cloudflare가 해당 줄을 무시하면 **CSP 없이 서빙(fail-open)** 될 수 있다(동작 확인 필요) | 생성기에서 `_headers`의 각 줄 길이 ≤ 2,000자, 규칙 수 ≤ 100을 검사해 **초과 시 빌드 실패**(fail-closed). `node:test`로 경계값 테스트 추가. 한도 상수에 출처·조회일 주석 | SEC-05, ADR-0007 §3.2 |
| M3 | **major (HP-005 활성화 전)** | `.github/workflows/deploy.yml:59` | `npx --yes "wrangler@4.173.1"`는 최상위만 고정되고 **전이 의존성(workerd·esbuild·miniflare 등)은 lockfile·`minimumReleaseAge`·`strictDepBuilds` 밖에서 실행 시 해석**되며 npm이 설치 스크립트를 실행한다. 그 단계 환경에 `CLOUDFLARE_API_TOKEN`이 있다 → 배포 토큰이 SEC-09 통제를 우회한 코드와 같은 프로세스 트리에 노출 | 활성화 전: wrangler를 `apps/gateway` devDependency로 lockfile에 편입(`--frozen-lockfile`)하고 필요한 빌드 스크립트만 `onlyBuiltDependencies`에 사유와 함께 허용, 또는 공식 `cloudflare/wrangler-action`을 SHA 고정 + `wranglerVersion` 고정으로 사용(전이 해석 문제는 동일하므로 전자 권고). 시크릿은 **`production` Environment 시크릿**으로만 등록(저장소 시크릿 금지), Environment에 Required reviewers·`main` 전용 | SEC-01·09, C3-11, 신설 C3-13 |
| m1 | minor | `Cargo.toml:43` | `[profile.release] panic = "abort"` — 서비스 요청 처리 중 panic 1건이 프로세스 전체를 종료(원격 유발 가능 시 DoS). 기본값(unwind)이면 tokio/hyper가 연결 태스크 단위로 격리. ADR-0011 §3에 없는 설정 | `panic = "abort"` 제거(unwind 유지). 필요하면 ADR 개정으로만 도입. `strip = "symbols"`는 유지하되 Phase 2 관측성(백트레이스) 설계 때 재검토 | 안정성, ADR-0011 §3(본 리뷰로 명문화) |
| m2 | minor | `apps/web/scripts/headers.ts:36,40` | CSP가 ADR-0007 §3.2 기본 정책과 다르다: `base-uri 'self'`(정책: `'none'`), `img-src 'self' data:`(정책·SEC-40: `'self'`). `media-src` 미지정(→ `default-src 'self'`로 대체되어 실효는 같음) | `base-uri 'none'`, `img-src 'self'`로 정렬. `data:`가 실제로 필요하면 사유를 ADR-0007 §3.2에 기록 후 유지 | SEC-05·40, ADR-0007 §3.2 |
| m3 | minor | `.github/workflows/ci.yml:50` | `"use server"` 검사가 `apps/web/src`만 본다. ADR-0006 E1은 **저장소 전체** 0건. `packages/ui` 등 web이 import하는 패키지가 범위 밖 | 검색 경로를 `apps packages`(또는 저장소 전체에서 `node_modules`·`docs` 제외)로 확대 | ADR-0006 §3 E1, SEC-42 |
| m4 | minor | `.github/workflows/ci.yml` (없음) | ADR-0006 E2(`apps/web` 의존성에 DB 드라이버·ORM·KMS SDK·OAuth 토큰 라이브러리 금지)의 CI 검사가 없다. 현재 의존성(next·react·react-dom)은 0건으로 위반 없음 | `scripts/check-web-deps.sh`(또는 TS 스크립트)로 `apps/web/package.json`과 `pnpm why` 결과에서 금지 패키지 패턴 검사 → `ts` job에 추가. Phase 1 종료 전 | ADR-0006 §3 E2, SEC-42 |
| m5 | minor | `.github/workflows/ci.yml:122` | `deny-licenses`는 고정 버전(v5.0.1)에서 deprecated(차기 major 제거 예정). 거부 목록 방식은 누락 라이선스를 통과시킨다 | `allow-licenses`(허용 목록)로 전환하고 `deny.toml` 허용 목록과 정렬(npm 생태계용 추가 항목 예: `0BSD`, `BlueOak-1.0.0`, `CC-BY-4.0` 등은 실제 lockfile 라이선스 조사 후 결정). 상류 이슈 #938 추적 | SEC-02, C3-8 |
| m6 | minor | `.github/workflows/ci.yml:81-84` | cargo-deny-action v2.1.5 내부 cargo-deny는 **0.22.2**(C3-6·ADR-0011 §6은 0.22.3)이고 바이너리를 체크섬 없이 내려받는다. 또한 컨테이너 기본 툴체인 1.85.0에서 `rust-toolchain.toml`(1.97.0) 처리 방식은 첫 CI 실행으로 확인 필요 | 다음 중 하나: (a) `cargo install --locked cargo-deny@0.22.3`(툴체인 고정 환경에서 실행) — 권고, (b) gitleaks와 같은 체크섬 검증 바이너리 방식. 버전을 ADR-0011 §6과 일치 | SEC-02·08, C3-6 |
| m7 | minor | `.github/workflows/` (없음) | cargo-audit 보조 실행 누락(C3-6: 같은 job 보조 또는 주 1회 스케줄) | 주 1회 스케줄 워크플로 또는 `supply-chain` job 보조 단계 추가(버전 고정 설치) | SEC-08, C3-6 |
| m8 | minor | `scripts/check-domain-deps.sh:24` | `cargo tree` 기본값은 **호스트 타깃만** 표시 → `cfg(target_arch = "wasm32")` 등 조건부 의존성(예: `wasm-bindgen`)을 놓칠 수 있다. 현재 트리는 `--target all`에서도 동일(위반 없음) | `--target all` 추가 | ADR-0011 §5, C2-6 |
| m9 | minor | `.github/workflows/deploy.yml:9-10` | `push: main`에서 CI 결과와 무관하게 실행된다(브랜치 보호가 머지 전 체크를 강제하지만, 머지 후 main 재실행 실패와는 독립) | 활성화 시 `workflow_run`(CI 성공) 트리거 또는 같은 워크플로 안에서 `needs:`로 게이트. HP-005에서 결정 | SEC-04, 안정성 |
| m10 | minor | `3c807be` / `docs/dev/LEGACY.md` | `vercel.json` 제거 후에도 Vercel 프로젝트 Git 연동이 살아 있으면 main push마다 새 모노레포를 빌드·배포 시도할 수 있다(실패 또는 의도치 않은 공개) | Owner가 Vercel 연동 해제(D-003-4) 완료 여부를 PR "Owner 확인 필요"에 명시 | SEC-01, D-003 |
| n1 | nit | `packages/design-tokens/scripts/build.ts:11-14` | `tokens.json`이 없으면 경고 후 `exit 0` — 이제 파일이 존재하므로 누락은 회귀다 | CI(`CI=true`)에서는 실패하도록 | — |
| n2 | nit | `apps/web/e2e/smoke.spec.ts:32-36` | 404 페이지는 CSP 위반·외부 요청 검사를 하지 않는다 | 첫 테스트의 콘솔·요청 검사를 404에도 적용 | SEC-05·40 |
| n3 | nit | `.github/pull_request_template.md` | 보안 체크는 있으나 아키텍처 리뷰 항목(계약 breaking 여부, 서비스 간 인증, 관측성 상관 ID, 신규 의존성 성숙도 1.x/0.x)이 없다 | "아키텍처 영향" 체크 4줄 추가(Phase 2 전) | architect.md 리뷰 체크 |
| n4 | nit | `services/identity/src/main.rs:20`, `apps/gateway` | 로그가 `eprintln!`, 요청 상관 ID 없음 — Phase 0 범위에서 수용 | Phase 2: `tracing` + OpenTelemetry, gateway→서비스 `traceparent` 전파(ADR-0008) | 관측성 |
| n5 | nit | `Cargo.toml:24` | `tower = "0.5"`만 다른 항목과 달리 patch까지 쓰지 않음(lockfile로 고정되므로 실효 영향 없음) | `0.5.3`으로 표기 통일 | C2-4 |

## 4. 수용한 편차 (근거 기록 · 문서 반영 완료)

| # | 편차 | 판정 | 근거 | 반영 |
|---|---|---|---|---|
| D1 | `eslint-config-next` 대신 `@next/eslint-plugin-next` 16.5.1 | 수용 | config 패키지는 import·react·jsx-a11y 등 10여 개 플러그인을 끌어와 공급망이 커짐. Next 규칙(`recommended`·`core-web-vitals`)은 플러그인으로 동일 적용. 접근성 린트(jsx-a11y)는 Design의 UI 컴포넌트 착수 시 별도 판단 | ADR-0011 §4.1 |
| D2 | `@playwright/test` 1.65.2, `@types/node` 22.20.7, `eslint` 10.16.0 / `@eslint/js` 10.0.1 | 수용 | `minimumReleaseAge`(3일) 정책의 의도된 결과. ADR-0011 §4 "실제 고정 버전은 lockfile이 원천" 조항과 일치. ESLint는 10.x로 통일(9.x 지원 종료 경고) | ADR-0011 §4.1 |
| D3 | `packageManager`에 `+sha512` 접미사 없음 | 조건부 수용 | ADR-0011 §3은 "가능하면". `pnpm/action-setup` v6 호환 확인 후 HP-005 전 적용 | ADR-0011 §3, §8 |
| D4 | `_headers` 단일 `/*` 규칙에 전 페이지 해시 합집합 | 조건부 수용(**M2 필수**) | 해시는 모두 자체 빌드 산출물의 인라인 스크립트이므로 다른 페이지 해시 허용의 추가 위험은 낮다(스크립트 가젯 재사용 수준). 같은 경로에 CSP가 두 번 붙으면 두 정책이 모두 적용(교집합)되어 경로별 분리는 `!` 해제 규칙 등 설계가 필요 → HP-006에서 결정. 단 길이 한도 fail-closed 검사는 필수 | ADR-0007 §3.2 |
| D5 | `deploy.yml`의 `secrets.` 참조(C3-1 위반) | 조건부 수용(**M3 필수**) | 배포에는 자격 증명이 불가피. `pull_request` 트리거 없음(포크 노출 없음), 저장소 변수 게이트로 job 전체 skip, 시크릿은 배포 단계 `env`에만 주입. C3-1을 "CI·CodeQL 0건, 배포 워크플로는 Environment 시크릿만"으로 개정 | RUN-03 C3-1, C3-13 |
| D6 | 브랜치 보호 문서가 `docs/dev/BRANCH_PROTECTION.md`(C3-12는 `docs/security/`) | 수용 | 동시 편집 규칙에 따른 배치. 내용(필수 체크 7개, 방식 A 권고, Environment 보호)은 C3-3과 일치. 이동은 선택 | RUN-03 C3-12 |
| D7 | CodeQL 필수 체크 이름이 `codeql (javascript-typescript)`·`codeql (rust)`(C3-3은 `codeql`) | 수용 | 매트릭스 job의 GitHub 체크 이름 규칙. BRANCH_PROTECTION 문서와 일치. Rust 미지원 시 필수 목록 제외 절차도 문서화됨 | RUN-03 C3-3 |
| D8 | `tower` 0.5.3(dev-dependency, `util`) — ADR-0011 §4.2 목록 밖 | 수용 | axum이 이미 의존하는 crate(트리 증가 0), 테스트 전용, 도메인 crate 아님 | ADR-0011 §4.2 |
| D9 | `trustPolicyExclude: undici-types@6.21.0` | 수용 | `@types/node@22` 전이 타입 전용 패키지(런타임 코드 없음), 정확 버전 한정 예외 + 주석 사유. `@types/node` 상향 시 제거 | ADR-0011 §6 |
| D10 | wrangler·`@cloudflare/workers-types` 미도입, Vitest 미도입 | 수용 | 설치 스크립트·대형 트리 회피, 바인딩 없음(`WebWorker` lib로 충분), `node:test` 우선(C2-11). wrangler는 M3에서 lockfile 편입 | ADR-0011 §4.1 |
| D11 | `ts` job에 `format:check` 추가 | 수용 | C3-4 상위 집합 | — |

## 5. 체크리스트 요약 (architect.md)

| 항목 | 결과 |
|---|---|
| 1. 서비스 경계 | 적합 — `services/identity` → `ports` → `domain-core` 방향 준수, 도메인 crate에 런타임·프레임워크 0, gateway에 도메인 로직·DB 자격 증명 없음, `wrangler.toml`에 `account_id`·route·시크릿 없음(C2-10) |
| 2. 계약 호환성 | 해당 없음 — Phase 0, `proto/`·contracts 미생성(C2-15) |
| 3. 보안 통제 | SEC-01·02·03·04·05·08·09·42 대부분 충족. 미충족·보강: M2(SEC-05), M3(SEC-01·09), m3·m4(SEC-42), m5~m7(SEC-02·08). 서비스 간 인증(SEC-16)은 Phase 2 |
| 4. 관측성 | Phase 0 수용(n4). gateway `observability.enabled = true` |
| 5. 신규 의존성 성숙도 | 1.x 이상 다수. 0.x: axum 0.8.9(서비스 계층만, ADR 허용), tower 0.5.3(dev, D8). 라이선스·출처는 `cargo deny check` 통과(Dev 기록) |

## 6. 재작업 범위 (Dev, 1회)

1. M1 — SIGTERM 처리
2. M2 — `_headers` 줄 길이·규칙 수 fail-closed 검사 + 테스트
3. (권고, 같은 PR에 넣어도 됨) m1 `panic = "abort"` 제거, m2 CSP 정렬, m3 검사 경로 확대, m8 `--target all`

M3·m4~m7·m9·m10·n1~n5는 PM이 백로그(HP-005·HP-006·Phase 1 종료 조건)에 등록한다.
