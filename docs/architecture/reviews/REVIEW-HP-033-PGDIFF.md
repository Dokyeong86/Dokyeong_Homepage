# REVIEW-HP-033-PGDIFF — PG 차분 시험 하네스·`Graph` 레지스터 통일

- 리뷰어: Architect agent, 2026-12-13
- 대상: PO 브랜치 `ce0f623`(병합)·`fb07c60`, [DEV-HANDOFF-HP-033-PGDIFF](../../dev/handoffs/DEV-HANDOFF-2026-12-13-HP-033-PGDIFF.md)
- 기준: [AP-003 부록 A](../proposals/AP-003-appendix-A-register-schema.md) §2~§6, AP-003 §3.5, ADR-0003 §3.3·§10, ADR-0011 §4.2, BASELINE SEC-25

## 1. 판정: **승인** — blocker 0, major 0, minor 1, nit 1

`Graph` 접기를 `plan()` 연산 적용으로 통일해 **인메모리 모델과 PG 모델이 같은 코드(`RegisterState::apply`·`resolve_canonical`)로 정의**되었다. 서버·로컬 의미가 갈라질 위험을 구조적으로 없앤 변경이라 부록 A의 의도보다 낫다.

## 2. 재현 (이 세션)
| 확인 | 결과 |
|---|---|
| `PROPTEST_CASES=256 cargo test -p ontology-core --locked` | 64 통과 |
| `bash scripts/check-local.sh pgdiff`(임시 PG 17 컨테이너, digest 고정) | P-D1~P-D5 **5 통과**(22초) |
| RLS 시험 역할 | 수퍼유저 연결 후 `SET ROLE pgdiff_runtime`(NOLOGIN·NOBYPASSRLS·비소유) — RLS가 실제로 적용되는 조건에서 시험함 확인 |
| `kind` 해석 | `entity_kind_last`(주장만의 LWW, 삭제 후에도 유지)가 그대로 — AP-003 §3.5와 일치 |
| 미실행 | `cargo deny`(이 환경 미설치) — CI `supply-chain:rust`가 `Cargo.lock` 변경 시 게이트 |

## 3. 요청 ①~⑥ 판정
| # | 항목 | 판정 | 근거·조치 |
|---|---|---|---|
| ① | `Graph` = `RegisterState`, 접기 = `plan()` 적용. 동작 변화: Kind 사실 = **현재 주장 중인 채널만**, `source_ids` = 채널별 현재 레코드 | **수용** | 제공자가 엔터티를 삭제한 채널은 더 이상 그 종류를 "주장"하지 않으므로 사실 목록에서 빠지는 것이 의미상 맞다. 엔터티의 종류 해석(`entity_kind_last`)은 변하지 않는다. 채널 내 과거 이력은 이벤트 로그의 몫(REVIEW-HP-022 #14와 같은 원칙). AP-003 §4 `facts` 설명에 반영 |
| ② | `merge_edge.actor_policy_version` 열 | **수용** | `MergeActor::Auto { policy_version }` 복원에 필요. 부록 A §3에 반영(`actor='auto'`일 때 NOT NULL, `user`일 때 NULL — CHECK) |
| ③ | P-D1 덤프에서 diagnostics 제외 | **수용** | 진단(KindConflict 등)은 주장 이력 전체가 필요한 **인메모리 전용** 정보로 정의. 서버에서 필요해지면 `events`에서 질의로 계산(별도 결정). 부록 A §5·§6에 명시 |
| ④ | `resolve_facts`·`resolve_neighbors` 추출을 C1′로 연기 | **수용** | `Graph::from_registers`가 같은 의미를 제공하고 P-D1이 이를 검증. Worker의 엔터티 단위 부분 적재 형태는 C1′에서 확정(부록 A §5 그대로) |
| ⑤ | `tokio-postgres` 0.7.19 + 전이 44개(pgdiff dev 전용) | **수용** | ADR-0011 §4.2 허용 행과 일치, 3일 규칙 충족(최신 2026-12-10), `ontology-core` 정상 트리 불변(12 crates). cargo-deny 재확인은 CI 게이트 |
| ⑥ | CI `rust:pgdiff`(서비스 digest 고정, `trust` 인증) | **수용(조건 m1)** | 서비스는 job 전용 네트워크·일회성 DB·시크릿 없음 → `trust` 수용. 경로 조건·`rust` job에서 `--exclude`도 결정대로 |

## 4. 지적
| ID | 심각도 | 지적 | 조치 |
|---|---|---|---|
| m1 | minor | 시험 하네스가 수퍼유저 연결에서 `SET ROLE`로 내려가는 구조라, 시험 코드가 `RESET ROLE`을 실수로 호출하면 RLS 시험이 무력화될 수 있다 | P-D5에 "현재 역할 = `pgdiff_runtime`, `rolbypassrls = false`"를 단언하는 검사 1줄 추가(각 세션 시작 시) |
| n1 | nit | 성능 변화(접기 192 → 245 ms, RSS 104 → 77 MiB) | 수용. 메모리 감소가 Workers 한도 관점에서 더 중요. 기록만 |

## 5. 결론
HP-033 ③ 완료로 본다(m1은 소규모 후속). C1′에서 TS 드라이버 + Hyperdrive 경로를 같은 P-D1 덤프 기준으로 검증하면 서버 경로가 닫힌다.
