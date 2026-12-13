# D-034 Dev 실행 위치 — Architect 검토 의견

> Architect agent, 2026-12-13. 대상: [`docs/pm/analysis/D-034-dev-cloud.md`](../../pm/analysis/D-034-dev-cloud.md)(PM·PO 권고: 하이브리드). 근거: ADR-0005 §1·§4·§4.1, ADR-0013 §5·§6·§7, BASELINE SEC-01·SEC-04·SEC-43·SEC-44, AP-007 §8, AP-008 §7.

## 1. 결론
- **PM 권고(하이브리드)에 동의한다. ADR-0005 §4.1·ADR-0013과 충돌하지 않는다** — 오히려 "Cloudflare 자격 증명은 클라우드 세션에 두지 않고 배포는 GitLab CI job으로만"(ADR-0005 §4.1, ADR-0013 §6, SEC-43)이라는 기존 원칙을 그대로 따르는 유일한 안이다.
- **HP-029 PoC(C1′·D1·G1b)는 CI job으로 수행 가능하다.** 단, 아래 §3 조건 5개가 필요하다. 가장 중요한 것은 **측정 위치**다 — GitLab SaaS runner(미국 리전으로 알려짐 — 확인 필요)에서 Worker를 호출하면 Worker가 미국 엣지에서 실행되어 서울 DB까지 태평양 왕복이 측정에 섞인다. 측정 코드는 **`locationHint: "apac-ne"`를 준 Durable Object 안에서** 돌려야 G1b 판정(T1)이 유효하다.
- PM과 이견 없음. 보완 의견만 §3·§4에 병기한다.

## 2. 충돌 검토
| 기준 | 하이브리드 안 | 판정 |
|---|---|---|
| ADR-0005 §4.1 — Cloudflare·AWS 자격 증명은 클라우드 세션에 두지 않음 | Cloudflare 토큰은 GitLab CI 변수에만, Dev 세션은 job 정의·결과 분석만 | 일치 |
| ADR-0005 §4.1 — GitLab push는 봇 계정(D-020-4) | 클라우드 Dev 세션도 같은 봇 토큰 사용 | 일치. **전용 클라우드 환경 생성이 선행 조건**(PM §5 확인 필요와 같은 의견) |
| ADR-0013 §5·§6 — 배포는 GitLab CI의 wrangler로만, 수동 승인, per-Worker 토큰 | PoC 배포도 CI job, 수동 실행 | 일치. PoC 전용 Worker·토큰 추가 필요(§3 C2) |
| ADR-0013 §7 / SEC-04 — `main` push 금지, 머지는 Owner | 변경 없음 | 일치 |
| SEC-43 — CI에서 LLM 에이전트 실행 금지 | PoC job은 측정 스크립트만 실행 | 일치 |
| D-023(Dev = Owner PC) | **변경 필요** → ADR-0005 개정 3, CLAUDE.md §2 문장, `.claude/agents/dev.md` | D-034 결정 사항 |

**보안상 새로 생기는 위험과 통제**: 클라우드 Dev 세션이 `.gitlab-ci.yml`을 수정할 수 있으므로 "PoC job이 토큰을 노출하도록 바꾸는" 경로를 봐야 한다. 통제는 이미 있다. (1) PoC 토큰은 **Protected 변수** → 보호 브랜치(`main`) 파이프라인에서만 노출, MR 파이프라인에는 없음. (2) `main` 반영은 Owner 머지뿐. (3) `check-ci-policy.ts`가 토큰 변수 사용 job을 고정. → 악의적 CI 변경은 Owner 리뷰를 통과해야 효력이 생긴다. 추가로 C5(정책 검사 확장)를 둔다.

## 3. PoC를 CI job으로 수행하기 위한 조건
| ID | 조건 | 이유 |
|---|---|---|
| C1 | **1회 설정은 Owner**: PlanetScale DB 생성(Cloudflare 청구, D-031), Hyperdrive 구성 생성(캐시 끔·`verify-full`), PoC Worker 이름 예약(`dokyeong-poc-db`, `dokyeong-poc-graph`) + Cloudflare Access(관리 경로) | Hyperdrive·DB 생성 권한은 계정 수준이라 CI 토큰 범위를 넓히게 된다. 생성은 사람이 한 번, CI는 배포만 |
| C2 | **PoC 전용 토큰**: per-Worker Editor(위 PoC Worker만), GitLab 변수 Protected·Masked·Hidden, **환경 범위 `poc`**(Free에서 프로젝트 변수 환경 범위 가능 — ADR-0013 §2 원문 확인). Hyperdrive 바인딩 배포에 추가 권한이 필요한지는 **확인 필요**(필요하면 Hyperdrive Read만 추가) | 운영·미리보기 토큰과 분리(SEC-43) |
| C3 | **측정은 서울 근처에서**: 측정 하네스를 Durable Object(`locationHint: "apac-ne"`)에 두고 CI job은 시작·결과 수집만. DO 안에서 `performance.now()`로 종단 간(Worker 측 → Hyperdrive → PG) 지연 측정. 보조로 Owner PC(한국)에서 같은 엔드포인트를 호출해 사용자 관점 지연 1회 기록(PC 전용 확인 항목) | GitLab runner 위치와 무관하게 판정 조건(T1) 재현. 위치 힌트는 최선 노력 — 실제 실행 colo를 결과에 함께 기록(`request.cf.colo`) |
| C4 | **데이터 적재는 DB 안에서**: G1b 합성 그래프(10⁵·10⁶ 노드)는 PoC Worker 관리 경로가 `generate_series` SQL을 Hyperdrive로 실행해 생성(DB 자격 증명이 CI에 없음). C1′ 이벤트 시나리오도 Worker가 Wasm으로 생성 | DB 비밀번호를 CI 변수로 두지 않기 |
| C5 | **CI 정책 확장**: `poc:*` job 규칙 = `main`의 web(수동) 파이프라인만, `when: manual`, `resource_group: poc`, 태그 리터럴 SaaS, `environment: poc`, PoC 토큰 변수는 `poc:*`에서만, 결과는 JSON artifact(7일). `check-ci-policy.ts`에 규칙·단위 테스트 추가. PoC 종료 시 job·Worker·DB·토큰 삭제(정리 체크리스트) | SEC-43 확장, PoC 잔존물 방지 |

**CI 시간(D-022)**: PoC job은 수동·단발(배포 1분 + 측정 수 분 예상, DO 안 측정이라 runner는 대기만) — 월 400분 예산에 대한 영향은 작을 것으로 추정(첫 실행 후 실측).

## 4. PM 분석에 대한 보완 의견
| PM 문서 항목 | Architect 의견 |
|---|---|
| "성능 측정: 공유 vCPU 잡음" | 동의. 단 HP-029의 판정 지표(T1)는 **네트워크 지배적**이라 클라우드 세션 CPU 잡음의 영향이 작다. 고정 하드웨어 측정은 알고리즘 상한(노드 20만·2초) 재확인에만 필요 |
| "PC 전용 확인" | Dev Container 빌드, L1 데스크톱, **한국 내 사용자 관점 지연 1회**(C3 보조)를 체크리스트에 추가 권고 |
| "§5 전용 환경 분리" | **필수로 격상** — ADR-0005 §4.1(개정)은 봇 토큰을 이 저장소 전용 환경에만 두도록 요구 |

## 5. 결정 시 Architect 후속
- ADR-0005 개정 3(실행 위치 표: Dev = 클라우드 세션, 실환경 = CI job, PC = 체크리스트), HP-029 PoC 브리프의 기술 제약(C1~C5, DO 측정 하네스 설계), ADR-0013 §5에 `poc:*` job 클래스 추가.
