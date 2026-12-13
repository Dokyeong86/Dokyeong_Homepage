# PC 개발 환경 확인 기록 (HP-020 확인 필요 해소, DEV-LOCAL-01 T0)

- 작성: Dev agent, 2026-12-13. 기준 커밋: `claude/tender-ramanujan-e9yruj` @ 66edb4f.
- **결론: Owner PC에서의 확인은 아직 하지 못했다(확인 필요 유지).** 이 세션은 Owner PC가 아닌 클라우드 Claude Code 컨테이너에서 실행됐고, Owner PC 폴더는 클라우드 세션에 연결할 수 없는 상태였다. 대신 같은 리눅스 컨테이너에서 가능한 범위를 확인했다: **공통 검사 전체(B안 상당, 네이티브 도구) 통과**, **e2e 134건 통과(Chrome for Testing 사용)**, **Dev Container 이미지 빌드는 네트워크 정책(`deb.debian.org` 차단)으로 apt 단계에서 중단**.
- 아래 "PC에서 남은 확인" 3개 항목을 Owner PC(또는 Owner PC의 Dev 세션)에서 실행해 이 문서에 결과를 추가해야 HP-020의 PC 관련 확인 필요가 닫힌다.

## 1. 실행 환경

| 항목 | 값 |
|---|---|
| 위치 | 클라우드 Claude Code 세션 컨테이너(Owner PC 아님) |
| OS / 커널 | Linux 6.18 x86_64, 4 vCPU, 메모리 15 GiB |
| Node.js | v22.23.5 (`.node-version`과 일치) |
| pnpm | 10.28.0 (corepack, `packageManager`와 일치) |
| Rust | 1.97.0 + rustfmt, clippy (`rust-toolchain.toml`에 따라 rustup이 설치) |
| Docker | Engine 29.9.3 (세션에서 `dockerd` 직접 기동) |
| gitleaks | 8.30.1 (GitHub 릴리스, SHA-256 `551f6fc8…` 검증 — CI·Dockerfile과 같은 값) |
| cargo-deny | 0.22.3 (`cargo install --locked`, CI 고정 버전과 같음) |
| 브라우저 | Chrome for Testing 158.0.8127.88 (컨테이너에 미리 설치된 Playwright 브라우저, `PLAYWRIGHT_CHROME_PATH`로 지정) |
| 네트워크 | 허용 목록 방식 프록시. github.com·npm·crates.io·Docker Hub 허용, `deb.debian.org` 차단 |

## 2. 확인 결과

### 2.1 Dev Container 이미지 빌드 (A안) — 중단(환경 제약)

```bash
docker build --progress=plain -f .devcontainer/Dockerfile -t dokyeong-devcontainer:verify .
```

| 단계 | 결과 | 소요 |
|---|---|---|
| `Dockerfile.dockerignore` 적용, 빌드 정의 로드 | 성공 | <1초 |
| `docker/dockerfile:1` 프런트엔드 해석 | 성공 | 1초 |
| 베이스 이미지 `node:22.23.5-trixie-slim@sha256:f0960f8d…` 메타데이터·pull | 성공(digest 해석됨) | 1초 |
| `apt-get update && apt-get install …` (2/7) | **실패**: `Could not resolve 'deb.debian.org'` → `Unable to locate package` | 7초 |
| corepack·gitleaks·rustup·고정값 검사 (3/7~7/7) | 실행 안 됨 | — |

- 원인: 이 세션의 네트워크 정책이 Debian 미러(`deb.debian.org`)를 허용하지 않는다(프록시가 HTTPS CONNECT 403 반환). 저장소 결함이 아니라 실행 환경 제약이다.
- 환경 설정(허용 호스트)은 바꾸지 않았다(브리프 금지 사항: 저장소·계정 설정 변경).
- **버전 고정값 검사(Node·pnpm·Rust)** 는 이미지 마지막 단계라 실행되지 않았다 → PC에서 확인 필요. 참고로 호스트 도구 기준으로는 세 값 모두 저장소 고정값과 같았다(위 표).

### 2.2 e2e (`DK_CONTENT_MODE=preview`) — 통과(브라우저 편차 있음)

```bash
pnpm --filter @dokyeong/design-tokens build
pnpm --filter @dokyeong/web build:preview          # = DK_CONTENT_MODE=preview pnpm run build
node scripts/ci/check-preview-artifact.ts apps/web/out
PLAYWRIGHT_CHROME_PATH=/opt/pw-browsers/chromium-1243/chrome-linux64/chrome \
  pnpm --filter @dokyeong/web test:e2e
```

| 명령 | 결과 | 소요 |
|---|---|---|
| design-tokens build | ok (`dist/tokens.css`) | 1초 |
| web build:preview | ok — 18 HTML, `_headers` 19 규칙 | 7초 |
| check-preview-artifact | ok — noindex, nofollow + PREVIEW 띠 | 1초 |
| test:e2e (@playwright/test 1.65.2) | **134 passed** | 40초 |

- 편차: 브리프가 요구한 **Debian `chromium` 패키지**가 아니라 Chrome for Testing 158로 실행했다(Debian 패키지는 2.1과 같은 이유로 설치 불가). Dev Container의 Debian chromium + Playwright 1.65 조합은 PC에서 확인 필요.

### 2.3 공통 검사 — 전체 통과

개별 명령을 기준 커밋(66edb4f)에서 실행했다(아래 표). 이어서 `bash scripts/check-local.sh all`(영역 secrets·ts·rust·npm·web)을 T1 브랜치(`dev/hp-024-ci-hardening`)에서 1회 실행: **exit 0, 58초**(의존성·Rust 빌드 캐시가 있는 상태).

| 영역 | 명령 | 결과 | 소요(첫 실행 기준) |
|---|---|---|---|
| — | `pnpm install --frozen-lockfile` | ok, 227 패키지 | 3초 |
| ts | `pnpm typecheck` | ok | 5초 |
| ts | `pnpm lint` | ok | 3초 |
| ts | `pnpm format:check` | ok | 2초 |
| ts | `pnpm test` (`pnpm -r test` + `scripts/ci` 테스트) | ok — ui 3, gateway 4, design-tokens 7, web 74, scripts/ci 41 | 2초 |
| ts | `node scripts/ci/check-ci-policy.ts` | ok | <1초 |
| ts | `bash scripts/check-no-server-actions.sh` | ok | <1초 |
| rust | `cargo fmt --all -- --check` | ok | <1초 |
| rust | `cargo clippy --workspace --all-targets --locked -- -D warnings` | ok | 9초 |
| rust | `cargo test --workspace --locked` | ok — 19 tests(통합 테스트 1건 포함) | 8초 |
| rust | `bash scripts/check-domain-deps.sh` | ok — domain-core 2 crates, ports 3 crates | <1초 |
| rust | `cargo deny --locked --all-features check` | advisories·bans·licenses·sources ok | — |
| npm | `pnpm audit --audit-level high` | No known vulnerabilities | 1초 |
| npm | `node scripts/ci/check-npm-licenses.ts` | ok — 227 package versions | <1초 |
| secrets | `gitleaks git . --redact --no-banner --exit-code 1` | no leaks (81 commits) | 1초 |
| web | 2.2와 같음 | ok | 49초 |

- 실행하지 않은 것: GitLab SAST 템플릿(`semgrep-sast`/`sast:gate`)과 배포 job — `check-local.sh` 설계상 로컬 대상 아님.

## 3. PC에서 남은 확인 (Owner PC 또는 Owner PC의 Dev 세션)

| # | 할 일 | 명령 | 기록할 것 |
|---|---|---|---|
| P1 | Dev Container 이미지 빌드 + 고정값 검사 | VS Code `Dev Containers: Reopen in Container` 또는 `docker build -f .devcontainer/Dockerfile .` | 성공 여부, 소요 시간, 실패 시 단계·메시지 |
| P2 | Debian chromium + Playwright 1.65 e2e | 컨테이너 안에서 `pnpm install --frozen-lockfile && pnpm --filter @dokyeong/design-tokens build && DK_CONTENT_MODE=preview pnpm --filter @dokyeong/web build && pnpm --filter @dokyeong/web test:e2e` | pass 수, chromium 버전(`chromium --version`) |
| P3 | 공통 검사 | 컨테이너 안에서 `bash scripts/check-local.sh all` | exit, 소요 시간. cargo-deny는 이미지에 없으므로 "CI only" 경고가 정상 |

- Windows라면 WSL2 파일시스템에 클론했는지, `core.autocrlf false`인지 함께 적는다(PC-SETUP §0.4, §A.2).
- 위 결과가 2.2·2.3과 다르면(특히 Debian chromium 버전에서 e2e 실패) 편차와 로그 일부를 이 문서 §4에 추가하고 PO 세션에 알린다.

## 4. PC 실측 결과

(Owner PC 실행 후 추가)
