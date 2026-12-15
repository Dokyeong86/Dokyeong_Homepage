# DEV-HANDOFF 2026-12-15 — HP-029 L0: R3 빌드 체계 (ontology-wasm + workers/ontology)

- 근거: DEV-POC-LOCAL-02 §3 L0, 제약 L0-1~L0-8(L0-7 결정 A), ADR-0011 §2.1
- 브랜치: `dev/hp-029-l0-wasm` (기준: PO 브랜치 1117b8b)
- 결과 문서: `docs/dev/POC-PHASE2-L.md` §L0(측정값·결정 실험 전문)

## 결론

- 첫 `*-wasm` crate와 Worker 셸을 만들었다. `--target web` + `initSync`로 고정했다.
- `bundler`는 실행 시 실패한다(`__wbindgen_start is not a function`).
- CI는 결정 A대로 `wasm:ontology` → `workers` job 2개로 구성했고, 정책 검사 규칙 14를 추가했다.
- 로컬 check-local(secrets·ts·rust·npm·workers)이 통과했다. CI와 같은 이미지(Docker)에서도 빌드와 시험을 확인했다.

## 제약 대조

| ID | 결과 |
|---|---|
| L0-1 | 충족: 정상 의존성은 `ontology-core`·`wasm-bindgen = "=0.2.130"`·`serde_json`뿐. `serde`를 직접 의존하지 않으려고 serde 트레이트 이름을 쓰지 않는다(매크로) |
| L0-2 | 충족: API 3개. 오류는 JSON으로 반환하며 panic 경로가 없다. 임의 입력 proptest + Worker 안에서 잘못된 입력 이후에도 인스턴스가 정상인지 확인 |
| L0-3 | 충족: `scripts/wasm/check-cli.sh`(Rust 이미지에서 돌도록 node 없이 `cargo metadata` 파싱). 불일치·미설치 시 실패 확인 |
| L0-4 | 충족: 두 방식 dry-run과 실행을 비교한 뒤 web으로 고정(결과 문서 표) |
| L0-5 | 충족: wasm 458,745 B(gzip 146,500), 번들 453.86 KiB(gzip 145.86). 스크립트 한도 값은 **확인 필요** |
| L0-6 | 충족: `node:test` + `unstable_startWorker`. 새 테스트 프레임워크 없음. CF 데이터 fetch·메트릭 전송을 끔 |
| L0-7 | 충족(결정 A): job 2개, 같은 rules, `needs` 필수, CLI 캐시 `wasm-bindgen-cli-0.2.130`(버전 확인 후 재사용), cargo 캐시 pull. `rust` job은 ontology-core만 wasm32로 빌드 |
| L0-8 | 충족: `pnpm-workspace.yaml`에 `workers/*`, `@dokyeong/worker-ontology`(private). `check-web-deps`에 `@dokyeong/worker-*` 규칙(분류 `worker-package`) + 테스트 |

## 변경 파일

| 영역 | 파일 |
|---|---|
| Rust | `crates/ontology-wasm/{Cargo.toml,src/lib.rs,tests/api.rs}`, 루트 `Cargo.toml`(workspace dep `wasm-bindgen`, `[profile.wasm-release]`), `Cargo.lock`(ontology-wasm 항목만 추가. wasm-bindgen 0.2.130은 이미 있음) |
| Worker | `workers/ontology/{package.json,wrangler.toml,tsconfig.json,src/index.ts,src/wasm.d.ts,test/worker.test.ts}`, `pnpm-workspace.yaml`, `pnpm-lock.yaml` |
| 빌드 | `scripts/wasm/{check-cli.sh,build-ontology.sh}`, 루트 `package.json`(`typecheck`·`test`에서 workers 제외, `workers:build`·`workers:check` 추가) |
| CI·정책 | `.gitlab-ci.yml`(`workers_paths`, CLI 캐시, `wasm:ontology`, `workers`), `scripts/ci/check-ci-policy.ts`(REQUIRED_JOBS + 규칙 14) + 테스트, `scripts/ci/check-web-deps.ts` + 테스트, `scripts/check-local.sh`(`workers` 영역) |
| 기타 | `.gitignore`(`workers/*/generated/`, `.wrangler/`), `.prettierignore`, `eslint.config.js`(generated·.wrangler 제외) |

## 검증

| 명령 | 결과 |
|---|---|
| `cargo test -p ontology-wasm` / clippy `-D warnings` | 6건 통과 / 경고 0 |
| `bash scripts/check-local.sh secrets ts rust npm workers` | 통과(42초), cargo-deny ok, 도메인 의존성 검사 ok |
| `check-ci-policy.test.ts` / `check-web-deps.test.ts` | 28 / 9 통과 |
| Docker `rust:1.100.1-slim`(CI digest, `--cpus 2`) | CLI 설치 127초, 빌드 21초, wasm 크기 로컬과 같음 |
| Docker `node:22.23.5-bookworm-slim`(CI digest) | CA 있으면 시험 3건 통과. CA 없으면 41초 안에 실패(멈추지 않음) |

## CI 시간 (D-022)

| job | 예상 |
|---|---|
| `wasm:ontology` | CLI 캐시 적중 시 약 1분(target 9초 + 빌드 21초 + 이미지·캐시), 미스 시 +2분(CLI 127초) |
| `workers` | 약 1분(apt CA + pnpm install + typecheck + 시험 2초) |

두 job 모두 Worker·Wasm 경로가 바뀐 파이프라인에서만 돈다. GitLab 실측은 첫 실행 후 기록해야 한다(**확인 필요**).

## D-036 이후 (2026-12-15 추가)

- PO 지시(D-036)로 `.gitlab-ci.yml`의 `wasm:ontology`·`workers` job과 check-ci-policy 규칙 14는 HP-036에서 GitHub Actions(`ci.yml` `wasm-ontology`·`workers`, 정책 A19)로 이식됐다. 빌드·검사 로직은 원래부터 CI 제품과 무관한 한 줄 호출이다(`bash scripts/wasm/build-ontology.sh`, `pnpm workers:check`).

## 확인 필요 / 다음

- Workers 스크립트 크기 한도 공식 값.
- `workers` job은 slim 이미지에 `ca-certificates`를 apt로 설치한다(`*apt_curl` 재사용, curl도 함께 설치된다). 대안은 `NODE_FULL` 이미지다(Architect 판단).
- 다음은 L1(C1′-local: Worker → 로컬 Hyperdrive 연결 문자열 → Docker PG17, PgBouncer 변형)이다.

## 보안 영향

- `apps/web`이 Worker 패키지에 의존하지 못하게 막았다.
- 생성물은 커밋하지 않는다.
- 시험은 외부 요청 0(CF fetch·메트릭 끔).
- 시크릿 없음. 새 npm·cargo 의존성은 wasm-bindgen 0.2.130(이미 lockfile에 있던 버전, MIT/Apache-2.0, 2026-10-30 게시) 하나다.
