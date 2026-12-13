# REVIEW — Run #3 수용 기준(AC) 검수

- 검수: PM agent, 2026-12-13 (CLAUDE.md §3-4)
- 대상: 세션 브랜치 `claude/tender-ramanujan-e9yruj` HEAD `60be930` (원격 동일). 브리프: [`../briefs/RUN-03.md`](../briefs/RUN-03.md) B1~B5
- 대상 커밋: `633c0e4`(ADR, HP-011) · `3c807be`(legacy 제거, HP-002) · `60be930`(스캐폴드·CI·PR 템플릿, HP-003/004/007) · `cd7c1de`·`9f83862`(디자인 시스템, HP-012) · `46c4e2b`·`c8b63cb`(Quest 에셋, HP-107/109)
- 판정 기호: 충족 / 부분 / 미충족 / 대기(외부 조건)

## 0. 결론

| 브리프 | 항목 | 판정 | 요지 |
|---|---|---|---|
| B1 | HP-011 | **부분 — Owner 확인 필요** | 내용(구조·툴체인·CSP 방식·링크·출처)은 충족. Accepted 범위가 브리프보다 넓다(ADR-0003/0004 원칙부 Accepted, ADR-0007 §3.1 Accepted인데 D-016은 Queued) |
| B2 | HP-002 | **충족** | 기준 SHA `ddad6bb` 기록, 레거시 경로 0, 제거 커밋 분리. `legacy-v0` 태그는 Owner 선택(D-020) |
| B2 | HP-003 | **충족** | PM 재실행: typecheck/lint/test/build/e2e/cargo fmt·clippy·test/도메인 의존성 검사 모두 exit 0 |
| B3 | HP-004 | **부분** | SHA 고정·최소 권한 충족. `deploy.yml`의 `secrets.` 참조 3건(AC1 문구 위반, 보안 통제 위반은 아님), 원격 CI 실행 0건(AC5 대기) |
| B3 | HP-007 | **충족** | PR 템플릿 5항목+HP-ID, CODEOWNERS 오류 0(`gh api`), 브랜치 보호 문서 (a)~(d) |
| B4 | HP-012 | **부분 — 재작업 1건** | 토큰·대비 178쌍·컴포넌트 15종·CHANGELOG 충족. CONCEPT §10.2 본문에 "실사 인물 사진"·"라이선스 스톡" 문구 잔존(AC5) |
| B5 | HP-107 | **부분** | 출처·캐릭터 규칙·대체 텍스트·스크림 대비 충족. 규격(와이드 2560px·모바일 세로 크롭·마스터 1024px)·단일 명령 재현·해시 2회 일치 근거 미흡 |
| B5 | HP-109 | **충족** | `docs/design/assets/quest/PROVENANCE.md`(경로는 브리프의 `assets/` 직하와 다름 — 허용) |

보안 체크 판정: 반려 대상 없음. `deploy.yml`의 시크릿 참조는 `push: main`·`workflow_dispatch` 전용, 저장소 변수 게이트(`vars.CLOUDFLARE_DEPLOY_ENABLED`)·`environment: production`이 걸려 있어 포크 PR 노출 경로가 없다(BASELINE §3 위반 아님). 단, 브리프가 요구한 "별도 커밋" 조건을 어겼고 C3-1(시크릿 참조 0건)과 충돌하므로 Architect 판단 대상으로 둔다.

## 1. PM 재실행 결과 (2026-12-13, 이 환경)

| 명령 | 결과 |
|---|---|
| `pnpm install --frozen-lockfile --offline` | exit 0, "Already up to date" (pnpm 10.28.0) |
| `pnpm -r typecheck` | exit 0 |
| `pnpm -r lint` | exit 0, 경고 1건(`packages/design-tokens/src/contrast-check.mjs:39` 미사용 변수 `hex`) |
| `pnpm -r test` | exit 0 — ui 3/3, web 4/4, design-tokens 7/7 + "178 pairs checked, 0 failed, 0 integrity errors", gateway 4/4 |
| `pnpm build` | exit 0 — `apps/web/out/{index.html,404.html,_headers}`, `packages/design-tokens/dist/tokens.css`(instrument light/dark·quest 선택자 존재) |
| `pnpm test:e2e` | exit 0 — Playwright 2/2 (CSP 하 홈 렌더·외부 요청 0, 커스텀 404) |
| `cargo fmt --all -- --check` / `cargo clippy --workspace --all-targets --locked -- -D warnings` | exit 0 / exit 0 |
| `cargo test --workspace --locked` | exit 0 — 8 + 3 + 3 통과 |
| `./scripts/check-domain-deps.sh` | exit 0 — domain-core 2 crates, ports 3 crates, 금지 crate 0 |
| `grep -rn "use server" apps packages`(node_modules 제외) | 0건 |
| `gh api repos/…/codeowners/errors?ref=<세션 브랜치>` | `{"errors":[]}` |
| `gh api repos/…/actions/runs` | `total_count: 0` — 워크플로 실행 이력 없음 |
| 상대 링크 검사(`docs/**/*.md`, README, CLAUDE.md 43개 파일, Python 스크립트) | 깨진 링크 0 |
| `cargo deny` · `cargo audit` · `gitleaks` · `actionlint` | **PM 환경에 미설치 → 재현 불가**. dev 기록(`docs/dev/SCAFFOLD.md` §3: 모두 PASS)을 근거로 채택 |

## 2. B1 — HP-011 ADR 정리

| AC | 판정 | 근거 | 후속 조치 |
|---|---|---|---|
| 1 상태·일자·Duet ID, Accepted 범위 | **부분** | 0002~0011 상단에 상태·일자·관련 Duet 있음. Proposed 부분에 미결 사유(D-006/D-007 등) 표기. 다만 (a) 브리프 범위 3은 "ADR-0003·0004는 Proposed 유지"였으나 원칙부(§1~§4 / §1)를 D-001a(v3) 근거로 Accepted 처리, (b) ADR-0007 §3.1 정적 export를 "D-001f 균형 원칙 전체 동의" 근거로 Accepted 처리했으나 같은 사안이 DUET D-016(Queued)으로 Owner 확인 대기 | Owner가 Accepted 범위를 확인(D-016 답변과 함께). 확인 전까지 dev는 ADR-0003/0004 Accepted 부분에 의존하는 구현을 하지 않는다(Phase 2 이전이라 현재 영향 없음) |
| 2 "재검토 중" 배너 제거, Superseded 이력 | 충족 | `grep -n 재검토 docs/adr/*.md` → 0006 §6 "재검토 조건" 제목만. 0002 §이력 표(v2 React Router+Hono, v3 Java, AP-001 Go)에 **Superseded**, 0006 이력에 개정 1 Superseded | — |
| 3 저장소 구조·툴체인 ADR 수준 | 충족 | ADR-0011 §2 디렉터리 트리·의존 방향, §3 명명 규칙·Node/pnpm/Rust 고정 방법, §4 허용 의존성(버전·라이선스·조회 2026-12-12·출처 registry), §5 금지 crate 목록 | 버전 고정값(§3~§6)은 Proposed — Owner 확인 시 함께 |
| 4 Phase 1 웹 실행 방식 비교·CSP·DUET 문안 | 충족 | ADR-0007 §3.1 비교 표(보안·공급망·운영·성능·기능·되돌리기), §3.2 해시 CSP + `_headers`/Worker 대체·meta 단독 금지. DUET 문안은 `docs/architecture/briefs/RUN-03-constraints.md` "DUET 등록용 문안" → D-016·D-017로 등록됨 | — |
| 5 ADR 상호 링크 무결 | 충족(PM 재검증) | 위 §1 링크 검사 깨진 링크 0. 커밋 `633c0e4` 메시지에는 검사 결과 기록이 없음 → 이 문서와 RUNLOG로 대체 기록 | — |
| 6 버전·한도 수치에 조회 일자·출처, 미확인은 "확인 필요" | 충족(표본) | ADR-0011 §3·§4(조회 2026-12-12, static.rust-lang.org·nodejs.org·npm·crates.io), §8 확인 필요 4건, ADR-0009 Tauri "조회 2.13.0", ADR-0007 `_headers` 한도 "확인 필요". 전수 대조는 하지 않음 | — |

보안 체크(SEC-01/02/03/05/20): SEC-05 문구가 BASELINE v0.2에서 "정적 export는 빌드 타임 해시"로 개정됨, SEC-20은 ADR-0011 §2 의존 방향 + §5 CI 검사로 반영 → 충족.

## 3. B2 — HP-002 Legacy 정리

| AC | 판정 | 근거 | 후속 조치 |
|---|---|---|---|
| 1 기준 커밋 보존·복원 가능 | 충족(SHA 대체) | `git tag -l` 결과 없음(세션 태그 생성 금지 지시). 기준 SHA `ddad6bbe5b17b1d70fc9426ad5c1b5e912020cfc`가 `docs/dev/LEGACY.md`·README·커밋 `3c807be` 본문·이번 RUNLOG에 기록. `git diff --stat ddad6bb 9f83862 -- <레거시 경로>` 출력 없음 → 제거 직전 커밋(`9f83862`)과 레거시 내용 동일 | `legacy-v0` 태그 생성 여부 Owner 결정(D-020-3) |
| 2 레거시 경로 0, Vercel 해제는 Owner 표기 | 충족 | 브리프 목록 13개 경로 `[ -e ]` 검사 0건, `git ls-files`에 `backend/ frontend/ src/ public/ types/` 0건. README 49행·LEGACY.md에 "Vercel 프로젝트 연동 해제는 Owner 수행(D-003-4)" | Vercel 해제(D-020-2) |
| 3 제거 커밋과 스캐폴드 커밋 분리 | 충족 | `3c807be`(삭제 + LEGACY.md만) / `60be930`(스캐폴드) | — |

## 4. B2 — HP-003 모노레포 스캐폴드

| AC | 판정 | 근거 | 후속 조치 |
|---|---|---|---|
| 1 frozen-lockfile 설치, lockfile 커밋, 버전 고정 | 충족 | §1 설치 exit 0. `pnpm-lock.yaml`·`Cargo.lock` 추적됨. `package.json` `packageManager: pnpm@10.28.0`, `engines.node >=22.19.0 <23`·`pnpm >=10.28.0 <11`, `.node-version` 22.23.5, `rust-toolchain.toml` `channel = "1.97.0"` | `+sha512` 무결성 접미사 미적용(SCAFFOLD §7) — 툴체인 상향 시 검토(HP-016) |
| 2 typecheck/lint/test exit 0, strict | 충족 | §1 재실행 결과. `tsconfig.base.json:7 "strict": true` | lint 경고 1건 정리(HP-012 후속) |
| 3 정적 build + Playwright 스모크, Server Actions 0 | 충족 | §1 `pnpm build`·`pnpm test:e2e` 2/2. `"use server"` 0건 | — |
| 4 `/healthz` 200 JSON 테스트, wrangler 설정에 자격 증명 없음 | 충족 | gateway 테스트 4/4. `apps/gateway/wrangler.toml`에 `account_id`·토큰 값 없음(주석으로 정책만 기술), `workers_dev = false` | — |
| 5 cargo fmt/clippy/test, 도메인 crate 금지 의존성 없음 | 충족 | §1. `scripts/check-domain-deps.sh` = `cargo tree -e normal` 기반, 금지 crate 0 | — |
| 6 토큰 → CSS 생성 + 테스트, `.gitignore` | 충족 | design-tokens 7/7, `dist/tokens.css` 생성. `.gitignore`에 `node_modules/`·`target/`·`.next/`·`out/`·`.wrangler/`·`.env*` 모두 있음 | `tokens.ts` 생성기(HP-014) |

보안 체크: SEC-01 gitleaks 8.30.1 PASS(dev 기록), SEC-02 lockfile + SCAFFOLD §4 의존성 표(사유·대안) + `pnpm audit` 0건(dev 기록), SEC-05 외부 요청 0(e2e), SEC-20 도메인 의존성 검사 → 충족. 의존성 차이(eslint-config-next 대신 `@next/eslint-plugin-next`, dev 의존 `tower`)는 사유 기록됨.

## 5. B3 — HP-004 CI 품질·보안 게이트

| AC | 판정 | 근거 | 후속 조치 |
|---|---|---|---|
| 1 최소 권한, `pull_request_target` 0, 시크릿 참조 0 | **부분** | 3개 워크플로 최상위 `permissions: contents: read`, CodeQL job만 `security-events: write`. `pull_request_target` 0건. `ci.yml`·`codeql.yml` `secrets.` 0건. **`deploy.yml` 31·57·58행 `secrets.CLOUDFLARE_*` 3건** — 브리프 제외 조항("배포 초안은 별도 커밋, 변수/시크릿 없으면 어떤 단계도 실행 안 됨") 중 inert 조건은 충족, 별도 커밋 조건은 미충족(`60be930`에 포함) | Architect 판단(C3-1 충돌): `deploy.yml`을 HP-005 PR로 분리하거나 AC 문구를 "배포 워크플로 제외"로 개정. HP-019 |
| 2 서드파티 Action 전체 SHA 고정 + 태그 주석 | 충족 | `grep uses:` 15건 전부 40자 SHA + `# vX.Y.Z` 주석(checkout v7.0.1, pnpm/action-setup v6.1.1, setup-node v7.2.0, cargo-deny-action v2.1.5, dependency-review v5.0.1, codeql-action v4.39.6) | cargo-deny-action 내부 Docker 이미지 다이제스트 미고정(SCAFFOLD §7) — HP-019에서 확인 |
| 3 actionlint/YAML 검증, job 명령 로컬 동일 순서 실행 | 충족 | dev 기록: actionlint 1.7.12 3개 워크플로 PASS. PM 재실행: ts job 순서(install→typecheck→lint→test→build→e2e→use server)와 rust job 순서(fmt→clippy→test→도메인 검사) exit 0. `format:check`는 PM 미실행 | — |
| 4 cargo deny·gitleaks 로컬, gitleaks 라이선스 | 충족(dev 기록) | SCAFFOLD §3: `cargo deny check` PASS, gitleaks(이력+작업 트리) no leaks, 릴리스 tarball sha256 검증. gitleaks는 Action 대신 바이너리 실행 → 조직 저장소 라이선스 요건 회피. PM 환경에서는 도구 미설치로 재현 불가 | — |
| 5 push 후 `gh api`로 실행 결과 기록 | **대기** | `actions/runs` `total_count: 0`. `ci.yml` 트리거가 `pull_request`·`push: main`·`workflow_dispatch`이므로 세션 브랜치 push로는 실행되지 않음 | Owner가 PR 생성을 요청하면 첫 실행 결과(특히 `codeql (rust)` 지원 여부, 비공개 저장소의 GHAS 요건) 확인 — HP-019 |

## 6. B3 — HP-007 PR 거버넌스

| AC | 판정 | 근거 | 후속 조치 |
|---|---|---|---|
| 1 PR 템플릿 5항목 + HP-ID | 충족 | `.github/pull_request_template.md`: 목적(백로그 ID `HP-` 입력란)·변경 요약·테스트 근거·보안 영향·Owner 확인 필요 + 후속 제안 | — |
| 2 CODEOWNERS `*` → Owner, 문법 오류 없음 | 충족 | `* @Dokyeong86`(원격 저장소 소유 계정과 일치), `codeowners/errors` → `[]` | — |
| 3 브랜치 보호 문서 (a)~(d) | 충족 | `docs/dev/BRANCH_PROTECTION.md`: PR 필수, 필수 체크 7개(`ts`·`rust`·`supply-chain`·`secrets-scan`·`dependency-review`·`codeql (javascript-typescript)`·`codeql (rust)` — `ci.yml`/`codeql.yml` job 이름과 일치), Block force pushes·Restrict deletions, §2 본인 PR 승인 불가 문제와 대안 A/B/C. 위치가 브리프의 `docs/security/`가 아닌 `docs/dev/`(동시 편집 규칙 사유 기록) | 위치 이동은 Architect 재량. Owner 설정 수행(D-020-1, D-020-4) |

## 7. B4 — HP-012 디자인 시스템 v1

| AC | 판정 | 근거 | 후속 조치 |
|---|---|---|---|
| 1 토큰 JSON 단일 원천 3테마, 하드코딩 예외 목록, 생성기로 CSS 생성 | 충족 | `packages/design-tokens/src/tokens.json`(DTCG 2025.10), 테마 `instrument.light/dark`·`quest.dark`. 예외 목록 `GOVERNANCE.md` §4. PM 빌드에서 `dist/tokens.css`에 세 테마 선택자 확인(SCAFFOLD: 건너뛴 토큰 0) | `CHANGELOG.md` Known gaps의 "CSS 변수 생성 확인: B2 생성기 완료 대기"가 낡음 → 갱신 |
| 2 대비비 표, 기준 충족, 미충족은 사용 금지 | 충족 | `ACCESSIBILITY.md`: 텍스트 141·UI 경계 33·스크림 4 = 178쌍 PASS(최저 4.67 / 3.01), §3 사용 금지 목록. `pnpm -r test`에서 스크립트 재실행 0 failed | — |
| 3 컴포넌트 10종 이상, 변형·상태·키보드·ARIA·토큰·reduced-motion | 충족(위치 상이) | `docs/design/system/COMPONENTS.md` 15종. 행 수: 키보드·ARIA·토큰·reduced-motion 각 15, 변형·상태 각 14(Provenance Tick·Access Receipt 등 고유 형식 1건). 브리프의 `docs/design/components/<name>.md` 개별 파일 대신 단일 문서 + `components/README.md` 안내 | 개별 파일 분리는 GOVERNANCE 기준에 위임(필수 아님) |
| 4 QuickViewToggle(상단 고정·1클릭·콘텐츠 동일), QuestHUD 텍스트 노출 | 충족 | COMPONENTS §14 "상단 고정 · 한 번의 클릭 · 콘텐츠 동일" 명시, Link 요소. §15 역할·연락 HTML 텍스트(이미지·캔버스 안 텍스트 금지), `role="progressbar"` | — |
| 5 CONCEPT §10.2가 D-012와 일치, 실사 인물·라이선스 스톡 문구 없음 | **부분(재작업)** | `docs/design/CONCEPT.md` 136행에 "최신 기준은 QUEST.md, §10.2는 결정 경위 기록" 배너 추가. 그러나 145행 "Owner 인물 사진", 154행 "Owner 인물 — 촬영(권장)", 156행 "라이선스 스톡" 잔존 → AC의 `grep` 조건 미충족 | design: §10.2 표를 D-012 기준으로 갱신하거나 구 문구를 "Superseded(D-012)" 취소선·이력 표로 이동. 1회 재작업 |
| 6 CHANGELOG v1.0.0 + v0 대비 변경 | 충족 | `docs/design/system/CHANGELOG.md` [1.0.0] Added/Changed(v0 대비 표 10행)/Removed/Known gaps | — |

보안 체크(SEC-05 정합): README §1 "서체 전부 자체 호스팅(외부 폰트 CDN 0건)" → 충족.
Design System 아티팩트: 이번 런에서 미작성(브리프상 "가능할 때만") → 후속 HP-013.

## 8. B5 — HP-107 Quest 에셋 v1 (+HP-109)

| AC | 판정 | 근거 | 후속 조치 |
|---|---|---|---|
| 1 원작 복제 이미지 미사용, 퍼블릭 도메인 "확인 필요" | 충족 | `PROVENANCE.md` 3행 "외부 이미지·사진·원작 복제본 사용 안 함", 15행 "퍼블릭 도메인으로 판단 — **확인 필요**", "사진 복제본은 사용하지 않음". `src/*.html`에서 `http`/CDN 참조 0건(grep). 표기 "반 고흐 「별이 빛나는 밤」(1889) 생성형 오마주" | — |
| 2 단일 명령 재현, 2회 해시 일치, lockfile 고정·CDN 0 | **부분** | 재현 절차는 `PROVENANCE.md` §3에 있으나 **다단계 수동 명령**(임시 폴더 `npm i three@0.187.0` — 버전은 고정, lockfile 아님). 시드 1889 고정, §2·§6에 SHA-256 기록. 2회 실행 해시 일치(또는 허용치) 기록 없음. 소스 위치가 ADR-0011 §2의 `tools/render/quest/`가 아닌 `docs/design/assets/quest/src/` | HP-018: 렌더 소스를 `tools/render/quest`(pnpm workspace, lockfile)로 이동, `pnpm render:quest` 단일 명령, 2회 해시 비교 기록 |
| 3 규격·포맷·용량 | **부분** | 실측(WebP 헤더): 키 아트 와이드 2400×1350(기준 ≥ 2560 미달), **모바일 세로 크롭 ≥ 1080×1920 없음**, 초상 800×1000 WebP(마스터 1024×1280 PNG는 미커밋 — 기준 ≥ 1024×1024는 웹 파일 기준 미달). WebP 있음, AVIF 없음(Chromium canvas 미지원 사유 기록). 용량: 초상 34.0~47.0 KB(≤150 충족), 키 아트 `starry-1440` 229.3 KB·`starry-1920` 291.6 KB 충족, `starry-2400` 441.2 KB·`starry.webp` 707.3 KB 초과(사유 기록) | HP-018: 모바일 세로 크롭, 와이드 ≥2560 또는 AC 조정(Owner/Design 합의), 마스터 PNG 보관 위치 결정, AVIF 파이프라인 |
| 4 캐릭터 공통 규칙, 라벨, 상업 캐릭터 비모사 | 충족 | `QUEST.md` 86·90행(조명·카메라·재질 단일 표, "AI 에이전트 캐릭터" + 역할명 상시 표시), `PROVENANCE.md` §3 소스 표(조명 색·FOV 26°·재질 파라미터), §4 "기존 게임·브랜드 캐릭터 모방 금지" 점검 | 캐릭터 구성은 D-014 Owner 확인 대기 |
| 5 한국어 대체 텍스트, 스크림 대비 ≥ 4.5 실측 | 충족 | `QUEST.md` §5 "대체 텍스트 초안" 표. `ACCESSIBILITY.md` 128~131행 최악 조건(#FFFFFF 위 α0.8) 4.61~9.89, 142행 실제 `starry.webp` 실측(`9f83862`) 후 텍스트 열 α ≥ 0.80 규칙 | — |
| 6 미리보기 PNG 시트 1장 + RUNLOG 경로 | 부분 | `preview/characters-sheet.jpg`(2000×500)·`preview/keyart-preview.jpg`(1200×675) 2장(JPG, 단일 시트 아님). 경로는 DUET D-014에 기록, RUNLOG에는 이번 검수에서 기록 | 다음 렌더 시 단일 시트로 통합(HP-018, 경미) |

보안 체크: SEC-02 three.js 0.187.0 사유는 ADR-0011 §4(`tools/render/quest` 한정)에 있으나 lockfile 미편입(AC2와 동일 후속), SEC-05 런타임 외부 CDN 0(웹에는 WebP 정적 파일만, ADR-0010 §1-3), BASELINE §3 → 반려 사유 없음.

HP-109: `PROVENANCE.md`에 생성 방식·시드·도구 버전(three.js 0.187.0, @fontsource 5.3.1)·외부 소스 유무·퍼블릭 도메인 판단(확인 필요)·SHA-256 → 충족.

## 9. 후속 항목 (BACKLOG 등록)

| ID | 내용 | 담당 | 우선 |
|---|---|---|---|
| HP-012 재작업 | CONCEPT §10.2 D-012 정합, CHANGELOG Known gaps 갱신, `contrast-check.mjs` lint 경고 정리 | design | P0 |
| HP-013 | Design System 시각 레퍼런스 아티팩트(토큰·컴포넌트 상태 한 장 보기, 정적 HTML) | design | P2 |
| HP-014 | `tokens.ts` 생성기(design-tokens README §4 계약) | dev | P1 |
| HP-015 | cargo-audit 보조 실행(ADR-0011 §6, C3-6) | dev | P2 |
| HP-016 | HP-005 전 툴체인 상향(Rust 최신 stable, pnpm 10 라인 최신, `packageManager` 무결성 접미사) | dev | P1 |
| HP-017 | `packages/ui` 컴포넌트 접근성 자동 테스트(키보드·ARIA·reduced-motion, ACCESSIBILITY §7) | dev + design | P1 |
| HP-018 | Quest 에셋 v1.1: 렌더 소스 `tools/render/quest` 이전·lockfile·단일 명령·2회 해시 비교, 모바일 세로 크롭, 와이드 해상도, 마스터 보관, AVIF 파이프라인, 단일 미리보기 시트 | design + dev | P1 |
| HP-019 | CI 첫 실행 검증 + `deploy.yml` 처리(C3-1), CodeQL Rust·GHAS 요건, cargo-deny-action 이미지 고정 확인 | dev + architect | P0 |
