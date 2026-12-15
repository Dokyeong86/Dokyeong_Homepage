# Phase 2 데이터 PoC — L 단계 결과 (DEV-POC-LOCAL-02, D-035)

> Dev agent, 클라우드 Claude Code 세션. 기준: `docs/pm/briefs/DEV-POC-LOCAL-02.md`, 제약 `docs/architecture/briefs/DEV-POC-LOCAL-02-constraints.md`. 합성 데이터만 사용.

## L0 — R3 빌드 체계 (첫 `*-wasm`) — 2026-12-15

### 결론

`crates/ontology-wasm`(wasm-bindgen 0.2.130 정확 고정)을 `--target web` + `initSync`로 빌드했다. `workers/ontology` Worker가 wrangler 로컬 런타임(workerd)에서 Wasm을 로드하고 계획을 반환한다. `--target bundler`는 번들은 되지만 실행 시 실패해 채택하지 않았다. CI는 Architect 결정(제안 A)대로 `wasm:ontology`·`workers` 두 job으로 구성했다.

### 구성

| 항목 | 내용 |
|---|---|
| crate | `crates/ontology-wasm`: `cdylib`+`rlib`. 정상 의존성은 `ontology-core`·`wasm-bindgen = "=0.2.130"`(features `std`만)·`serde_json` 셋뿐. `serde`를 직접 의존하지 않으려고 직렬화는 매크로로 처리 |
| API (L0-2) | `plan_events(owner_id, events_json)` → `{"plans":[{row, canonical, ops} \| {index, event_id, error}]}`, `resolve_canonical(edges_json, rejections_json)` → `{"rep", "inactive_auto"}`, `golden_check()`. 잘못된 입력은 모두 `{"error":{"code","message"}}`로 반환(panic 경로 없음, proptest로 임의 문자열 확인) |
| 경계 형식 | `hlc`는 10진 문자열(2^53 초과 가능). JSON 열(provenance·value·evidence·target)은 정규 serde JSON **문자열**로 전달하고, TS 어댑터가 `::jsonb`로 넣는다(pgdiff 하네스와 같은 바이트) |
| CLI (L0-3) | `cargo install --locked --version 0.2.130 wasm-bindgen-cli`. `scripts/wasm/check-cli.sh`가 `wasm-bindgen --version`과 `cargo metadata --locked`의 버전을 비교해 다르면 실패(빌드 스크립트 첫 단계) |
| 빌드 | `scripts/wasm/build-ontology.sh`: CLI 검사 → `cargo build --profile wasm-release`(release 상속, `strip = "debuginfo"` — `strip = "symbols"`는 wasm-bindgen이 읽는 `target_features` 섹션까지 지워 경고가 남) → `wasm-bindgen --target web --remove-name-section` → `workers/ontology/generated/`(git 제외) |
| Worker | `workers/ontology`(`@dokyeong/worker-ontology`, private): `.wasm`을 CompiledWasm 모듈로 import하고 모듈 로드 때 `initSync({ module })` 호출. 최상위 await·fetch 없음 |
| 시험 (L0-6) | `node:test` + wrangler `unstable_startWorker`(lockfile에 있는 wrangler 4.172.1, 새 의존성 0). 외부 요청을 끔: `CLOUDFLARE_CF_FETCH_ENABLED=false`, `WRANGLER_SEND_METRICS=false`. 기동 실패 시 30초 hook 제한 + `--test-force-exit`로 멈추지 않고 실패 |

### `--target` 결정 실험 (L0-4)

| 방식 | `wrangler deploy --dry-run` | 실행(workerd) | 판정 |
|---|---|---|---|
| **`--target web` + `initSync`** | 성공 — 453.86 KiB / gzip 145.86 KiB | 성공(시험 3건) | **채택** |
| `--target bundler` | 성공 — 450.15 KiB / gzip 144.68 KiB | **실패**: `Uncaught TypeError: wasm2.__wbindgen_start is not a function`. 생성 코드가 `.wasm`을 ESM 네임스페이스로 import하는데, wrangler는 `.wasm`을 컴파일된 모듈(default export)로 준다 | 불채택(플러그인 없이 동작하지 않음) |

### 크기·초기화 (L0-5)

| 항목 | 값 |
|---|---|
| `ontology_bg.wasm`(wasm-opt 없음) | 458,745 B(gzip 146,500 B). CI 이미지(rust:1.100.1-slim, 2 CPU)에서도 같은 크기 |
| Worker 번들 전체(dry-run) | 453.86 KiB / gzip 145.86 KiB |
| Workers 스크립트 크기 한도 | **확인 필요**: 대조 값(Free 3 MB·Paid 10 MB, 압축 후)은 문서로 다시 확인해야 한다. 현재 값은 어느 쪽이든 5% 이하 |
| 초기화(참고, Node 22 V8, 3회) | `new WebAssembly.Module` 1.3~1.5 ms, `initSync` 0.6~2.7 ms, 첫 호출 3.0~4.3 ms. workerd 실측은 L1에서 Worker 안에서 측정한다 |

`wasm-opt`는 한도와 거리가 멀어 도입하지 않았다(L0-5).

### CI (L0-7 결정 A)

> 2026-12-15 HP-036(D-036): 아래 GitLab job 정의는 GitHub Actions `ci.yml`의 `wasm-ontology`·`workers` job으로 이식됐다(같은 `if`, `needs` 필수, CLI 캐시 `wbg-0.2.130`, 정책 A19). GitHub 호스팅 runner에는 CA 인증서가 있어 apt 설치 단계가 필요 없다.

| job | 이미지·태그 | 내용 | 시간 |
|---|---|---|---|
| `wasm:ontology` | RUST, SaaS, 15m | wasm32 target 추가 → 캐시된 CLI가 0.2.130일 때만 재사용, 아니면 `cargo install --locked` → `build-ontology.sh` → artifact `workers/ontology/generated/`(1일) | rust:1.100.1-slim, `--cpus 2` 실측: target 추가 9초, **CLI 설치 127초(캐시 미스 때만)**, 빌드 21초 → 캐시 적중 약 1분, 미스 약 3분(이미지·캐시 복원 별도) |
| `workers` | NODE, SaaS, 10m | `needs: wasm:ontology`(artifacts, optional 아님). `ca-certificates` 설치(slim 이미지에 없으면 workerd가 시작하지 않음, `service internet: TLS configuration … No CA certificates`) → `pnpm workers:check`(typecheck·test) | node:22.23.5-bookworm-slim에서 시험 3건 2초 미만. apt·pnpm install 포함 약 1분 예상 |

- 두 job의 rules는 같다. `check-ci-policy` 규칙 14가 다음을 검사한다(변이 시험 7종).
  - rules 동일
  - changes 필수 경로 12개
  - `needs`가 artifacts를 받고 optional이 아님
  - 빌드 스크립트 줄과 artifact 경로
- `rust` job은 그대로다. `ontology-core`만 wasm32로 빌드하고, `ontology-wasm`은 네이티브 clippy·test만 한다.
- 루트 `pnpm typecheck`·`pnpm test`는 `workers/**`를 제외한다(`ts` job에는 Rust가 없음). Worker 시험은 `pnpm workers:check`에서만 돈다.
- 로컬: `bash scripts/check-local.sh workers`(CLI는 `$WASM_BINDGEN` 또는 PATH).
