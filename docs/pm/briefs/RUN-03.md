# RUN-03 작업 브리프 (2026-12-12)

> 작성: PM agent. 근거 결정: D-001a~f(스택·언어·플랫폼), D-011(두 세계), D-012(이미지 원천), D-013(세션 연속 자율 실행).
> 실행 모드(D-013): 이번 세션은 연속 자율 실행이며 모든 산출물은 세션 브랜치(`claude/tender-ramanujan-e9yruj`)에 커밋한다. Owner 요청 전에는 PR을 만들지 않으므로 PR 본문 대신 **커밋 메시지 + RUNLOG**에 근거를 남긴다. 머지는 Owner만.
> 각 dev 브리프의 "Architect 기술 제약"은 architect가 `docs/architecture/briefs/RUN-03-constraints.md`에 작성한다(architect는 `docs/pm/**` 쓰기 금지이므로 별도 파일, CLAUDE.md §3-2). 해당 섹션이 없는 상태로 dev가 착수하지 않는다. 단, B2의 HP-002(legacy 제거)는 기술 제약과 무관하므로 먼저 착수 가능.

## 0. 요약

| 브리프 | 항목 | 담당 | 선행 | 산출물 위치(요지) |
|---|---|---|---|---|
| B1 | HP-011 ADR 정리 | architect | — | `docs/adr/`, `docs/architecture/` |
| B2 | HP-002 + HP-003 legacy 정리·모노레포 스캐폴드 | dev | B1의 기술 제약 섹션(HP-003만) | 저장소 루트, `apps/`, `packages/`, `services/`, `crates/` |
| B3 | HP-004 + HP-007 CI 보안 게이트·PR 거버넌스 | dev | B2(HP-003) | `.github/`, `deny.toml`, `docs/security/` |
| B4 | HP-012 디자인 시스템 v1 | design | B2(토큰 패키지 경로) — 문서 부분은 선행 없음 | `docs/design/system/`, `docs/design/components/`, `packages/design-tokens/` |
| B5 | HP-107(+HP-109) Quest 에셋 v1 | design + orchestrator(렌더) | 없음(D-014는 기본안으로 진행) | `docs/design/assets/`, `tools/render/`(또는 architect 지정 경로) |

권장 순서: **B1 ∥ B2(HP-002) ∥ B5 → B2(HP-003) → B3 ∥ B4**.
공통 정지 조건: 신규 유료 리소스·외부 서비스 가입·Cloudflare 자격 증명·새 3rd-party scope가 필요하면 그 지점에서 중단하고 RUNLOG/DUET에 보고한다(CLAUDE.md §3).

---

### HP-011 AP-002 확정 반영 ADR 정리 (B1)
- 담당: architect
- 배경/목적: D-001a~f로 스택 방향(v3), 마이크로서비스, Cloudflare 우선, L1 하이브리드, 균형 원칙, 언어 구성(Rust + TypeScript)이 Owner 결정으로 확정되었다. 그러나 ADR-0002·0006은 "Proposed/재검토 중" 상태로 남아 있고, dev 지침(`.claude/agents/dev.md`)은 Proposed ADR에 의존하는 작업을 금지한다. 스캐폴딩(B2)이 의존할 **Accepted 근거**와 **구체적 기술 제약**을 만드는 것이 목적이다.
- 범위
  - 포함
    1. ADR-0002(애플리케이션 스택) 개정: Rust(백엔드) + TypeScript(웹 UI·Cloudflare 연결 계층), Next.js(UI + BFF, 도메인 로직·DB 자격 증명 없음), pnpm workspace + Cargo workspace.
    2. ADR-0006(서버 경계) 개정: Next.js 기준으로 재작성(도메인 변경은 백엔드 API로 일원화, Server Actions로 도메인 변경 금지 등 v3 원칙).
    3. ADR-0003(데이터)·ADR-0004(인증·토큰 보안): AP-002 방향 반영해 개정하되 **D-006·D-007 미결이므로 Proposed 유지**, 미결 지점을 Duet ID로 표시.
    4. 신규 ADR: 언어 구성(D-001f), 실행 플랫폼 Cloudflare 우선 + 포트&어댑터 + AWS 이전 트리거(D-001c·e), 로컬 연산 L1 하이브리드(D-001d), **저장소 구조·툴체인**(디렉터리 배치, 버전 고정 방식, 신규 의존성 승인 규칙, 공급망 도구).
    5. **Phase 1 웹 실행 방식** 결정 초안: 정적 export(`output: 'export'`) 산출물을 Cloudflare 정적 자산으로 서빙하는 방식 vs OpenNext 어댑터 — Phase 1 정적 포트폴리오(AP-002 §3.2) 기준 권고 및 SEC-05(CSP nonce)와의 관계(정적 HTML은 요청별 nonce 불가 → 해시 기반 CSP 또는 엣지 헤더 주입).
    6. B2·B3 브리프의 **"Architect 기술 제약"** 작성: `docs/architecture/briefs/RUN-03-constraints.md`(B2·B3 섹션 분리).
  - 제외: HP-108(3D/WebGL ADR — 별도), D-006/D-007 결정 자체, AWS 이전 ADR, 배포 자격 증명 관련 설정.
- 수용 기준(AC)
  1. 각 ADR 상단에 상태·일자·근거 Duet ID가 있다. **Accepted는 Owner 결정(D-001a~f)으로 직접 뒷받침되는 항목에만** 쓰이고, 그 외(예: 구체 crate·라이브러리 선택, D-006/D-007 관련)는 Proposed로 남아 있으며 미결 사유가 적혀 있다.
  2. ADR-0002·0006의 "재검토 중" 배너가 제거되었거나 개정 결과로 대체되었고, React Router/Hono 단일 Worker 권고 등 폐기된 내용은 "대체됨(Superseded)" 표기와 함께 이력으로만 남는다.
  3. 저장소 구조·툴체인 ADR에 B2가 그대로 따를 수 있는 수준의 내용이 있다: 디렉터리 트리, 패키지/crate 명명 규칙, Node 22·pnpm 10.28·Rust 1.97 고정 방법(`packageManager`, `engines`, `rust-toolchain.toml`), 초기 허용 의존성 목록(버전·조회 일자·출처), 도메인 crate의 금지 의존성 목록(예: tokio, axum, worker, sqlx).
  4. Phase 1 웹 실행 방식 결정 초안에 선택지 비교 표(보안·공급망 규모·운영 복잡도·되돌리기 난이도)와 CSP 적용 방식이 있고, Owner 결정이 필요한 부분은 DUET 등록용 문안(결론 먼저, 한 줄 답변 가능)으로 정리되어 있다.
  5. `docs/` 내 ADR 상호 링크에 깨진 링크가 없다(`grep`으로 참조 파일 존재 확인 결과를 RUNLOG/커밋 메시지에 기록).
  6. 모든 버전·한도 수치에 조회 일자·출처가 있고, 확인하지 못한 항목은 "확인 필요"로 표기되어 있다.
- 보안 체크: SEC-01, SEC-02, SEC-03, SEC-05(정적 export 하 CSP 방식), SEC-20(포트&어댑터·테넌트 격리 원칙이 저장소 구조에 반영되는지)
- 산출물: `docs/adr/0002`·`0003`·`0004`·`0006` 개정, 신규 `docs/adr/0007~`(번호는 architect 지정), `docs/architecture/briefs/RUN-03-constraints.md`, 필요 시 DUET 등록용 문안(PM이 등록).

---

### HP-002 + HP-003 Legacy 정리 · 모노레포 스캐폴드 (B2)
- 담당: dev
- 배경/목적: D-001 해소로 차단이 풀렸다. 현 저장소는 Next.js 15(루트·`frontend/` 중복) + FastAPI(`backend/`) + `vercel.json`으로, 확정 구조(AP-002 §2.3·§3.4)와 다르다. Phase 0 종료 기준(ROADMAP)의 전제인 빌드·테스트 가능한 모노레포를 만든다. 관련: AP-002, ADR-0002/0006(B1 개정본), 저장소 구조·툴체인 ADR(B1).
- 범위
  - 포함 (HP-002)
    - 제거 전 기준 커밋을 `legacy-v0` 태그로 표시(로컬 태그; 원격 태그 push가 세션 권한으로 불가하면 SHA 기록만으로 대체하고 RUNLOG에 표시).
    - 루트 레거시 파일 제거: `backend/`, `frontend/`, `src/`, `public/`, `types/`, `next.config.ts`, `next-env.d.ts`, `package.json`, `package-lock.json`, `postcss.config.mjs`, `eslint.config.mjs`, `tsconfig.json`, `vercel.json`. (`docs/`, `.claude/`, `CLAUDE.md`, `README.md`, `.gitignore`는 유지·갱신)
  - 포함 (HP-003)
    - pnpm workspace: `apps/web`(Next.js, Phase 1 정적 포트폴리오용 최소 홈 1장), `apps/gateway`(TypeScript Cloudflare Worker, `GET /healthz`만), `packages/design-tokens`(JSON 단일 원천 → CSS 변수 생성기), `packages/ui`(빈 컴포넌트 패키지 + 토큰 소비 예시 1개).
    - Cargo workspace: `crates/*`(플랫폼 비의존 도메인 crate 최소 1개), `services/*`(서비스 바이너리 최소 1개, 헬스 체크), 포트&어댑터 구조(AP-002 §2.3) — 실제 이름은 B1 기술 제약을 따른다.
    - 공통: TS strict 공통 설정, lint/format(TS·Rust), 단위 테스트 러너, Playwright 스모크 테스트 1개, 루트 README(구조·명령어), `.gitignore` 갱신.
  - 제외: 실제 포트폴리오 콘텐츠·디자인(HP-102/103), 보안 헤더(HP-006), 배포·Cloudflare 계정 연결(HP-005), DB·인증·Protobuf 계약 코드(Phase 2+), 디자인 토큰 실제 값(B4가 공급 — 생성기 테스트는 샘플 토큰으로).
- 수용 기준(AC)
  - HP-002
    1. `git tag -l legacy-v0`(또는 RUNLOG의 기준 SHA)가 제거 직전 커밋을 가리키며, 해당 커밋에서 레거시 코드 전체를 복원할 수 있다.
    2. 작업 트리에 위 레거시 경로가 하나도 남아 있지 않다(`ls` 결과로 확인). `vercel.json` 제거 사실과 "Vercel 프로젝트 연동 해제는 Owner 수행(D-003-4)"이 README 또는 커밋 메시지에 적혀 있다.
    3. 제거 커밋은 스캐폴드 커밋과 분리되어 있다(되돌리기 용이).
  - HP-003
    1. 깨끗한 체크아웃에서 `pnpm install --frozen-lockfile`이 성공하고, `pnpm-lock.yaml`·`Cargo.lock`이 커밋되어 있다. Node 22·pnpm 10.28·Rust 1.97이 `engines`/`packageManager`/`rust-toolchain.toml`로 고정되어 있다.
    2. 루트에서 `pnpm -r typecheck`, `pnpm -r lint`, `pnpm -r test`가 모두 종료 코드 0이며, 공통 tsconfig에 `"strict": true`가 있다.
    3. `pnpm --filter web build`가 정적 산출물을 만들고, Playwright 스모크 테스트가 그 산출물을 로컬 서빙해 `<html lang="ko">`, 페이지 제목, `h1` 존재, 콘솔 에러 0건, **외부 출처 요청 0건**(모든 요청이 동일 출처)을 확인하고 통과한다. Server Actions(`"use server"`)는 0건이다(`grep` 확인).
    4. `apps/gateway`의 `GET /healthz`가 200과 JSON 본문을 반환함을 단위 테스트가 확인한다. Wrangler 설정 파일에 `account_id`·토큰·시크릿 값이 없다.
    5. `cargo fmt --all --check`, `cargo clippy --workspace --all-targets -- -D warnings`, `cargo test --workspace`가 모두 종료 코드 0이다. 도메인 crate의 `cargo tree -p <domain-crate> -e normal` 출력에 B1 금지 목록(tokio·axum·worker·sqlx 등)이 없다.
    6. `packages/design-tokens`가 JSON 샘플 토큰에서 CSS 변수 파일을 생성하고, 생성 결과를 검증하는 테스트가 통과한다. `.gitignore`가 `node_modules/`, `target/`, `.next/`, `out/`, `.wrangler/`, `.env*`를 포함한다.
- 보안 체크: SEC-01(시크릿 없음 — 커밋 전 `gitleaks` 또는 동등 검사, 불가 시 수동 `grep` 결과 기록), SEC-02(lockfile 커밋, 신규 의존성 사유·대안·유지보수 상태를 커밋 메시지 또는 README 의존성 표에 기록, `pnpm audit --prod` high/critical 0건 또는 예외 사유 기록), SEC-05(외부 CDN·런타임 요청 0건은 AC3로 검증; 헤더 자체는 HP-006), SEC-20(포트&어댑터 경계 — AC5의 `cargo tree` 검사)
- 산출물: 세션 브랜치 커밋 2개 이상(`chore: remove legacy app (HP-002)`, `feat: monorepo scaffold (HP-003)` 등 Conventional Commits), 각 명령 실행 출력 요약(RUNLOG 또는 커밋 본문), Playwright 스모크 결과.
- Architect 기술 제약: `docs/architecture/briefs/RUN-03-constraints.md` 해당 섹션(B1 산출물)

---

### HP-004 + HP-007 CI 품질·보안 게이트 · PR 거버넌스 (B3)
- 담당: dev
- 배경/목적: BASELINE Phase 0 통제(SEC-01~04)를 자동화하고, 에이전트 산출물이 Owner 검토 전에 기계적 검증을 거치도록 한다. 자율 실행(D-013)으로 커밋량이 늘어나므로 품질 게이트를 조기에 둔다. 관련: BASELINE §2·§3, ADR-0005(Proposed — 운영 방식만 해당, 이 작업과 무관).
- 범위
  - 포함 (HP-004)
    - `.github/workflows/ci.yml`: TS 작업(install → typecheck → lint → test → web build → Playwright 스모크), Rust 작업(fmt → clippy → test → `cargo-deny check`), 시크릿 스캔(gitleaks), `pull_request`에서 dependency review.
    - `.github/workflows/codeql.yml`: JavaScript/TypeScript 분석(Rust 분석 지원 상태는 **확인 필요** — 지원되면 포함, 아니면 사유 기록).
    - `deny.toml`(라이선스 허용 목록·RustSec advisories·출처 제한), `.github/dependabot.yml`(npm·cargo·github-actions, 주 1회).
  - 포함 (HP-007)
    - `.github/pull_request_template.md`(CLAUDE.md §6: 목적 / 변경 요약 / 테스트 근거 / 보안 영향 / Owner 확인 필요 + 백로그 ID).
    - `.github/CODEOWNERS`(전체 경로 Owner 계정).
    - 브랜치 보호 설정 절차 문서(`docs/security/` 하위, Owner가 GitHub 설정 화면에서 수행할 단계와 필수 체크 이름 목록).
  - 제외: 배포 워크플로(HP-005, D-003 대기 — 초안이 필요하면 별도 커밋으로, 저장소 변수/시크릿이 없으면 **어떤 단계도 실행되지 않는** 형태만 허용), GitHub 설정 변경 자체(Owner 수행), Claude Code Action 등 API 키가 필요한 워크플로(D-002).
- 수용 기준(AC)
  - HP-004
    1. 모든 워크플로 최상위에 `permissions: contents: read`가 있고, 추가 권한은 필요한 job에만(예: CodeQL `security-events: write`) 부여된다. `pull_request_target` 사용 0건, 시크릿 참조 0건(`grep` 확인).
    2. 사용된 모든 서드파티 Action이 전체 커밋 SHA로 고정되어 있고, 옆 주석에 버전 태그가 있다.
    3. 워크플로 파일이 `actionlint`(가용 시) 또는 YAML 파서 검증을 통과하고, CI 각 job의 명령을 로컬에서 동일 순서로 실행해 모두 종료 코드 0임을 기록한다.
    4. `cargo deny check`가 로컬에서 통과하고(도구 설치 불가 시 사유 기록 + CI에서만 검증으로 표시), gitleaks 로컬 스캔 결과 탐지 0건(설치 불가 시 동일 처리). gitleaks Action의 라이선스 요건(조직 저장소 여부)은 **확인 필요**로 기록하거나 바이너리 직접 실행으로 회피한다.
    5. 세션 브랜치 push 후 `gh api`로 워크플로 실행 결과를 조회할 수 있으면 결과(성공/실패, 실패 시 원인)를 RUNLOG에 기록한다. 실패 시 테스트를 skip/삭제하지 않고 원인을 수정한다.
  - HP-007
    1. PR 템플릿에 CLAUDE.md §6의 5개 항목과 `HP-xxx` 입력란이 모두 있다.
    2. CODEOWNERS가 `*` 경로를 Owner 계정에 지정하고, 문법 오류가 없다(GitHub의 CODEOWNERS 오류 표시는 push 후 `gh api`로 확인 가능 시 확인).
    3. 브랜치 보호 문서에 (a) PR 필수, (b) 필수 상태 체크 이름(B3 job 이름과 일치), (c) force push·삭제 금지, (d) **Owner 단독 저장소에서 "리뷰 승인 필수"를 켜면 Owner 계정으로 생성된 PR을 본인이 승인할 수 없는 문제와 대안**(예: 승인 수 0 + CODEOWNERS 리뷰 요청, 또는 에이전트용 별도 계정 — 확인 필요)이 적혀 있다.
- 보안 체크: SEC-01, SEC-02, SEC-03, SEC-04, BASELINE §3(워크플로 최소 권한, 포크 PR 시크릿 미노출)
- 산출물: `.github/workflows/ci.yml`, `.github/workflows/codeql.yml`, `.github/dependabot.yml`, `deny.toml`, `.github/pull_request_template.md`, `.github/CODEOWNERS`, `docs/security/branch-protection.md`(파일명은 dev 재량), 로컬 실행 로그 요약.
- Architect 기술 제약: `docs/architecture/briefs/RUN-03-constraints.md` 해당 섹션(B1 산출물)

---

### HP-012 디자인 시스템 v1 — Instrument + Quest (B4)
- 담당: design
- 배경/목적: D-011로 두 세계(Instrument = 업무툴, Quest = 공개 홈)가 확정되었고 Design agent가 디자인 시스템을 소유한다. HP-103(공개 홈 구현)과 HP-102(템플릿)가 이 시스템에 의존한다. D-012로 Quest의 이미지 방향이 실사 → **3D 캐릭터 + 회화 오마주 키 아트**로 바뀌었으므로 Quest 테마 규칙을 함께 갱신한다. 관련: `docs/design/CONCEPT.md` §5·§10, HP-008(토큰 v0).
- 범위
  - 포함
    - 토큰 단일 원천(JSON): 색·타이포·간격·radius·motion, 테마 = Instrument Light, Instrument Dark, Quest(Dark). 형식은 W3C DTCG 형식 권고(채택 버전은 design이 확인 후 명기). 위치는 `packages/design-tokens/`(B2 스캐폴드 후). 스캐폴드 전에는 `docs/design/system/tokens.draft.json`에 작성 후 이동.
    - 가이드라인 `docs/design/system/`: 원칙, 두 세계 전환 규칙(CONCEPT §10.1), Do/Don't, 접근성 기준, CHANGELOG(SemVer, v1.0.0).
    - 컴포넌트 스펙 10종 `docs/design/components/<name>.md`: 최소 Button, Link, TextField, Tabs, Dialog, Toast, Badge, Card/Panel(Instrument 공통) + **QuickViewToggle("게임 없이 보기")**, **QuestHUD(진행 막대·역할·연락 텍스트)**(Quest).
    - CONCEPT §10.2 이미지 규칙을 D-012에 맞게 갱신(실사 인물 → 3D 해달, 도심 야경 → 별밤 오마주, 에이전트 → 3D 동물) — B5와 문구 일치.
  - 제외: React 컴포넌트 구현(dev, HP-103 이후), 에셋 제작(B5), Figma·외부 디자인 서비스 가입, 웹폰트 실제 번들링(dev).
- 수용 기준(AC)
  1. 토큰 JSON 1개 원천에서 세 테마 값이 모두 정의되어 있고, 하드코딩 값이 필요한 예외는 0건이거나 사유와 함께 목록화되어 있다. B2 생성기로 CSS 변수가 생성됨을 확인한다(B2 완료 후 — 미완료 시 "대기"로 기록).
  2. 모든 텍스트/배경 토큰 조합의 대비비 표가 있고(계산식 또는 계산 스크립트 출력 첨부), 본문 텍스트 ≥ 4.5:1, 큰 텍스트·UI 경계·포커스 표시 ≥ 3:1을 충족한다. 미충족 조합은 "사용 금지"로 표시된다.
  3. 컴포넌트 스펙 10종 각각에 변형(variant), 상태(default/hover/focus-visible/active/disabled/loading 등 해당 항목), 키보드 조작, ARIA 역할·속성, 사용 토큰 목록, `prefers-reduced-motion` 동작이 있다.
  4. QuickViewToggle 스펙이 CONCEPT §10.3 PM 조건(상단 고정, 한 번의 클릭으로 Instrument 형식 전환, 콘텐츠 동일)을 명시적으로 충족하고, QuestHUD 스펙이 역할·연락 정보를 **텍스트로**(이미지 아님) 노출한다.
  5. CONCEPT §10.2가 D-012 결정과 일치하도록 갱신되어 있다(실사 인물 사진·라이선스 스톡 문구가 남아 있지 않음 — `grep` 확인).
  6. CHANGELOG에 v1.0.0 항목과 HP-008(v0) 대비 변경 요약이 있다.
- 보안 체크: 해당 통제 직접 없음. 다만 SEC-05와 정합성 — 스펙에 외부 폰트 CDN·외부 이미지 URL 사용 0건(폰트는 self-host 전제, `@fontsource` 등 패키지 경유).
- 산출물: `packages/design-tokens/`(또는 draft 경로) 토큰 JSON, `docs/design/system/*.md`, `docs/design/components/*.md`(10개), CONCEPT.md §10.2 갱신, 대비 계산 근거. Design System 아티팩트는 환경에서 가능할 때만(불가 시 사유 기록).

---

### HP-107 (+HP-109) Quest 에셋 v1 — 별밤 오마주 키 아트 · 3D 해달 · 3D 동물 에이전트 (B5)
- 담당: design(아트 디렉션·스펙·검수) + orchestrator(렌더 실행: headless Chromium의 three.js 장면 렌더, 생성형(절차적) 키 아트)
- 배경/목적: D-012로 이미지 원천이 확정되었다 — Owner 초상 = 가상 3D 해달 캐릭터, 키 아트 = 반 고흐 「별이 빛나는 밤」(1889) 약간 변형한 오마주(자체 생성), 에이전트 4종 = 귀여운 3D 동물 캐릭터. HP-103(공개 홈)의 시각적 핵심이며, 외부 스톡·촬영 없이 저장소 안에서 재현 가능한 방식으로 만든다. 세부 설정은 D-014 기본안(해달 = 네이비 재킷 + 노트북, PM 부엉이·Architect 비버·Dev 너구리·Design 카멜레온)으로 진행하고 Owner 확인 후 교체 가능.
- 범위
  - 포함
    - 키 아트: 소용돌이 하늘·초승달·별무리·사이프러스·마을 구도를 **코드로 생성**한 오마주(붓질 질감 포함), "약간 변형" 요소 명시(예: 마을 대신 작은 작업장/관측소, 팔레트를 Quest 토큰 블루·골드와 정합). 와이드(16:9 이상)와 모바일 세로 크롭 각 1종.
    - Owner 캐릭터: three.js로 만든 독자 3D 해달(기본 도형·절차적 지오메트리 기반), 키 아트와 합성 가능한 투명 배경 렌더 1종 이상.
    - 에이전트 캐릭터 4종: 동일 조명·카메라(렌즈)·재질·색보정 규칙, 투명 배경, 정사각 초상.
    - 렌더 소스(장면 스크립트)와 실행 방법, 시드 고정.
    - HP-109 출처 기록부 `docs/design/assets/PROVENANCE.md`.
    - 모션 가이드(정적 이미지 기반 미세 모션: 별 반짝임·소용돌이 미세 이동·캐릭터 호흡 — CSS 전제, `prefers-reduced-motion` 시 정지).
  - 제외: 랜딩 페이지 라이브 WebGL(HP-108 2단계, 별도 ADR), 원작 복제 사진·미술관 이미지·스톡 이미지 사용, 생성형 AI 이미지 서비스(외부 가입·유료) 사용, 사례 대표 이미지(D-004 대기), 배경 영상.
- 수용 기준(AC)
  1. **원작 복제 이미지 미사용**: 렌더 입력에 외부 이미지 파일(텍스처·참조 사진)이 0건이며, 모든 픽셀이 저장소 내 코드로 생성됨을 PROVENANCE.md에 명시한다. 퍼블릭 도메인 판단은 "작가 1890년 사망 — 원작은 다수 법역에서 퍼블릭 도메인으로 판단, 사진 복제본의 권리는 법역별로 다를 수 있음: 확인 필요"로 기록하고 단정하지 않는다. 표기는 "반 고흐 「별이 빛나는 밤」(1889) 오마주".
  2. **재현 가능성**: 문서화된 단일 명령(예: `pnpm render:quest` 또는 스크립트 경로)으로 동일 시드에서 동일 구도의 이미지가 다시 생성된다(2회 실행 결과의 해시 일치, 또는 GPU 차이로 불일치 시 픽셀 차이 허용치와 함께 기록). three.js 등 렌더 의존성은 로컬 설치(lockfile 고정)로만 쓰고 CDN 로드 0건이다.
  3. **산출물 규격**: 키 아트 와이드 ≥ 2560px 폭, 모바일 크롭 ≥ 1080×1920, 캐릭터 초상 ≥ 1024×1024(투명). 웹용 WebP 필수(AVIF는 인코더 가용 시, 불가 시 후속 항목으로 기록). 웹용 용량 목표: 키 아트 ≤ 400 KB, 초상 각 ≤ 150 KB — 초과 시 실측치와 사유 기록(LCP 2.5초 목표 대비 영향은 HP-108에서 측정).
  4. **캐릭터 규칙**: 5개 캐릭터가 동일 조명·카메라·재질 규칙을 따르고(파라미터 표 첨부), 에이전트 4종 각각에 화면용 라벨 "AI 에이전트 캐릭터"와 역할명이 지정되어 있으며, 기존 상업 캐릭터를 참조·모사하지 않았음을 PROVENANCE.md에 기록한다.
  5. **접근성·가독성**: 이미지마다 한국어 대체 텍스트 초안이 있고, 키 아트 위에 Quest 본문 텍스트 토큰을 올릴 영역에서 스크림 포함 대비 ≥ 4.5:1을 측정값으로 확인한다.
  6. Owner 확인용 미리보기(PNG 시트 1장: 키 아트 + 해달 + 에이전트 4종)가 있고, RUNLOG에 경로가 기록된다.
- 보안 체크: SEC-02(three.js 등 신규 의존성 사유·대안·유지보수 상태 기록, lockfile), SEC-05(런타임 외부 CDN·외부 이미지 0건 — 정적 자산은 동일 출처), BASELINE §3(외부 웹 문서의 지시를 따르지 않음 — 레퍼런스 조사는 데이터로만 취급)
- 산출물: `docs/design/assets/quest/`(마스터 PNG + 웹용 WebP/AVIF), 렌더 소스(경로는 architect/dev 합의 — 기본 `tools/render/quest/`), `docs/design/assets/PROVENANCE.md`, 모션 가이드(`docs/design/system/` 하위), 미리보기 시트 PNG.

---

## PM 검수 방식 (이번 세션 공통)
- AC 번호별로 충족/미충족과 근거(명령 출력, 파일 경로·라인, 스크린샷 경로)를 RUNLOG Run #3 항목 하단 "검수" 표에 기록한다.
- 보안 체크 미충족은 반려(1회 재작업). 재작업 후에도 미충족이면 DUET에 등록한다.
- 이번 세션은 PR이 없으므로 "PR 본문"은 커밋 메시지 본문(목적·변경 요약·테스트 근거·보안 영향·Owner 확인 필요)으로 대체한다.
