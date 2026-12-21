# Dokyeong Homepage

Owner 포트폴리오 + 개인 Ontology 기반 비서형 플랫폼 (Zero-base 재구축 중, Phase 0).

- 운영 헌장: [`CLAUDE.md`](CLAUDE.md)
- 비전·로드맵·백로그: [`docs/pm/`](docs/pm/)
- Owner 결정 요청(Duet): [`docs/pm/DUET.md`](docs/pm/DUET.md)
- 기술 결정: [`docs/adr/`](docs/adr/) · 아키텍처: [`docs/architecture/`](docs/architecture/)
- 보안 기준: [`docs/security/BASELINE.md`](docs/security/BASELINE.md)
- 디자인 시스템: [`docs/design/`](docs/design/)
- 개발 기록: [`docs/dev/`](docs/dev/) — 스캐폴드·검증([`SCAFFOLD.md`](docs/dev/SCAFFOLD.md)), 레거시 보존([`LEGACY.md`](docs/dev/LEGACY.md)), GitLab 저장소 보호([`BRANCH_PROTECTION.md`](docs/dev/BRANCH_PROTECTION.md)), GitLab 이전·변수([`GITLAB-MIGRATION.md`](docs/dev/GITLAB-MIGRATION.md)), PC 개발 환경([`PC-SETUP.md`](docs/dev/PC-SETUP.md))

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
| `.gitlab-ci.yml` | GitLab CI/CD(ADR-0013): 검사(ts·rust·supply-chain·secrets-scan·SAST) → 빌드 → e2e → MR 미리보기·수동 운영 배포 — 아래 "CI/CD" |
| `scripts/ci/` | CI 정책 검사·SAST gate·npm 라이선스·미리보기/배포 가드 스크립트(+테스트) |
| `.gitlab/` | MR 템플릿, CODEOWNERS |
| `renovate.json5` | 의존성 자동 갱신 설정(실행 방식은 Owner 결정) |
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
node scripts/ci/check-ci-policy.ts   # .gitlab-ci.yml 정책 검사
```

## CI/CD (gitlab.com, ADR-0013)

- 파이프라인은 MR·main push·Owner 수동 실행(`web`)·주간 점검 예약에서만 만들어진다. job은 바뀐 영역(`ts`·`web`·`rust`·`npm`·`sast`)만 실행하고 `secrets-scan`(gitleaks)은 항상 실행한다. 문서만 바뀐 MR은 `secrets-scan`만 돈다.
- 단계: `check`(ts, rust, supply-chain:rust, supply-chain:npm, secrets-scan, semgrep-sast → sast:gate) → `build`(build:web:preview, build:web:production) → `e2e`(e2e:web) → `deploy`(deploy:preview, stop:preview, deploy:production:web, rollback:production) → `verify`(verify:production).
- MR 미리보기: 별도 Worker `dokyeong-web-preview`에 `mr-<IID>` alias로 업로드, Cloudflare Access 뒤 + noindex(G3·G4). 기본 수동 버튼.
- 운영 배포: main 파이프라인의 모든 게이트 통과 후 **수동 job**(Owner), G1·G2 재검사, `resource_group: production`. 롤백은 수동 `rollback:production` 또는 CI 없이 Cloudflare 대시보드.
- 배포 계열 job은 변수(`PREVIEW_DEPLOY_ENABLED`, `WEB_DEPLOY_ENABLED`)가 `true`일 때만 생성된다 — 설정 절차는 [`docs/dev/GITLAB-MIGRATION.md`](docs/dev/GITLAB-MIGRATION.md).

## 레거시

기존 Next.js 15/FastAPI 코드와 `vercel.json`은 HP-002에서 작업 트리에서 제거했다. 기준 커밋 `ddad6bbe5b17b1d70fc9426ad5c1b5e912020cfc`에서 복원할 수 있다([`docs/dev/LEGACY.md`](docs/dev/LEGACY.md)). Vercel 프로젝트 연동 해제는 Owner가 수행한다(D-003-4).
