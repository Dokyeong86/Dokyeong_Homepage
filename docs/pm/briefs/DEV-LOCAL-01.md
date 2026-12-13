# DEV-LOCAL-01 — Owner PC Dev 세션 작업 브리프 (D-023)

> 2026-12-13 PO 세션 작성. 실행 위치: **Owner PC의 Claude Code (Dev agent)**. 순서대로 진행하고, 각 작업이 끝날 때마다 아래 "인계 방법"으로 PO 세션에 보고한다.
> 먼저 읽을 것: `CLAUDE.md`, `.claude/agents/dev.md`, `docs/dev/PC-SETUP.md`, `docs/security/BASELINE.md`.

## 공통 규칙

| 항목 | 규칙 |
|---|---|
| 기준 브랜치 | `claude/tender-ramanujan-e9yruj` (PO 브랜치) |
| 작업 브랜치 | 작업마다 `dev/<HP-ID>-<slug>` (예: `dev/hp-024-ci-hardening`) |
| 원격 | gitlab.com 가져오기 전까지는 현재 origin(GitHub). Owner가 가져오기를 마치면 GitLab 원격으로 전환(`docs/dev/GITLAB-MIGRATION.md`) |
| 금지 | `main` push, 시크릿·`.env` 커밋, 외부 서비스 가입·유료 리소스 생성, 저장소·계정 설정 변경, 테스트 skip |
| push 전 | 해당 영역 로컬 검사 통과: `pnpm typecheck`·`pnpm lint`·`pnpm -r test`·`pnpm format:check`, `cargo fmt --check`·`cargo clippy --workspace -- -D warnings`·`cargo test --workspace`, `node scripts/ci/check-ci-policy.ts`, `bash scripts/check-domain-deps.sh` |
| 의존성 | 추가 시 사유·대안·유지보수 상태를 인계 문서에 기록, `deny.toml`·라이선스 검사 통과, 공개 3일 미만 버전 금지 |
| 불확실한 사실 | "확인 필요"로 표시 |

## T0. PC 개발 환경 확인 (HP-020 확인 필요 해소)

- `docs/dev/PC-SETUP.md` A안(Dev Container)으로 환경을 띄운다. 불가하면 B안(네이티브)으로 하고 이유를 기록한다.
- 확인해서 기록할 것:
  1. Dev Container 이미지 빌드 성공 여부, 버전 고정값 검사(Node·pnpm·Rust) 통과 여부
  2. Debian chromium + Playwright 1.65로 `DK_CONTENT_MODE=preview pnpm --filter @dokyeong/web test:e2e` 통과 여부
  3. 위 공통 검사 전체 결과
- 산출물: `docs/dev/PC-VERIFY.md`(명령·결과·소요 시간). 코드 변경이 필요하면 `dev/hp-020-pc-verify` 브랜치.

## T1. HP-024 — GitLab CI 검수 후속 (REVIEW-HP-020 §3)

- 근거: `docs/architecture/reviews/REVIEW-HP-020.md` §3 M1, m1~m4 — 각 행의 "필요한 변경"을 그대로 구현.
  - M1: heavy runner 태그(`$HEAVY_RUNNER_TAG`)는 같은 프로젝트 MR(`$CI_MERGE_REQUEST_SOURCE_PROJECT_ID == $CI_PROJECT_ID`)에만, fork MR은 SaaS runner. 정책 검사에 규칙 추가 + 단위 테스트. PC runner 가이드에 "태그 지정 job만" 명시.
  - m1: `check-access-protected.sh` — 403 응답에 `cf-mitigated` 헤더가 있으면 실패.
  - m2: `rollback:production` — `ROLLBACK_VERSION_ID`를 UUID 형식으로 검증.
  - m3: `verify:production` — 최대 3회(10·20·40초) 재시도.
  - m4: `deploy:preview` G4-post 실패 시 Owner 조치 안내 출력 + `GITLAB-MIGRATION.md` 절차 추가.
- 수용 기준: `node scripts/ci/check-ci-policy.ts` 통과, `scripts/ci` 테스트에 M1·m2 신규 케이스 포함, 변이 시험(규칙을 일부러 어겨 실패하는지) 결과 기록.

## T2. HP-022 — `crates/ontology-core` 구현 (AP-003)

- 근거: `docs/architecture/proposals/AP-003-ontology-core.md`(§2 타입, §3 이벤트·접기, §4 성능, §10 수용 기준 AC-O-01~11), ADR-0012(Proposed), ADR-0011 §2·§2.1(R3 배치 규칙).
- 함께 처리(첫 `*-wasm` crate 도입 시): `pnpm-workspace.yaml`에 `workers/*` 추가, rust CI job에 `wasm32-unknown-unknown` 빌드, `wasm-bindgen-cli` 버전 고정(ADR-0011 §2.1).
- 수용 기준: AC-O-01~11 전부. AC-O-10 성능 측정값은 `docs/dev/ONTOLOGY-CORE.md`에 기록.

## T3. PoC G1a — 그래프 질의 규모 실측, 로컬 부분 (D-032 ②, AP-008 §7 G1)

G1 전체는 "Worker → Hyperdrive → 관리형 PostgreSQL(서울)" 경로 실측이 필요하지만 Cloudflare 계정(D-003)과 PG 제공자(D-031)가 아직 없다. 지금은 **로컬에서 가능한 부분(G1a)** 만 하고, 클라우드 경로(G1b)는 결정 후 별도로 진행한다.

- 환경: 로컬 PostgreSQL 17(Docker, 저장소 밖 임시 데이터) — 외부 가입 없음.
- 데이터: 합성 그래프, 사용자당 노드 10⁴·10⁵·10⁶, 평균 차수 10. AP-003의 Entity/Relation 테이블 모델을 따른다(사용자 범위 `owner_id` 컬럼·RLS 포함).
- 질의: 1홉 이웃, 2홉 확장, 3홉 경로 존재, 최단 경로(≤ 3홉) — 재귀 CTE. 각 p50·p95를 측정(웜업 후 반복 n ≥ 200).
- 알고리즘: 같은 부분 그래프로 Rust 메모리 내 PageRank·연결 요소·커뮤니티 탐지 시간·최대 메모리. 외부 crate(petgraph 등)를 쓰려면 ADR-0011 §4.2 절차 대신 **PoC 전용 디렉터리**(`poc/g1/`, workspace 밖)에서만 사용하고 본 코드에 넣지 않는다.
- 판정 기준(참고, AP-008): 10⁵ 노드에서 2홉·3홉 p95가 T1 후보치(300 ms, 클라우드 경로 기준) 대비 여유가 있는지, 알고리즘이 노드 20만·2초 상한 안인지.
- 산출물: `docs/dev/POC-G1A.md`(환경 사양·데이터 생성 방법·SQL·측정 표·한계), 재현 스크립트 `poc/g1/`.

## T4. HP-014 / HP-017 — UI 컴포넌트 라이브러리 + 토큰 타입

- 근거: `docs/pm/briefs/RUN-05-handoff.md` B2 그대로.
- 수용 기준: 컴포넌트 11종, CSP 안전(인라인 style 없음), 갤러리 e2e + axe 위반 0(Instrument 라이트·다크), `dist/tokens.ts` 생성 + 테스트.

## 인계 방법 (작업마다)

1. 작업 브랜치를 push한다.
2. `docs/dev/handoffs/DEV-HANDOFF-<YYYY-MM-DD>-<HP-ID>.md`에 기록한다: 브랜치·커밋, 변경 요약, 검증 명령과 결과, 편차, 확인 필요, Owner 조치.
3. PO 세션에 알린다: Claude Code Remote의 `send_message`를 쓸 수 있으면 PO 세션(`session_019yrVhbCKYfPwZmnZaUD8DG`)으로 "[Dev → PO] <HP-ID> 반영 요청 + 브랜치 + 인계 문서 경로"를 보낸다. 쓸 수 없으면 Owner에게 같은 내용을 남겨 PO 세션에 전달을 부탁한다.
4. PO 세션이 검토 후 PO 브랜치 반영 여부를 결정한다(D-023). 반영 전 다음 작업을 시작해도 되지만, 앞 작업 브랜치에 쌓지 말고 PO 브랜치 기준으로 새 브랜치를 만든다.
