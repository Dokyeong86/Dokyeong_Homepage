# Dokyeong Homepage

Owner 포트폴리오 + 개인 Ontology 기반 비서형 플랫폼 (Zero-base 재구축 중, Phase 0).

- 운영 헌장: [`CLAUDE.md`](CLAUDE.md)
- 비전·로드맵·백로그: [`docs/pm/`](docs/pm/)
- Owner 결정 요청(Duet): [`docs/pm/DUET.md`](docs/pm/DUET.md)
- 기술 결정: [`docs/adr/`](docs/adr/) · 아키텍처: [`docs/architecture/`](docs/architecture/)
- 보안 기준: [`docs/security/BASELINE.md`](docs/security/BASELINE.md)
- 디자인 시스템: [`docs/design/`](docs/design/)
- 개발 기록: [`docs/dev/`](docs/dev/) — 스캐폴드·검증([`SCAFFOLD.md`](docs/dev/SCAFFOLD.md)), 레거시 보존([`LEGACY.md`](docs/dev/LEGACY.md)), `main` 보호·Actions·Environment([`BRANCH_PROTECTION.md`](docs/dev/BRANCH_PROTECTION.md)), Cloudflare 준비([`CLOUDFLARE-SETUP.md`](docs/dev/CLOUDFLARE-SETUP.md)), GitLab 이전 기록(D-036으로 취소, 보관 — [`GITLAB-MIGRATION.md`](docs/dev/GITLAB-MIGRATION.md)), PC 개발 환경([`PC-SETUP.md`](docs/dev/PC-SETUP.md))

## 구조

스택: Rust(백엔드 서비스·도메인) + TypeScript(웹 UI, Cloudflare Gateway Worker). Cloudflare 우선, 포트 & 어댑터로 AWS 이전 대비(ADR-0007, ADR-0011).

| 경로 | 내용 |
|---|---|
| `apps/web` | Next.js(App Router) — Phase 1 정적 포트폴리오(`output: 'export'`). UI 전용, Server Actions 금지(ADR-0006) |
| `apps/gateway` | Cloudflare Gateway Worker(TS) — 라우팅·인증·rate limit만, 도메인 로직 없음 |
| `packages/design-tokens` | 디자인 토큰 단일 원천(`src/tokens.json`, Design 소유) → `dist/tokens.css` |
| `packages/ui` | 공용 UI 컴포넌트(Phase 0: 토큰 헬퍼만) |
| `crates/domain-core` | 플랫폼 비의존 공유 커널(`UserId`, `UserScope`, `Provenance`) |
| `crates/ports` | 포트 trait(`Clock`, `KeyProvider`, `Queue`) |
| `services/identity` | `svc-identity` — Rust(axum) 서비스, Phase 0은 `/healthz`만 |
| `workers/` | Cloudflare Worker 셸(TS) + `*-wasm` crate(ADR-0011 §2.1 R3) — PoC(DEV-POC-LOCAL-02) |
| `.github/workflows/` | GitHub Actions(ADR-0014): `ci`(게이트 + 집계 `ci-ok`, PR 미리보기), `deploy-production`, `rollback-production`, `weekly-audit`, `poc` — 아래 "CI/CD" |
| `.github/actions/` | 로컬 composite 액션(`setup-pnpm`, `setup-rust`) |
| `scripts/ci/` | CI 제품과 무관한 검사 스크립트: 영역 판정, 정책 검사, SAST gate, npm 라이선스, 도구 설치(체크섬), 미리보기/배포 가드(+테스트) |
| `.github/` | PR 템플릿, CODEOWNERS, `dependabot.yml` |
| `.devcontainer/` | PC 개발 환경(Dev Container) |

## 요구 사항

Node 22(`.node-version`, `>=22.19.0 <23`), pnpm 10.34.10(`packageManager`, `+sha512` 무결성 접미사), Rust 1.100.1(`rust-toolchain.toml`).

## 명령

```bash
pnpm install --frozen-lockfile
pnpm typecheck && pnpm lint && pnpm test && pnpm build
pnpm test:e2e            # 정적 산출물 스모크 테스트(시스템 Chrome)
pnpm format              # Prettier

cargo fmt --all -- --check
cargo clippy --workspace --all-targets --locked -- -D warnings
cargo test --workspace --locked
./scripts/check-domain-deps.sh   # 도메인 crate 금지 의존성 검사
cargo deny check                 # cargo-deny 설치 시

bash scripts/check-local.sh      # push 전 로컬 검사(바뀐 영역만, CI와 같은 명령)
node scripts/ci/check-ci-policy.ts   # GitHub Actions 정책 검사(A1~A19)
actionlint                           # 워크플로 lint(scripts/ci/install-tool.sh actionlint)
```

## CI/CD (GitHub Actions, ADR-0014)

- `ci.yml`은 PR(대상 `main`)·`main` push·수동 실행에서 돈다. `changes` job이 바뀐 영역(`ts`·`rust`·`web`·`npm`·`sast`·`pgdiff`·`wasm`)을 판정하고(`scripts/ci/changed-areas.ts`), 해당 job만 실행한다. `secrets-scan`(gitleaks)은 항상 실행한다. 문서만 바뀐 PR은 `changes`·`secrets-scan`·`ci-ok`만 돈다.
- **필수 체크는 `ci-ok` 하나**: 실패·취소가 하나라도 있으면 실패, 건너뛴 job은 통과([`BRANCH_PROTECTION.md`](docs/dev/BRANCH_PROTECTION.md)).
- 보안 규칙: 최상위 `permissions: {}`, 액션 40자 SHA 고정, `persist-credentials: false`, 이벤트 값은 `env:`로만, `ubuntu-24.04`만, 시크릿은 Environment 시크릿만. `check-ci-policy.ts`가 강제한다.
- PR 미리보기: 같은 저장소 PR의 `deploy-preview` job → Environment `preview` 승인(Owner) → 별도 Worker `dokyeong-web-preview`에 `pr-<번호>` alias, Cloudflare Access 뒤 + noindex(G3·G4).
- 운영 배포: `deploy-production`(수동, `main`만) — 같은 커밋의 `ci` 성공 확인 → Environment `production` 승인 → production 재빌드(G1·G2) → 배포 → 검증. 롤백은 `rollback-production`(입력 `version_id`) 또는 CI 없이 Cloudflare 대시보드.
- 의존성 업데이트: Dependabot(주 1회, cooldown 3일·major 14일).

## 레거시

기존 Next.js 15/FastAPI 코드와 `vercel.json`은 HP-002에서 작업 트리에서 제거했다. 기준 커밋 `ddad6bbe5b17b1d70fc9426ad5c1b5e912020cfc`에서 복원할 수 있다([`docs/dev/LEGACY.md`](docs/dev/LEGACY.md)). Vercel 프로젝트 연동 해제는 Owner가 수행한다(D-003-4).
