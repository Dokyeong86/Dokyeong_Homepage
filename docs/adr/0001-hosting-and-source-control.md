# ADR-0001 호스팅 Cloudflare, 형상관리·CI/CD GitHub (개정 3 — D-036)

- 상태: **Accepted** — §0 개정 3(Owner 결정 **D-036**, 2026-12-15): 호스팅 Cloudflare(D-000) 유지, **형상관리·CI/CD = GitHub + GitHub Actions**(gitlab.com 이전 취소). 이하 §1~§4(gitlab.com 전제)는 **D-036으로 대체된 기록**
- 일자: 2026-12-12 (개정 2: 2026-12-13)
- 결정자: Owner (Architect 초안)
- 관련 Duet: D-000, D-003(계정·도메인 — 미결, 배포 활성화만 차단), D-021, D-021a, D-021c, D-021d
- 관련: ADR-[0005](0005-autonomous-development-loop.md)(개정 1), ADR-[0007](0007-runtime-platform.md), ADR-[0013](0013-cicd-gitlab-cloudflare.md)(신규), BASELINE SEC-01·02·03·04·12·43

## 0. 개정 3 결론 (D-036, 2026-12-15 — 현재 유효)

| 역할 | 위치 | 결정 |
|---|---|---|
| 원본 저장소 | **GitHub** `Dokyeong86/Dokyeong_Homepage` | 모든 변경은 PR → Owner 머지. `main` 보호(rulesets: PR 필수·필수 체크 `ci-ok`·force push·삭제 금지) — D-020-1, 공개 범위별 제약은 ADR-0014 §3 |
| CI/CD | **GitHub Actions** | ADR-0014(ADR-0013 대체) |
| 운영 서빙 | **Cloudflare** | 배포는 GitHub Actions job의 wrangler로만, Workers Builds 미사용(원칙 유지) |
| 개발·에이전트 실행 위치 | ADR-0005 §1(D-023·D-034 미결) | 클라우드 세션은 Claude GitHub App으로 역할 브랜치에 push |
| 저장소 이전 | **없음**(D-021d 취소) | — |

## 1. (기록 — D-036으로 대체) 결론

| 역할 | 위치 | 결정 | 상태 |
|---|---|---|---|
| 개발 환경 | **Owner PC** | 사람·에이전트(Claude Code) 모두 PC에서 작업. 에이전트는 PC에서만 실행(ADR-0005) | Accepted (D-021, D-021c) |
| 원본 저장소(source of truth) | **gitlab.com** | 모든 변경은 MR → Owner 머지. GitHub `dokyeong86/dokyeong_homepage`는 이전 시점 기록으로만 남김(§3) | Accepted (D-021) |
| CI/CD | **gitlab.com CI/CD** | 검사·빌드·미리보기·운영 배포 모두 `.gitlab-ci.yml`. 세부는 ADR-0013 | Accepted (D-021, D-021a) |
| 운영 서빙 | **Cloudflare** 개발자 플랫폼(Workers·정적 자산, Phase 2부터 Containers) | 배포는 GitLab CI job의 wrangler로만. Cloudflare Workers Builds(Git 연동)는 쓰지 않는다 — CI 게이트를 거치지 않는 두 번째 배포 경로가 생기기 때문 | Accepted (D-000, D-021a) |
| 저장소 이전 | Owner 수행 | gitlab.com "GitHub에서 가져오기"로 Owner가 직접 이전. 에이전트는 외부 계정·저장소 설정을 바꾸지 않는다 | Accepted (D-021d) |

```
[Owner PC] ── git push(브랜치) ──▶ [gitlab.com] ── MR 파이프라인(검사·미리보기) ──▶ Owner 머지
  Claude Code 에이전트                 │                                              │
  (PC에서만 실행)                       └── main 파이프라인 성공 ── 수동 승인 job ──▶ [Cloudflare] 운영
```

## 2. 배경
- 2026-12-12 최초 결정은 "Cloudflare 호스팅 + GitHub 형상관리"였다(§6 이력).
- 2026-12-13 Owner가 형상관리·CI/CD를 gitlab.com으로 전면 이전하기로 결정했다(D-021). 역할은 PC = 개발, gitlab.com = 원본·CI/CD, Cloudflare = 운영 서빙으로 나눈다.
- Cloudflare 호스팅 결정과 그 결과(ADR-0002·0003·0007의 엣지 런타임·Containers 구조)는 바뀌지 않는다. 바뀌는 것은 저장소 위치, CI 도구, 배포 자격 증명 보관 위치, 에이전트 실행 위치다.

## 3. 이전 후 GitHub 저장소 처리 (Proposed)

| 항목 | 권고 | 이유 |
|---|---|---|
| GitHub 저장소 | gitlab.com 첫 main 파이프라인 성공 확인 후 **Archive(읽기 전용)** | 원본이 둘이면 어느 쪽이 진실인지 흐려진다. 미러링(GitLab→GitHub push mirror)은 하지 않는다 |
| GitHub Actions·시크릿 | Actions 비활성화, 등록된 시크릿이 있으면 삭제(D-003 미결로 Cloudflare 토큰은 미등록 상태로 파악 — Owner 확인 필요) | 보관 저장소에서 오래된 워크플로가 실행되거나 토큰이 남는 것을 막는다 |
| `.github/` 디렉터리 | gitlab.com 저장소에서 HP-020 MR로 삭제(이력은 git에 남음). GitHub 전용 설정(Dependabot, CodeQL, CODEOWNERS 문법)은 GitLab 대응물로 대체(ADR-0013) | GitLab은 `.github/`를 읽지 않으므로 남겨 두면 "작동하는 설정"으로 오해된다 |
| 복원 기준점 | 이전 직전 GitHub main SHA를 GitLab에 태그(`github-final`)로 남김 — 권고, Owner 선택 | 이전 전후 비교·감사 |
| 외부 연동 | Vercel 연동 해제(D-003-4)는 이전과 무관하게 유지 | — |

## 4. 이전 순서 (Proposed — 세부 절차는 HP-020 Owner 가이드)
1. Owner: gitlab.com 프로젝트 생성("GitHub에서 가져오기", 비공개 권장 — 공개 여부는 제품 결정, 확인 필요).
2. Owner: ADR-0013 §7 저장소 보호 설정 적용(보호 브랜치, "Pipelines must succeed" 등).
3. Owner: PC의 `origin`을 gitlab.com으로 변경, 에이전트용 자격 증명 발급(ADR-0005 §4).
4. 에이전트: HP-020 브랜치를 gitlab.com에 push → 첫 MR 파이프라인 확인 → Owner 머지 → 첫 main 파이프라인 성공.
5. Owner: GitHub 저장소 Archive(§3). 배포 변수 등록은 D-003 결정 후(ADR-0013 §6).

## 5. 결정의 결과
| 구분 | 내용 |
|---|---|
| 장점 | 원본·CI/CD·배포 게이트가 한 곳(gitlab.com)에 모인다. 배포 경로가 CI job 하나로 고정된다(Workers Builds 미사용). 에이전트 실행이 PC로 한정되어 클라우드 CI에 LLM 자격 증명을 두지 않는다 |
| 비용 | GitHub 고유 기능 대체 필요 — CodeQL(→ GitLab SAST + Rust 보완 통제), dependency-review(→ `pnpm audit` + 라이선스 검사), Dependabot(→ Renovate). gitlab.com Free 등급 제약(보호 환경·승인 규칙은 Premium, compute minutes 월 한도) — ADR-0013 §2 |
| 되돌리기 | 저장소는 git 그대로 이동 가능(GitHub 보관본 + `github-final` 태그). CI 정의만 다시 작성하면 된다. Cloudflare 배포는 wrangler 기반이라 CI 제공자와 독립적이다 |

## 6. 확인 필요 사항
- 사용 기능별 Cloudflare 요금제(Free / Paid) — D-003
- gitlab.com Free 등급의 기능·한도(compute minutes, 프로젝트 수준 변수 환경 범위 등) — ADR-0013 §2·§13
- gitlab.com 신규 계정의 공용 runner 사용 전 본인 확인(카드·전화) 요구 여부 — 확인 필요

## 7. 이력
| 일자 | 내용 |
|---|---|
| 2026-12-12 | 최초(Owner 지시, D-000): Cloudflare 호스팅, 소스는 GitHub `dokyeong86/dokyeong_homepage`, Vercel 제거(HP-002). 배포는 PR별 preview + main 머지 시 production, 자격 증명은 GitHub Secrets 계획. GitHub 시기에 GitHub Actions(`ci.yml`, `codeql.yml`, `deploy.yml` — 배포는 비활성 초안), Dependabot, CODEOWNERS, 브랜치 보호 문서(`docs/dev/BRANCH_PROTECTION.md`)를 운영 |
| 2026-12-12 | 갱신: D-001a(v3) 이후 데이터 계층은 관리형 PostgreSQL 중심([ADR-0003](0003-data-storage.md) 개정 2), 실행 구조는 [ADR-0007](0007-runtime-platform.md). Cloudflare 호스팅·GitHub 결정 자체는 유지 |
| 2026-12-13 | **개정 2 (Architect, D-021)**: 형상관리·CI/CD를 gitlab.com으로 전면 이전. 역할 분리(PC 개발·gitlab.com 원본·Cloudflare 서빙), Workers Builds 미사용, 운영 배포 수동 승인, GitHub 보관 처리(§3 Proposed). CI/CD 세부는 ADR-0013 신설 |
| 2026-12-15 | **개정 3(Architect, Owner 결정 D-036)**: 형상관리·CI/CD = GitHub + GitHub Actions(gitlab.com 이전 취소), §0 신설, §1~§4는 대체된 기록 |
