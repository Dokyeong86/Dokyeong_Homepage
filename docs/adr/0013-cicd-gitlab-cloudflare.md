# ADR-0013 CI/CD: gitlab.com 파이프라인 + Cloudflare 배포(wrangler)

- 상태: **Superseded by [ADR-0014](0014-cicd-github-actions-cloudflare.md)** (Owner 결정 D-036, 2026-12-15 — GitLab 이전 취소). 원칙(게이트 구성, G1~G5, 토큰 분리, 수동 운영 배포, 롤백, CI에서 LLM 미실행)은 ADR-0014가 승계. 아래 본문은 기록용
- 일자: 2026-12-13
- 결정자: Owner (Architect 초안, PM 리뷰)
- 관련 Duet: D-021, D-021a, D-021b, D-021c, D-021d, D-003(Cloudflare 계정·도메인 — 미결, 배포 **활성화**만 차단)
- 관련: ADR-[0001](0001-hosting-and-source-control.md)(개정 2), [0005](0005-autonomous-development-loop.md)(개정 1), [0007](0007-runtime-platform.md) §2.3·§2.4·§3.2·§3.4, [0011](0011-monorepo-and-toolchain.md) §6, BASELINE SEC-01·02·03·04·05·08·09·12·19·43, [HP-020 기술 제약](../architecture/briefs/HP-020-constraints.md)
- 번호 메모: ADR-0012 = ontology-core([0012-ontology-core.md](0012-ontology-core.md), Proposed, 2026-12-13).

## 1. 결론

| # | 결정 | 근거 | 상태 |
|---|---|---|---|
| 1 | CI/CD는 gitlab.com CI/CD(`.gitlab-ci.yml`) 하나. 기본 실행기는 GitLab 호스팅 Linux runner `saas-linux-small-amd64`(2 vCPU·8 GB) | D-021 | Accepted |
| 2 | 배포는 GitLab CI job에서 **lockfile에 고정된 wrangler**로 한다. Cloudflare Workers Builds(Git 연동)는 쓰지 않는다 — Git push만으로 CI 게이트를 거치지 않고 빌드·배포되는 두 번째 경로가 생기기 때문 | D-021a | Accepted |
| 3 | 운영 배포는 **main 파이프라인의 모든 게이트 성공 후 수동 job**(`when: manual`). 실행 가능자 = main 머지 권한자 = Owner | D-021a | Accepted |
| 4 | MR마다 미리보기 URL(`wrangler versions upload --preview-alias mr-<IID>`)을 만들고, **Cloudflare Access 뒤**(허용: Owner 계정 — 이메일은 Access 정책에만, 저장소 미기록) + **noindex**로 둔다 | D-021b | Accepted |
| 5 | GitLab CI(예약 파이프라인 포함)에서 Claude·LLM 에이전트를 실행하지 않는다. 예약 파이프라인은 비-LLM 점검(주간 취약점 재검사)만 허용 | D-021c | Accepted |
| 6 | 미리보기는 운영 Worker와 **다른 Worker**(`dokyeong-web-preview`)에 올리고, 미리보기 토큰은 그 Worker 하나에만 Editor 권한(per-Worker 토큰). 운영 토큰은 운영 Worker에만 | Architect(보안 우선) | Proposed |

```
MR 파이프라인 (merge_request_event)                      main 파이프라인 (push to main)
 check ─ ts · rust · supply-chain:npm · supply-chain:rust ·   check ─ (변경 영역 기준 동일) + secrets-scan
         secrets-scan · semgrep-sast → sast:gate              build ─ build:web:preview · build:web:production(G1·G2)
 build ─ build:web:preview(G3)                                e2e   ─ e2e:web
 e2e   ─ e2e:web                                              deploy─ deploy:production:web  ← 수동, Owner, SaaS runner
 deploy─ deploy:preview(G3·G4) ─▶ review/<IID> (Access)       verify─ verify:production
         stop:preview (자동 중지)                              (rollback:production — 수동, 필요 시)
```

## 2. 배경: gitlab.com Free 등급 제약과 대응
조회일 2026-12-13. docs.gitlab.com은 이 세션 네트워크 정책상 직접 조회 불가 — 최초 작성은 웹 검색 요약 기준(§14). **2026-12-13 Architect 재확인**: GitLab 문서 원본(`gitlab.com/gitlab-org/gitlab` `master`의 `doc/**/*.md`, 페이지·섹션별 `Tier:` 표기)으로 아래 등급을 확인했다(표에 "원문 확인" 표기).

| 기능 | Free 제공 여부 | 이 프로젝트 영향 | 대응 |
|---|---|---|---|
| compute minutes | 월 **400분**("Free tier namespaces receive 400 compute minutes per month"), job 사용량은 **최상위 네임스페이스**(개인 프로젝트는 개인 네임스페이스) 합산, 매월 1일 초기화 — **원문 확인**(`doc/ci/pipelines/compute_minutes.md`). 한도 도달 시 실행 중 job 취소 | 운영 배포·롤백 job도 같은 한도를 쓴다 | §8 예산·완화, §9 비상 롤백은 CI 비의존 |
| 호스팅 runner 비용 계수 | small = 1, medium = 2, large = 3 (현행 문서) | small만 사용 | — |
| 보호 브랜치 | Free(역할 단위만. 사용자·그룹 지정은 Premium) | 구성원 = Owner 1인이므로 역할 단위로 충분 | §7 |
| "Pipelines must succeed" 머지 조건 | **Free — 원문 확인**(`doc/user/project/merge_requests/auto_merge.md`, 페이지 Tier Free·섹션 제한 없음). 파이프라인이 없는 MR도 머지 불가 | 필수 게이트의 핵심 | §7 |
| 보호 환경(Protected environments)·배포 승인 | **Premium 이상 — 원문 확인** | "운영 배포는 Owner만"을 환경 기능으로 강제할 수 없다 | 보호 브랜치 + 수동 job + 보호·환경 범위 변수 + 에이전트 토큰 `api` 제외(ADR-0005 §4)로 대체 |
| CI/CD 변수 환경 범위(environment scope) | 그룹 수준 = Premium. **프로젝트 수준 = Free — 원문 확인**(`doc/ci/variables/_index.md` "For a project"의 Environments 항목, `doc/ci/environments/_index.md` "Limit the environment scope") | 운영 토큰을 `production` job에만 노출 | 범위 지정 불가여도 안전하도록 §6 이중 설계 |
| MR 승인 규칙·Code Owner 승인 강제 | Premium | Owner 단독 저장소에서는 "Owner 머지 = 리뷰" | SEC-04 문구 조정 |
| SAST 분석기(Semgrep 기반) | Free(결과는 job artifact만, MR 위젯·보안 대시보드·승인 정책은 Ultimate) | 결과로 파이프라인이 실패하지 않는다 | 자체 `sast:gate` job(§4) |
| GitLab Advanced SAST(Rust 포함, Rust는 beta) | Ultimate | **Rust SAST 공백** | §4 보완 통제 |
| 파이프라인 Secret Detection | Free(보고서만) | 게이트 아님 | gitleaks 직접 실행이 게이트(SEC-01) |
| Dependency Scanning | **Ultimate — 원문 확인** | GitHub dependency-review 대체 필요 | `pnpm audit` + npm 라이선스 검사 + cargo-deny |
| Secret push protection | **Ultimate — 원문 확인** | push 시점 차단 없음 | PC pre-push gitleaks(ADR-0005 §3) + MR gitleaks 게이트 |

## 3. 파이프라인 구성 (Proposed)

### 3.1 파이프라인 종류 (`workflow:rules`)
| 출처 | 파이프라인 생성 | 비고 |
|---|---|---|
| `merge_request_event` | 생성 | 브랜치 파이프라인과 중복 생성 금지 |
| main push | 생성 | 머지 결과 |
| 열린 MR이 없는 브랜치 push | **생성 안 함** | compute 절약. 머지는 MR 파이프라인 성공이 조건이므로 게이트 누락 없음 |
| `web`(Owner 수동 실행) | 생성 | 전체 검사 재실행용 |
| `schedule` | `SCHEDULE_KIND == "weekly-audit"`일 때만 | 비-LLM 점검 전용(D-021c). 기본 비활성 — §8 |
| 태그 push·외부 trigger·기타 | 생성 안 함 | — |

### 3.2 Stage와 job (이름은 고정 — HP-020 제약 C-2)
| Stage | Job | 내용 | MR | main | 변경 영역 선택 | 통제 |
|---|---|---|---|---|---|---|
| check | `ts` | `pnpm install --frozen-lockfile` → typecheck → lint → format:check → unit test → `"use server"` 0건 검사 | ○ | ○ | `ts` 영역 | SEC-02·09·42 |
| check | `rust` | fmt → clippy `-D warnings` → test(`--locked`) → 도메인 금지 의존성 검사 | ○ | ○ | `rust` 영역 | SEC-08 |
| check | `supply-chain:rust` | cargo-deny(체크섬 검증 바이너리) `check` | ○ | ○ | `rust` 영역 | SEC-08 |
| check | `supply-chain:npm` | `pnpm audit --audit-level high` + npm 라이선스 허용 목록 검사 | ○ | ○ | `npm-deps` 영역 | SEC-02·09 |
| check | `secrets-scan` | gitleaks(체크섬 검증 바이너리) 전체 이력 | ○ | ○ | **항상** | SEC-01 |
| check | `semgrep-sast` | GitLab SAST 템플릿 job(규칙만 재정의) | ○ | ○ | `sast` 영역(main은 항상) | SEC-03 |
| check | `sast:gate` | `gl-sast-report.json`의 Critical·High → 실패, 보고서 없으면 실패 | ○ | ○ | `semgrep-sast`와 동일 | SEC-03 |
| build | `build:web:preview` | `DK_CONTENT_MODE=preview` 빌드, 산출물 `apps/web/out` | ○ | ○ | `web` 영역 | ADR-0007 §3.4 G3 |
| build | `build:web:production` | G1 확인 → production 빌드 → G2 `check:release` | HP-103b 이후 ○ | `WEB_DEPLOY_ENABLED`일 때 ○ | `web` 영역 | G1·G2·G5 |
| e2e | `e2e:web` | Playwright(정적 export + 경로별 CSP·접근성·키보드) | ○ | ○ | `web` 영역 | SEC-05·40 |
| deploy | `deploy:preview` | 미리보기 Worker에 `versions upload --preview-alias mr-<IID>` | ○(`PREVIEW_DEPLOY_ENABLED`) | × | `web` 영역 | G3·G4, SEC-12 |
| deploy | `stop:preview` | 미리보기 환경 중지 기록(자동 중지·MR 종료 시) | ○ | × | `deploy:preview`와 동일 | — |
| deploy | `deploy:production:web` | **수동**. G1 재확인 → G2 재검사 → `wrangler deploy` | × | ○(`WEB_DEPLOY_ENABLED`) | — | SEC-04·43 |
| deploy | `deploy:production:gateway` | **수동**. gateway Worker 배포 | × | ○(`GATEWAY_DEPLOY_ENABLED`, Phase 2) | — | SEC-43 |
| verify | `verify:production` | 운영 URL 헤더 검사(CSP 값 1개, HSTS, noindex 없음) | × | 배포 job 뒤 | — | SEC-05 |
| deploy | `rollback:production` | **수동**. `wrangler rollback`(§9) | × | ○(`WEB_DEPLOY_ENABLED`) | — | — |
| check | `audit:weekly` | 예약 파이프라인 전용: cargo-deny advisories + `pnpm audit`(새 권고 탐지) | × | 예약(`SCHEDULE_KIND=weekly-audit`) | — | SEC-02·08 |

### 3.3 변경 영역 기반 job 선택 (`rules:changes`)
- MR 파이프라인은 대상 브랜치와의 차이, main push 파이프라인은 push 전후 차이로 판단한다(GitLab 기본 동작).
- `.gitlab-ci.yml`·`ci/**`·lockfile·툴체인 파일이 바뀌면 해당 영역 job은 모두 실행한다(영역 목록에 포함).
- `secrets-scan`은 영역 선택 없이 항상 실행 → 어떤 MR에도 파이프라인이 최소 1개 job을 가진다("Pipelines must succeed"가 빈 파이프라인으로 우회되지 않게).
- main에서 영역 선택을 쓰는 근거: 머지 방식 "semi-linear history"(§7)로 MR이 대상 브랜치 최신 위에 있어야 머지되므로, MR에서 검사한 트리와 main 머지 결과 트리가 같다. 전체 재검사는 Owner 수동 실행(`web`)과 주간 점검으로 보완.
- 영역 정의(경로 목록)는 HP-020 제약 C-4.

### 3.4 캐시
| 캐시 | 키 | 사용 job | 정책 |
|---|---|---|---|
| pnpm store(`.pnpm-store`) | `pnpm-lock.yaml` 해시 | `ts`(pull-push), 나머지 Node job(pull) | 무결성은 pnpm이 lockfile 해시로 검증 |
| Cargo 레지스트리(`.cargo-home/registry`) + `target/` | `Cargo.lock` + `rust-toolchain.toml` 해시 | `rust`(pull-push), `supply-chain:rust`(레지스트리만 pull) | 크레이트는 `Cargo.lock` 체크섬으로 검증 |
| Next.js 빌드 캐시(`apps/web/.next/cache`) | `pnpm-lock.yaml` 해시 | `build:web:*` | 선택 |

- **캐시 오염 방어**: 프로젝트 설정 "보호 브랜치용 별도 캐시"를 켠 상태로 유지(GitLab 기본값) → main·배포 파이프라인은 MR 브랜치가 쓴 캐시를 읽지 않는다.
- 배포 job은 빌드 산출물을 캐시가 아닌 **같은 파이프라인의 artifact**로만 받는다. 설치용 pnpm store는 보호 브랜치 캐시를 pull만 한다(쓰기 금지).

### 3.5 실행 이미지·도구 고정
| 대상 | 규칙 |
|---|---|
| 컨테이너 이미지 | `node:22.23.5-bookworm-slim`(`.node-version`과 일치), `rust:1.97.0-slim-bookworm`(`rust-toolchain.toml`과 일치) — **digest(`@sha256:`) 고정**. Renovate가 digest 갱신 MR |
| 브라우저 | Playwright 공식 이미지 대신 Node 이미지 + `playwright install --with-deps chromium`(`@playwright/test` lockfile 버전). 공식 이미지의 Node 주 버전이 `engines`(`>=22.19.0 <23`)와 어긋날 수 있어서 |
| CLI 바이너리 | gitleaks 8.30.1, cargo-deny 0.22.3 — 릴리스 체크섬 검증 후 실행(현 GitHub CI와 동일 방식) |
| wrangler | `apps/web`(필요 시 `apps/gateway`) devDependency로 lockfile 편입, `--frozen-lockfile` 설치본 실행. `npx wrangler@…` 런타임 해석 금지(RUN-03 C3-13) |
| pnpm | `packageManager`(pnpm@10.28.0) + corepack. `+sha512` 무결성 접미사 추가 권고(ADR-0011 §8 확인 항목) |
| GitLab 템플릿 | `include: template:`(GitLab 인스턴스 제공)만 허용. `include: remote:` 금지, 다른 프로젝트 include는 커밋 SHA `ref`로만 |

## 4. SAST 선택 (Proposed)

| 기준 | **A. GitLab SAST 템플릿(Semgrep 분석기) + 자체 gate (채택)** | B. Semgrep CLI 직접 실행 | C. CodeQL CLI | D. SAST 없음(clippy·ESLint만) |
|---|---|---|---|---|
| Free 사용 가능 | 가능(분석 실행·보고서 artifact) | 가능 | **비공개 비-오픈소스 코드에는 GitHub Advanced Security 라이선스 필요로 알려짐 — 확인 필요** → 사실상 불가 | 가능 |
| JS/TS 범위 | GitLab 관리 규칙 | 규칙 출처 선택 필요(Semgrep Registry 규칙 라이선스 조건 확인 필요) | 최상 | 린트 수준 |
| Rust 범위 | **없음**(Rust는 Advanced SAST = Ultimate, beta. 일반 Semgrep 분석기는 Rust를 사용자 규칙으로만) | 사용자 규칙 필요 | 라이선스로 불가 | clippy |
| 공급망 | GitLab 레지스트리 분석기 이미지(벤더 관리, 주 버전 태그) | 이미지·규칙 직접 고정 | — | 추가 없음 |
| 유지보수 | 템플릿이 분석기 갱신 | 직접 관리 | — | — |
| 실패 처리 | 분석기는 발견 사항으로 실패하지 않음 → **`sast:gate`로 Critical·High 차단** | `--error`로 직접 실패 | — | — |

**Rust 보완 통제**(SAST 공백 동안): `clippy -D warnings`(`all = deny`), `unsafe_code = "forbid"`, cargo-deny advisories 게이트, 신규 crate Architect 리뷰(SEC-08). **재검토 시점**: Phase 2에서 Rust 서비스가 외부 입력을 처리하기 시작할 때 — Semgrep Rust 규칙 직접 실행(B) 또는 등급 상향을 Duet으로 올린다.

GitLab Secret Detection 템플릿은 쓰지 않는다 — gitleaks 기반이라 `secrets-scan`과 중복이고 Free에서는 게이트가 되지 않는다.

## 5. 환경과 배포 가드 (Proposed)

### 5.1 환경
| GitLab 환경 | 대상 | `deployment_tier` | 생성·중지 | 보호 |
|---|---|---|---|---|
| `review/$CI_MERGE_REQUEST_IID` | Worker `dokyeong-web-preview`의 미리보기 alias `mr-<IID>` (`https://mr-<IID>-dokyeong-web-preview.<subdomain>.workers.dev`) | `development` | `deploy:preview`가 시작, `stop:preview`가 중지(`auto_stop_in: 7 days`, MR 머지·종료 시) | Cloudflare Access(미리보기 Worker의 workers.dev·Preview URLs 모두) + `X-Robots-Tag: noindex, nofollow` |
| `production` | Worker `dokyeong-web`(Phase 2: `dokyeong-gateway`) | `production` | 수동 배포 job | 보호 브랜치(main) + 수동 job + 보호·환경 범위 변수 + `resource_group: production` |

- 미리보기 alias는 버전 보존 정책에 따라 삭제될 때까지 남는다(Cloudflare 문서 — 검색 요약 기준). `stop:preview`는 GitLab 환경 상태만 정리하고 alias를 지우지 않는다. 남은 alias는 Access 뒤에 있으므로 허용 위험으로 기록한다.
- Cloudflare **Worker Previews**(`wrangler preview`, 2026-09-22 open beta — preview별 변수·시크릿·바인딩 격리, `wrangler preview delete` 지원)는 Phase 2(바인딩·시크릿이 생기는 gateway) 미리보기의 후보다. alias 방식은 운영 리소스(바인딩)에 대해 실행되므로 **바인딩이 있는 Worker에는 alias 미리보기를 쓰지 않는다**. Worker Previews 채택은 GA 여부와 Access 적용 범위를 확인한 뒤 이 ADR 개정으로.

### 5.2 배포 가드 G1~G5 (ADR-0007 §3.4) → GitLab job 매핑
| 가드 | 규칙(요약) | GitLab 구현 위치 |
|---|---|---|
| G1 | production 배포 빌드는 `DK_CONTENT_MODE` 미설정 또는 `production` | `build:web:production` 빌드 직전 검사 + `deploy:production:web` 첫 단계 재검사. 두 job 모두 `build:preview` 호출 금지, job `variables:`에 `DK_CONTENT_MODE` 정의 금지 |
| G2 | 배포 직전 모드 무관 산출물 검사(`data-preview-band`·`{{TBD`·색인 경로 `noindex` 0건, `Disallow: /` 없음, 기본 거부 `_headers`) | `build:web:production` 마지막 단계 + **`deploy:production:web`에서 artifact 대상 `check:release`를 `wrangler deploy` 직전에 재실행** |
| G3 | preview 빌드 `_headers` `/*`에 `X-Robots-Tag: noindex, nofollow` | `build:web:preview` 마지막 단계 검사 + `deploy:preview` 업로드 직전 재검사(없으면 실패) |
| G4 | preview 배포는 Access 뒤에만 | (1) 미리보기는 별도 Worker에만 올라간다(토큰 권한상 운영 Worker 불가). (2) `deploy:preview` **업로드 전** 미리보기 Worker 기본 URL이 인증 없이 2xx를 주면 실패(fail-closed). (3) 업로드 후 alias URL도 같은 검사 |
| G5 | CI preview 빌드는 HP-103b에서 제거, production 빌드 통과 전 웹 배포 비활성 | `build:web:production`·`deploy:production:web`·`rollback:production`은 변수 `WEB_DEPLOY_ENABLED == "true"`일 때만 파이프라인에 생성. Owner는 HP-103b 머지 + main에서 production 빌드 성공 확인 후 설정. HP-103b 이후 MR에서도 `build:web:production` 실행 |

### 5.3 운영 배포 job 규칙
- `rules`: main push 파이프라인 + `WEB_DEPLOY_ENABLED == "true"` → `when: manual`, `allow_failure: false`(파이프라인이 배포 대기 상태로 남아 미배포 상태가 보인다).
- `needs`: 같은 파이프라인의 check·build·e2e job 전부(영역 선택으로 빠질 수 있는 job은 `optional: true`). 하나라도 실패하면 수동 버튼이 열리지 않는다.
- `resource_group: production`(동시 배포 1개), 프로젝트 설정 "오래된 배포 job 방지(Prevent outdated deployment jobs)" 켬 — 오래된 파이프라인의 버튼으로 새 버전을 덮지 않게.
- `tags: [saas-linux-small-amd64]` 고정 — **배포·롤백 job은 GitLab 호스팅 runner에서만**(§8.3 PC runner 사용 금지).
- 배포 버전에 커밋 SHA 태그와 파이프라인 URL 메시지를 붙이고, wrangler 출력에서 버전 ID를 dotenv artifact로 남긴다(배포 ↔ 커밋 ↔ Cloudflare 버전 상관관계 ID).

## 6. 자격 증명·변수 배치 (Proposed)

| 변수 | 값 출처 | Masked·Hidden | Protected | 환경 범위 | 권한 |
|---|---|---|---|---|---|
| `CF_API_TOKEN_PRODUCTION` | Owner(Cloudflare 계정 소유 토큰) | 예 | **예**(main만) | `production` | Workers **Editor, Specified Workers = `dokyeong-web`**(Phase 2에 `dokyeong-gateway` 추가). 계정 전체 권한·DNS·Access 권한 없음 |
| `CF_API_TOKEN_PREVIEW` | Owner | 예 | 아니오(MR 브랜치에서 필요) | `review/*` | Workers **Editor, Specified Workers = `dokyeong-web-preview`만** |
| `CLOUDFLARE_ACCOUNT_ID` | Owner | 마스킹(형식이 허용하면) | 아니오 | 전체 | 비밀 아님, 식별자 |
| `CF_WORKERS_SUBDOMAIN` | Owner | 아니오 | 아니오 | 전체 | G4 Access 검사용 URL 구성 |
| `PRODUCTION_URL` | Owner(D-003 후) | 아니오 | 아니오 | `production` | `verify:production` |
| `WEB_DEPLOY_ENABLED` / `PREVIEW_DEPLOY_ENABLED` / `GATEWAY_DEPLOY_ENABLED` | Owner | 아니오 | 아니오 | 전체 | 기능 플래그(값 `"true"`일 때만 job 생성) |
| `PREVIEW_DEPLOY_MODE` | Owner | 아니오 | 아니오 | 전체 | `manual`(기본) 또는 `auto` — §8.2 #4 |
| `HEAVY_RUNNER_TAG` | Owner | 아니오 | 아니오 | 전체 | 기본 `saas-linux-small-amd64`, PC runner 사용 시 변경(§8.3) |

- **이중 설계**: 운영 토큰은 (1) Protected → 보호 브랜치(main) 파이프라인에만, (2) 환경 범위 `production` → 그 환경을 쓰는 job에만 주어진다. 프로젝트 수준 환경 범위가 Free에서 안 되면 (1)만 남으므로, 운영 토큰 이름을 배포 job 스크립트에서만 참조하고 main 파이프라인의 다른 job은 PC runner에서 돌리지 않는다(§8.3).
- wrangler가 읽는 `CLOUDFLARE_API_TOKEN`은 배포 명령 직전에 해당 토큰 변수에서 그 job 셸에만 설정한다. 프로젝트 변수로 `CLOUDFLARE_API_TOKEN`을 만들지 않는다(모든 job에 노출되므로).
- 미리보기 토큰이 보호되지 않는 이유와 한계: MR 브랜치에서 `.gitlab-ci.yml`을 고치면 미리보기 토큰을 읽을 수 있다. 그래서 그 토큰의 권한을 **미리보기 Worker 하나**로 줄인다(Cloudflare per-Worker 권한, 2026-09-15 changelog — 검색 요약 기준). 유출되어도 운영 Worker·DNS·Access 설정은 바꿀 수 없다. per-Worker 역할은 이미 있는 Worker에만 적용되므로 미리보기 Worker는 Owner가 1회 만든다.
- `CI_DEBUG_TRACE`·`CI_DEBUG_SERVICES`는 저장소 어디에서도 켜지 않는다(디버그 추적은 마스킹 변수를 노출할 수 있다). 배포 job은 `set -x` 금지.
- Fork MR 파이프라인은 fork 프로젝트에서 돌고 이 프로젝트 변수를 받지 않는다(GitLab 기본). "부모 프로젝트에서 파이프라인 실행"은 쓰지 않는다.
- Cloudflare Access 정책(허용 이메일)은 Cloudflare 대시보드에만 둔다. 저장소·CI 변수·로그에 이메일을 쓰지 않는다(D-021b).
- 토큰 회전: 90일 또는 유출 의심 시 즉시. 회전 절차는 HP-020 Owner 가이드.

## 7. 저장소 보호 설정 (Proposed — Owner 수행)

| 설정 | 값 | 통제 |
|---|---|---|
| 구성원 | Owner 1인(Owner 역할). 에이전트는 Owner 토큰(`api` 제외)으로 push만 — ADR-0005 §4 | SEC-04 |
| 보호 브랜치 `main` | Allowed to merge = Maintainers, **Allowed to push and merge = No one**, Allow force push = 끔 | SEC-04 |
| 머지 조건 | **Pipelines must succeed** 켬, "Skipped pipelines are considered successful" **끔**, "All threads must be resolved" 켬 | SEC-04 |
| 머지 방식 | **Merge commit with semi-linear history**(MR이 main 최신 위에 있어야 머지), squash 권장 | §3.3 근거 |
| 파이프라인 일반 | Auto-cancel redundant pipelines 켬, Prevent outdated deployment jobs 켬, 보호 브랜치 별도 캐시 켬, Public pipelines 끔, 프로젝트 job 제한시간 30분 | §3.4·§5.3 |
| 공개 범위 | 비공개 권장(공개 여부는 제품 결정 — 확인 필요) | — |
| CODEOWNERS | `.gitlab/CODEOWNERS`(`* @<Owner GitLab 사용자명>`) — Free에서는 리뷰 알림용(승인 강제는 Premium) | SEC-04 |
| Runner | 인스턴스(호스팅) runner 사용. 프로젝트 runner(PC)는 §8.3 조건에서만 | SEC-43 |

## 8. compute minutes 예산 (Proposed)

### 8.1 측정과 추정
측정(2026-12-13, Architect 조사 환경 4 vCPU·의존성 설치 완료 상태): typecheck 3.0 s, lint 3.1 s, unit test 1.2 s, format:check 1.5 s, web 빌드(preview) 12.7 s, Rust clippy(빈 target) 25 s, 이어서 test 9 s.
GitLab small runner(2 vCPU)에서는 CPU 시간을 약 2배, job마다 이미지 pull·clone·설치 고정비 0.5~1.5분을 더해 **추정**했다. 첫 10개 파이프라인 실측으로 갱신한다(HP-020 AC).

| Job | 추정(분) | | Job | 추정(분) |
|---|---|---|---|---|
| `ts` | 2.0 | | `secrets-scan` | 1.0 |
| `rust` | 3.0(캐시 적중 2.0) | | `semgrep-sast` + `sast:gate` | 2.5 |
| `supply-chain:rust` | 1.0 | | `build:web:preview` / `:production` | 2.0 / 2.0 |
| `supply-chain:npm` | 1.5 | | `e2e:web` | 3.5 |
| `deploy:preview` | 2.0 | | `deploy:production:web` + `verify:production` | 2.0 |

| 파이프라인 유형 | 실행 job | 추정(분) |
|---|---|---|
| 문서만 바뀐 MR | `secrets-scan` | **1.0** |
| 웹 MR | ts, build:web:preview, e2e:web, secrets-scan, sast(2), deploy:preview | **13.0** (미리보기 수동이면 11.0) |
| Rust MR | rust, supply-chain:rust, secrets-scan | **5.0** |
| lockfile·CI 변경 MR(전체) | 전부 | **18.5** |
| main(변경 영역 기준) | MR과 같은 영역 | MR과 동일 |
| 운영 배포 1회 | build:web:production, deploy, verify | **4.0** |

월 시나리오(Phase 1 속도 가정: MR 20건 = 문서 6·웹 10·Rust 2·전체 2, MR당 평균 1.5회 실행, 머지 20회 중 auto-cancel로 15회 실행, 운영 배포 4회):
MR ≈ 6×1×1.5 + 10×13×1.5 + 2×5×1.5 + 2×18.5×1.5 ≈ 275분, main ≈ 15 × 8(유형 가중 평균, 미리보기 제외) ≈ 120분, 배포 4 × 4 ≈ 16분 → **약 410분/월 — 한도 400분을 넘는다.** 완화 없이 운영하면 월말에 머지·배포가 막힌다.

### 8.2 완화 (적용 순서)
| # | 완화 | 절감 추정 | 비용·위험 |
|---|---|---|---|
| 1 | 중복 파이프라인 제거(§3.1), auto-cancel + `interruptible: true`(배포 job 제외) | 기본 포함 | 없음 |
| 2 | 변경 영역 기반 job 선택(MR·main) | 기본 포함 | 영역 누락 시 검사 빠짐 → 영역 목록에 CI·lockfile·툴체인 포함, Owner 수동 전체 실행 |
| 3 | **push 전 PC 로컬 검사**(ADR-0005 §3) → 실패 재실행 감소(MR당 1.5 → 1.2회 목표) | ~55분 | 없음 |
| 4 | **`deploy:preview`를 수동 job으로**(Owner가 필요할 때 클릭, 기본값). `PREVIEW_DEPLOY_MODE=auto`로 바꾸면 자동 | ~25분 | 미리보기가 자동으로 생기지 않음(D-021b "MR마다 미리보기"는 버튼 1회로 충족 — Owner 확인 필요) |
| 5 | 주간 점검 예약 파이프라인은 기본 끔(취약점 재검사는 MR·main의 `supply-chain:*`로 대부분 커버). 켜면 회당 약 2.5분(audit job만) | 0~10분 사용 | 새 권고는 다음 MR까지 늦게 발견 |
| 6 | **PC runner(선택)** — §8.3 | e2e·rust·build 대부분 | PC가 꺼져 있으면 해당 job 대기 |
| 7 | 추가 compute minutes 구매(2020 공지 기준 1,000분 $10 — 확인 필요) | 필요분 | **유료 → Duet 결정**(정지 조건) |

- **배포 예비분**: 월 사용 목표 ≤ 320분, 80분(20%)은 운영 배포·롤백용으로 남긴다. PM이 Sync 단계에서 GitLab 사용량 화면 수치를 RUNLOG에 기록하고, 남은 분이 100분 미만이면 웹 MR의 미리보기·e2e를 PC runner 또는 수동으로 돌린다.
- 한도 소진 시에도 **운영 롤백은 CI 없이 가능**해야 한다 → §9 비상 절차.

### 8.3 PC runner 사용 규칙 (선택)
| 규칙 | 내용 |
|---|---|
| 대상 | MR 파이프라인의 무거운 비배포 job만: `e2e:web`, `rust`, `build:web:preview`. 이 job들은 `tags: [$HEAVY_RUNNER_TAG]`(기본 호스팅 runner) |
| 금지 | 배포·롤백·`supply-chain:*`·`secrets-scan`·main 파이프라인 job. 배포 계열은 `saas-linux-small-amd64` 태그 고정 |
| 등록 | **프로젝트 runner**(그룹·인스턴스 아님), "태그 없는 job 실행" 끔, 태그 `dokyeong-pc` |
| 실행기 | Docker executor, `privileged = false`, 호스트 디렉터리·Docker 소켓 마운트 금지, Owner 홈·자격 증명 접근 불가 |
| 위험 | MR 브랜치 코드가 Owner PC에서 실행된다(로컬 개발과 같은 신뢰 수준이지만 무인 실행). 의심 MR이 있으면 `HEAVY_RUNNER_TAG`를 기본값으로 되돌린다 |

## 9. 롤백 (Proposed)
| 경로 | 방법 | 조건 |
|---|---|---|
| 기본 | main 파이프라인의 수동 job `rollback:production`: `wrangler rollback [<version-id>]` + 사유 메시지. 버전 ID를 주지 않으면 직전 100% 배포 버전으로(Cloudflare 문서 — 검색 요약 기준) | 수동, Owner, 호스팅 runner, 운영 토큰(Editor는 롤백 가능 — 같은 출처) |
| 비상(CI 불가·분 소진) | Owner가 Cloudflare 대시보드의 Deployments에서 롤백, 또는 PC에서 Owner 본인 로그인으로 `wrangler rollback` | CI 비의존. 에이전트 수행 금지 |
| 재배포 | 이전 커밋으로 되돌리는 MR → 머지 → 수동 배포 | 코드 수준 복구 |

- GitLab 환경 화면의 "rollback(이전 배포 job 재실행)"은 쓰지 않는다 — 이전 artifact가 만료됐을 수 있고, "오래된 배포 job 방지"와 충돌한다.
- 2026-12-13 확인(Cloudflare Rollbacks 문서 원문): 롤백은 선택한 **버전**을 100%로 하는 새 배포를 만든다(정적 자산은 버전에 포함되어 함께 돌아감 — 단, 롤백 전에 열린 페이지가 새 버전 자산을 요청하는 version skew 가능). 제약: 최근 게시 **100개 버전**까지, 30일 지난 버전은 보존 정책으로 삭제될 수 있음, 대상 버전의 바인딩 리소스(KV·R2·Queue 등)가 삭제·변경되었으면 롤백 불가. 연결 리소스 자체는 롤백되지 않는다.
- 비대화형 플래그: `wrangler rollback <version-id> --message "..." -y`(`--yes`) — 2차 출처(workers-sdk 문서 미러) 기준, 설치 버전의 `--help`로 확인 후 `rollback:production`에 고정.

## 10. 컨테이너(Rust 서비스) 배포 메모 — Phase 2 (Proposed)
- wrangler `containers.image`가 **Dockerfile**을 가리키면 `wrangler deploy`가 로컬 Docker로 빌드해 Cloudflare 관리 레지스트리에 push한다 → **배포 job 안에서 스캔 안 된 이미지가 빌드**된다. `image`가 **레지스트리 참조**(Cloudflare 관리 레지스트리 `registry.cloudflare.com`, Docker Hub, Amazon ECR, Google Artifact Registry)이면 배포 시 Docker가 필요 없다. 사설 레지스트리는 `wrangler containers registries configure` 선행(2026-12-13, Cloudflare Image Management 문서 — 검색 요약 기준).
- 권고: 이미지 빌드(`cargo build --locked --release`, distroless·non-root — ADR-0007 §2.3) → SBOM → 취약점 스캔(Critical·High 차단, SEC-19) → 레지스트리 push를 별도 job으로 하고, 배포 job은 **사전 빌드 이미지 참조**만 배포한다(레지스트리 참조 지원은 확인됨). **digest(`@sha256:`) 고정 지원은 미확인** → Phase 2 PoC. 미지원이면 불변 태그(커밋 SHA) + 레지스트리 측 태그 덮어쓰기 금지로 대체. AP-004의 AWS 배치안(K4·N4)이 채택되면 ECR을 단일 원천으로 쓰는 안을 우선 검토.
- 호스팅 runner에서 Docker 빌드가 필요하면 docker-in-docker(privileged) 서비스가 필요하다 — 이 job에는 Cloudflare 토큰을 주지 않는다(빌드와 배포 job 분리).
- 컨테이너 Worker의 MR 미리보기는 alias 방식을 쓰지 않는다(§5.1 — 운영 바인딩·Durable Object 공유). Worker Previews 또는 staging 환경(ADR-0007 §2.4)으로.

## 11. 선택지 비교

### 11.1 배포 실행 주체
| 기준 | **A. GitLab CI + wrangler (채택, D-021a)** | B. Cloudflare Workers Builds(GitLab 연동) | C. PC에서 수동 `wrangler deploy` |
|---|---|---|---|
| 보안 | 배포 = CI 게이트 통과 후 수동 승인. 토큰은 GitLab 변수에 범위 제한 | push 시 Cloudflare가 직접 빌드·배포 → **CI 게이트 우회 경로**, GitLab 저장소 접근 권한을 Cloudflare 앱에 부여 | 게이트·감사 기록 없음, PC에 운영 토큰 |
| 안정성 | 파이프라인 단위 재현·기록 | Cloudflare 빌드 환경에 의존 | 사람 실수 |
| compute minutes | 사용(배포당 ~4분) | GitLab 분 미사용 | 미사용 |
| 표준·종속 | wrangler(CLI)만 → CI 제공자 교체 쉬움 | Cloudflare 빌드 서비스 종속 | — |

### 11.2 MR 미리보기 방식
| 기준 | **A. 별도 미리보기 Worker + `versions upload --preview-alias` (채택안)** | B. 운영 Worker에 alias | C. Worker Previews(`wrangler preview`) | D. 미리보기 없음 |
|---|---|---|---|---|
| 권한 분리 | **미리보기 토큰은 운영 Worker 불가** | 미리보기 토큰 = 운영 배포 권한 | 같은 Worker 권한 필요(확인 필요) | — |
| 성숙도 | Preview URLs GA(2025) | 동일 | **open beta(2026-09-22)** | — |
| 격리 | 정적 자산만이라 충분. 바인딩 있으면 운영 리소스 공유 | 운영 리소스 공유 | preview별 바인딩·시크릿 격리 | — |
| 정리 | alias는 버전 보존 정책까지 잔존 | 동일 | `preview delete` 지원 | — |
| Access | 미리보기 Worker의 workers.dev·Preview URLs 모두 보호 | 운영 Worker의 Preview URLs만 보호 | 적용 범위 확인 필요(제3자: 기본 공개) | — |

## 12. 결정의 결과
| 구분 | 내용 |
|---|---|
| 장점 | 배포 경로 1개(CI job), 수동 승인, 토큰 권한 분리(운영/미리보기, per-Worker). GitHub 대비 게이트 유지: lint·test·e2e·gitleaks·cargo-deny·SAST(JS/TS)·npm 취약점·라이선스. 표준 CLI(wrangler)·표준 이미지로 CI 제공자 종속 최소 |
| 비용 | Free 등급에서 보호 환경·승인 규칙이 없어 통제를 자격 증명 범위와 설정 조합으로 구성. Rust SAST 공백(보완 통제). compute minutes 한도가 빠듯함(§8). Owner의 1회 설정 작업(미리보기 Worker 생성, Access, 토큰 2개, 보호 설정) |
| 되돌리기 | `.gitlab-ci.yml`만 교체하면 다른 CI로 이동 가능(wrangler·스크립트는 그대로). 미리보기 Worker 방식 → Worker Previews 전환은 deploy job 1개 수정 |

## 13. 확인 필요 사항
| 항목 | 영향 | 확인 방법 |
|---|---|---|
| ~~gitlab.com Free compute minutes 400분·최상위 네임스페이스 단위~~ | §8 예산 | **해소(2026-12-13, 원문)**. 실사용량은 GitLab 사용량 화면에서 Owner가 관찰(D-022) |
| ~~"Pipelines must succeed"·"Prevent outdated deployment jobs"·"Masked and hidden" 변수의 Free 제공~~ | §6·§7 | **해소(2026-12-13, 원문)**: 세 문서 모두 페이지 Tier Free, 해당 섹션 등급 제한 없음. 설정 화면에서 실제 노출만 Owner가 확인 |
| ~~프로젝트 수준 변수 환경 범위의 Free 제공~~ | §6 이중 설계 | **해소(2026-12-13, 원문)**: Free 제공. §6 이중 설계는 유지(방어 심층) |
| 신규 계정 공용 runner 사용 전 본인 확인 요구 | 첫 파이프라인 실행 | Owner |
| SAST 템플릿 `semgrep-sast` 규칙 재정의 시 MR 파이프라인 실행·보고서 artifact 경로 | `sast:gate` | 첫 MR 파이프라인 |
| CodeQL CLI의 비공개 저장소 사용 조건(라이선스) | §4 C 배제 근거 | CodeQL 이용 약관 |
| 정적 자산 전용 Worker에서 `versions upload --preview-alias` 동작, alias 재사용(같은 MR 재업로드 시 alias 이동) | §5.1 | 부분 확인(2026-12-13, 검색 요약): alias는 업로드 시에만 생성, wrangler ≥ 4.21.0, 최근 1,000개 alias만 보존, alias가 버전 삭제를 막지 않음. **재사용 시 이동 여부는 미확인** → 미리보기 PoC |
| Access "Preview URLs" 보호가 미리보기 Worker의 모든 alias URL에 적용되는지 | G4 | PoC(인증 없는 요청이 2xx가 아님) |
| ~~`wrangler rollback`의 정적 자산 포함 여부·비대화형 플래그~~ | §9 | **해소(2026-12-13)**: §9 참조. wrangler 4.172.1 `--help`로 `-m/--message`·`-y/--yes`, `versions upload`의 `--tag`·`--message`·`--preview-alias` 확인(REVIEW-HP-020 §2) |
| wrangler `containers` 사전 빌드 이미지(digest) 참조 지원 | §10 | 레지스트리 참조는 지원 확인(검색 요약). **digest 고정만 미확인** → Phase 2 PoC |
| `pnpm audit`(pnpm 10.28.0)의 npm 감사 엔드포인트 의존 — 제3자 자료는 구 엔드포인트 폐지(2026-07-15)로 pnpm 10.x audit 중단을 보고. **이 조사 환경에서는 2026-12-13 실측으로 정상 동작**(취약 버전 lodash 4.17.20 → 6건 탐지, 종료 코드 1). 실패 시 대체: pnpm 11 상향(ADR-0011 개정) 또는 OSV-Scanner(체크섬 고정 바이너리) | `supply-chain:npm` | 첫 파이프라인 + 주기 확인 |

## 14. 출처 (조회 2026-12-13)
- GitLab 문서 원본(2026-12-13 재확인, `https://gitlab.com/gitlab-org/gitlab/-/raw/master/doc/…`): `ci/pipelines/compute_minutes.md`, `user/project/merge_requests/auto_merge.md`, `ci/pipelines/settings.md`, `ci/environments/deployment_safety.md`, `ci/variables/_index.md`, `ci/environments/_index.md`, `ci/environments/protected_environments.md`, `user/application_security/dependency_scanning/_index.md`, `user/application_security/secret_detection/secret_push_protection/_index.md`
- Cloudflare — Rollbacks 문서 원문(2026-12-13 재확인): https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/
- Cloudflare — Containers Image Management: https://developers.cloudflare.com/containers/platform-details/image-management/ , https://developers.cloudflare.com/changelog/post/2026-03-24-docker-hub-images/ — 검색 요약 기준
- Cloudflare — Preview URLs alias 규칙: https://developers.cloudflare.com/workers/versions-and-deployments/preview-urls/ — 검색 요약 기준(2026-12-13 재조회)
- `wrangler rollback` 플래그: https://www.mintlify.com/cloudflare/workers-sdk/commands/rollback (2차, 미러)
- Cloudflare — GitLab CI/CD(외부 CI): https://developers.cloudflare.com/workers/ci-cd/external-cicd/gitlab-cicd/ — 네트워크 정책으로 원문 직접 조회 불가, **검색 요약 기준**(CI는 `CLOUDFLARE_API_TOKEN`·`CLOUDFLARE_ACCOUNT_ID` 필요, 토큰은 배포 계정으로 제한, 저장소에 저장 금지, CI 비밀 저장소 사용)
- Cloudflare — Workers Builds GitLab 연동: https://developers.cloudflare.com/workers/ci-cd/builds/git-integration/gitlab-integration — 검색 요약 기준(push 시 자동 빌드·배포, Cloudflare 대시보드에서 GitLab 권한 부여)
- Cloudflare — Preview URLs: https://developers.cloudflare.com/workers/versions-and-deployments/preview-urls/ (`--preview-alias`, alias는 업로드 시에만 생성, 운영 리소스에 대해 실행, 버전 보존 정책에 따라 삭제, workers.dev 전용) — 검색 요약 기준
- Cloudflare — Workers Access: https://developers.cloudflare.com/workers/configuration/cloudflare-access/ , changelog 2025-10-03 one-click Access — 검색 요약 기준(workers.dev·Preview URLs에 Access, 계정 공통 "Cloudflare Workers Preview URLs" 정책)
- Cloudflare — Worker Previews(open beta): https://developers.cloudflare.com/changelog/post/2026-09-22-worker-previews/ , https://developers.cloudflare.com/workers/previews/ — 검색 요약 기준(wrangler ≥ 4.135.0)
- Cloudflare — per-Worker 권한: https://developers.cloudflare.com/changelog/post/2026-09-15-granular-worker-permissions/ , https://developers.cloudflare.com/workers/authorization/ — 검색 요약 기준(Editor = 수정·배포·롤백, 삭제 불가; 기존 Worker에만; Custom Domain은 미지원)
- Cloudflare — Rollbacks: https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/ — 검색 요약 기준
- GitLab — compute minutes: https://docs.gitlab.com/ci/pipelines/compute_minutes/ , https://about.gitlab.com/blog/ci-minutes-update-free-users/ (2020, 400분·최상위 네임스페이스) — 검색 요약 기준
- GitLab — 호스팅 Linux runner: https://docs.gitlab.com/ci/runners/hosted_runners/linux/ (small = 2 vCPU·8 GB, 비용 계수 1) — 검색 요약 기준
- GitLab — SAST: https://docs.gitlab.com/user/application_security/sast/ , Advanced SAST 추가 언어: https://docs.gitlab.com/user/application_security/sast/advanced_sast_ext/ (Rust beta) — 검색 요약 기준
- GitLab — Pipeline secret detection: https://docs.gitlab.com/user/application_security/secret_detection/pipeline — 검색 요약 기준
- GitLab — Protected environments(Premium): https://docs.gitlab.com/ci/environments/protected_environments — 검색 요약 기준
- GitLab — Protected branches(Free, 역할 단위): https://docs.gitlab.com/user/project/repository/branches/protected/ — 검색 요약 기준
- pnpm audit 엔드포인트: https://pnpm.io/cli/audit , https://jfrog.com/help/r/artifactory-npm-legacy-audit-api-endpoints-retired — 검색 요약 기준. 동작은 Architect 실측(위 §13)

## 15. 이력
| 일자 | 내용 |
|---|---|
| 2026-12-13 | 신규(Architect, D-021·D-021a·D-021b·D-021c). GitHub 시기 CI(`ci.yml`·`codeql.yml`·`deploy.yml`, RUN-03 C3-1~C3-14)를 GitLab으로 이식하는 기준 |
| 2026-12-13 | 확인 필요 재조사(Architect): GitLab 문서 원본으로 Free 등급 6건 확정(compute 400분·네임스페이스 합산, Pipelines must succeed, Prevent outdated deployment jobs, Masked and hidden, 프로젝트 변수 환경 범위 Free, Dependency Scanning·Secret push protection Ultimate). §9 롤백 제약(100개 버전·바인딩·version skew), §10 사전 빌드 이미지 레지스트리 참조 지원(digest 미확인). 확인 필요 16 → 8. 상태 변경 없음 |
| 2026-12-15 | **Superseded by ADR-0014**(D-036 GitLab 이전 취소) |
