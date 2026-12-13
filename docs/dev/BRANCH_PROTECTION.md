# main 보호·머지 조건 설정 절차 (gitlab.com) — Owner 수행

- 작성: Dev agent, 2026-12-12(GitHub판, HP-007) → 2026-12-13 **GitLab판으로 개정**(HP-020, D-021). 에이전트는 GitLab·Cloudflare 설정을 바꾸지 않는다. 아래는 Owner가 gitlab.com 웹 화면에서 수행할 단계다.
- 기준: ADR-0013 §7(저장소 보호 설정) 표 그대로, BASELINE SEC-04·SEC-43. 이전 전체 절차(가져오기·변수·Cloudflare)는 [GITLAB-MIGRATION.md](GITLAB-MIGRATION.md).
- GitHub 시기 설정(Ruleset, 필수 체크 7개, `.github/CODEOWNERS`)은 폐기되었다. 이전 내용은 git 이력에서 볼 수 있다.
- **화면 이름·메뉴 위치·요금제별 제공 여부는 2026-12-13 기준이며 직접 조회하지 못했다 — 모두 "확인 필요".** 화면에 항목이 없으면 그 사실을 MR 또는 DUET에 남긴다.

## 0. 사전 조건

1. 프로젝트 가져오기 완료(GITLAB-MIGRATION §2), 구성원 = Owner 1인(Owner 역할).
2. `.gitlab-ci.yml`(HP-020)이 main에 머지되어 MR 파이프라인이 한 번 이상 돈 상태. 파이프라인이 없는 상태에서 "Pipelines must succeed"를 켜면 머지가 막힐 수 있다(확인 필요).

## 1. ADR-0013 §7 설정 표

| 설정 | 값 | 화면(확인 필요) | 통제 |
|---|---|---|---|
| 구성원 | Owner 1인(Owner 역할). 에이전트는 Owner 토큰(`api` 제외: `read_api`·`read_repository`·`write_repository`, ≤ 90일)으로 push만 — ADR-0005 §4 | Manage → Members | SEC-04 |
| 보호 브랜치 `main` | Allowed to merge = **Maintainers**, Allowed to push and merge = **No one**, Allowed to force push = **끔** | Settings → Repository → Protected branches | SEC-04 |
| 머지 조건 | **Pipelines must succeed** 켬, **Skipped pipelines are considered successful 끔**, **All threads must be resolved** 켬 | Settings → Merge requests → Merge checks | SEC-04 |
| 머지 방식 | **Merge commit with semi-linear history**(MR이 main 최신 위에 있어야 머지), squash 권장(Encourage) | Settings → Merge requests → Merge method / Squash commits | ADR-0013 §3.3 |
| 파이프라인 일반 | Auto-cancel redundant pipelines 켬, **Prevent outdated deployment jobs** 켬, 보호 브랜치 별도 캐시(Use separate caches for protected branches) 켬, Public pipelines 끔, 프로젝트 job 제한시간 30분 | Settings → CI/CD → General pipelines | ADR-0013 §3.4·§5.3 |
| 공개 범위 | 비공개 권장(공개 여부는 제품 결정 — 확인 필요) | Settings → General → Visibility | — |
| CODEOWNERS | `.gitlab/CODEOWNERS`(`* @<Owner GitLab 사용자명>`) — Free에서는 리뷰 알림용(승인 강제는 Premium) | 저장소 파일 | SEC-04 |
| Runner | 인스턴스(호스팅) runner 사용. 프로젝트 runner(PC)는 ADR-0013 §8.3 조건에서만(비배포 MR job, 태그 `dokyeong-pc`, 태그 없는 job 실행 끔) | Settings → CI/CD → Runners | SEC-43 |

## 2. 승인 규칙이 없는 이유 ("Owner 머지 = Owner 리뷰")

- GitLab Free에는 MR 승인 규칙·Code Owner 승인 강제·보호 환경(배포 승인)이 없다(Premium — 확인 필요). 에이전트 MR은 Owner 계정 토큰으로 push되므로, 승인 강제를 켤 수 있어도 "본인 승인" 문제가 생긴다(GitHub판 A안과 같은 판단).
- 대체 통제(BASELINE SEC-04):
  1. main 직접 push 아무도 불가 + force push 금지 → 모든 변경은 MR.
  2. Pipelines must succeed + 건너뛴 파이프라인 성공 간주 끔 → MR 파이프라인(최소 `secrets-scan` 1개 job)이 통과해야 머지.
  3. 머지 권한 = Maintainer = Owner 1인 → 머지 행위 자체가 Owner 확인.
  4. 에이전트 토큰에 `api` scope 없음 → 에이전트는 MR 머지·job 실행(수동 배포 버튼 포함)을 할 수 없다.
  5. 운영 배포는 main 파이프라인의 수동 job(`deploy:production:web`) — 실행자는 Owner.

## 3. 배포 관련 설정 (HP-020 `.gitlab-ci.yml`과 맞물림)

- **Prevent outdated deployment jobs** 켬: 오래된 파이프라인의 수동 배포 버튼으로 새 버전을 덮어쓰지 않게 한다. GitLab 환경 화면의 "Rollback(이전 배포 job 재실행)"은 쓰지 않는다 — 롤백은 `rollback:production` 또는 Cloudflare 대시보드(ADR-0013 §9).
- 보호 브랜치 별도 캐시: main·배포 파이프라인이 MR 브랜치가 쓴 캐시를 읽지 않게 한다(GitLab 기본값 — 꺼져 있지 않은지만 확인).
- "Run pipelines in the parent project for merge requests from forks"(fork MR을 부모 프로젝트에서 실행)는 켜지 않는다 — fork MR이 이 프로젝트 변수를 받지 않게(ADR-0013 §6).
- CI/CD 변수(이름·보호·범위)는 [GITLAB-MIGRATION.md §5.3](GITLAB-MIGRATION.md).

## 4. 확인 방법

1. 로컬에서 `git push origin HEAD:main` → protected branch 오류로 거부.
2. 문서 1줄 변경 MR → 파이프라인에 `secrets-scan`만 생성되고, 통과 전에는 머지 버튼이 비활성.
3. 리뷰 스레드를 하나 열어 두면 머지 불가, 해결하면 머지 가능.
4. main이 MR보다 앞서 있으면 rebase 전까지 머지 불가(semi-linear).
5. `.gitlab/CODEOWNERS`의 자리표시를 실제 사용자명으로 바꾼 뒤, 파일 화면에 문법 오류 표시가 없는지 확인(확인 필요).
6. 결과(완료 일자·화면에 없던 항목)를 HP-020 MR 또는 DUET에 기록하도록 PM에 알린다.
