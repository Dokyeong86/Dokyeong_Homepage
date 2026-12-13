# Architect → PO 인계 #5 (2026-12-13, HP-030, `arch/session-intake`)

> 기준: PO 브랜치 `b479e64`까지 병합 후 작업. Architect는 `docs/pm/**` 미수정.

## 1. 산출물
| 파일 | 내용 |
|---|---|
| `docs/adr/0011-monorepo-and-toolchain.md` §2·§2.1·§4.2·§5 | **R3 배치 규칙**: `workers/<name>`(TS 껍데기 `@dokyeong/worker-<name>`), `crates/<ctx>-wasm`(wasm-bindgen 어댑터, I/O 없음, 거친 단위 API), 의존 방향, 빌드(wasm32 + wasm-bindgen CLI 버전 정확 일치), 생성물 커밋 금지, CI 추가 항목, wasm-bindgen 0.2.130 허용 목록 |
| `docs/security/BASELINE.md` v0.4 | SEC-21(KEK = Secrets Store + 분할 키 + WebCrypto, 전환 트리거), SEC-25(Hyperdrive 경유 `SET LOCAL` 규칙), **SEC-44 신규**(Hyperdrive 바인딩 소유·캐시 끔·verify-full·Containers DB 금지·큐 본문 개인정보 금지·R2 DEK) |

## 2. 백로그 요청
| 항목 | 담당 | 비고 |
|---|---|---|
| HP-030 → In Review(또는 Done) | PM | |
| Dev 후속: `pnpm-workspace.yaml`에 `workers/*` 추가, `rust` CI job에 wasm32 타깃·`*-wasm` 빌드, `wasm-bindgen-cli` 버전 고정 설치(체크섬 또는 `cargo install --locked`) | dev | 첫 `*-wasm` crate 도입 MR에서(HP-022 연계) |
| PoC C1′에서 확정: wasm-bindgen `--target`(web/bundler), Worker 스크립트 크기, TS PG 드라이버(`pg`/`postgres`) | architect + dev | HP-029 |
