# DEV-HANDOFF 2026-12-14 — HP-016 툴체인 상향 (Rust 1.100.1, pnpm 10.34.10 + sha512)

- 근거: ADR-0011 §3 "툴체인 상향 정책"(HP-005 전 Rust 최신 stable, pnpm 10 라인 최신), §6 3일 게시 규칙
- 브랜치: `dev/hp-016-toolchain` (기준: PO 브랜치 341806f)
- 실행 위치: 클라우드 Claude Code 세션

## 결론

Rust를 1.97.0 → **1.100.1**, pnpm을 10.28.0 → **10.34.10**으로 올리고 `packageManager`에 `+sha512` 무결성 접미사를 붙였다. 두 버전 모두 조회 시점(2026-12-14)에 해당 라인의 최신이며 게시 후 3일이 지났다. 새 툴체인으로 `check-local.sh all`(secrets·ts·rust·pgdiff·npm·web)이 코드 수정 없이 통과했다. corepack은 해시가 틀리면 `Mismatch hashes`로 실행을 거부하는 것을 확인했다.

## 버전 근거 (조회 2026-12-14)

| 항목 | 이전 | 이후 | 게시일 | 출처 |
|---|---|---|---|---|
| Rust stable | 1.97.0 | 1.100.1 (20ddd0171) | 2026-11-25 (channel 파일 date 2026-11-27) | `static.rust-lang.org/dist/channel-rust-stable.toml` |
| pnpm 10 라인 | 10.28.0 | 10.34.10 | 2026-12-10T19:30Z (+3.7일) | `registry.npmjs.org/pnpm` `dist-tags.latest-10` |
| pnpm sha512 | — | `d3f54fd8…aa01e4a` | — | npm `dist.integrity`(base64)를 hex로 변환. 내려받은 tarball의 `sha512sum`과 일치 |
| CI Rust 이미지 | `rust:1.97.0-slim-bookworm@sha256:6d220bf8…` | `rust:1.100.1-slim-bookworm@sha256:e7e97f5b…` | 이미지 생성 2026-11-30 | `docker buildx imagetools inspect`(멀티아치 index digest). 같은 방법으로 기존 1.97.0 digest를 재현해 조회 방법이 맞는지 확인 |

참고: pnpm 최신 메이저는 12.29.0이지만 ADR-0011은 10 라인을 고정한다(`engines` `<11`). Node는 이번 범위가 아니다(22.24.0 존재 — Node 상향은 별도 판단).

## 변경 요약

| 파일 | 변경 |
|---|---|
| `rust-toolchain.toml` | `channel = "1.100.1"` |
| `Cargo.toml` | `rust-version = "1.100"`(MSRV = 고정 툴체인, ADR-0011 §3) |
| `package.json` | `packageManager: pnpm@10.34.10+sha512.<hex>`, `engines.pnpm: >=10.34.10 <11` |
| `.gitlab-ci.yml` | Rust 이미지 태그·digest, 주석(조회일·버전) |
| `.devcontainer/Dockerfile` | `PNPM_VERSION=10.34.10`, `PNPM_SHA512` ARG 신설(`corepack install`에 접미사 포함), `RUST_TOOLCHAIN=1.100.1`, 고정값 불일치 검사가 접미사까지 비교 |
| `README.md`, `docs/dev/PC-SETUP.md` | 버전 표기 |

`docs/dev/PC-VERIFY.md`·`SCAFFOLD.md`·`POC-G1A.md`·`ONTOLOGY-CORE.md`의 1.97.0/10.28.0은 그 시점 측정 기록이라 그대로 두었다.

## 검증

| 명령 | 결과 |
|---|---|
| `rustc --version`(저장소 루트) | `rustc 1.100.1 (20ddd0171 2026-11-25)` |
| `corepack pnpm --version` / `pnpm install --frozen-lockfile` | 10.34.10 / 통과, lockfile 변경 없음 |
| 해시 변조(`+sha512.00aa…`) | corepack `Mismatch hashes` 오류, exit 1 |
| `bash scripts/check-local.sh all` | 통과, 2분 48초 — clippy `-D warnings`(새 경고 없음), wasm32 빌드, cargo-deny(advisories·bans·licenses·sources ok), 도메인 의존성 검사, pgdiff 5건, web e2e·갤러리 30건 포함 |

## 확인 필요

- **Dev Container 이미지 빌드**: 이 환경에서는 `deb.debian.org`가 차단돼 빌드하지 못했다(HP-020 때와 같음). Dockerfile 변경은 ARG·검사식뿐이지만 Owner PC에서 `devcontainer build` 1회 확인이 필요하다.
- **GitLab CI 실행**: 로컬 검사만 했다. 첫 MR 파이프라인에서 `rust`·`rust:pgdiff`·`supply-chain:rust` job의 캐시 무효화로 1회 빌드 시간이 늘 수 있다(툴체인 변경 → target 캐시 재생성).
- **ADR-0011 §3 표 갱신**: 표의 고정값(1.97.0, 10.28.0)은 Architect 소유 문서라 수정하지 않았다. 반영 후 Architect가 값을 갱신해야 한다.

## 보안 영향

공급망 강화: pnpm 바이너리를 sha512로 고정(corepack 검증). Rust 최신 stable로 보안 패치 수령 가능 상태. 시크릿 없음, 신규 의존성 없음.
