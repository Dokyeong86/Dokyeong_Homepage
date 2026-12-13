# DEV-HANDOFF 2026-12-13 — HP-033 후속 m1: 런타임 역할 단언 (`ontology-pgdiff`)

- 근거: `REVIEW-HP-033-PGDIFF` m1(Architect, b2762ac), AP-003 부록 A §3
- 브랜치: `dev/hp-033-pgdiff-m1` (기준: PO 브랜치 526c1fe)
- 실행 위치: 클라우드 Claude Code 세션, 로컬 Docker PostgreSQL 17(기존 digest, 저장소 밖 데이터)

## 결론

RLS 시험이 `RESET ROLE` 실수 등으로 소유자·슈퍼유저 연결에서 공허하게 통과하는 경우를 막기 위해, 런타임 연결이 `pgdiff_runtime`이고 `rolbypassrls = false`, `rolsuper = false`인지 단언하도록 했다. P-D1~P-D5 5건 통과. `SET ROLE`을 일부러 뺀 변이에서 5건 모두 이 단언으로 실패하는 것을 확인했다. 부록 A의 `actor_policy_version` CHECK는 하네스 스키마와 문자열 그대로 같다.

## 변경 요약

| 파일 | 변경 |
|---|---|
| `crates/ontology-pgdiff/tests/support/mod.rs` | `pub async fn assert_runtime_role(&Client)` 추가: `SELECT current_user::text, r.rolbypassrls, r.rolsuper FROM pg_roles r WHERE r.rolname = current_user` → 역할명 = `pgdiff_runtime`, BYPASSRLS 아님, 슈퍼유저 아님. `Db::runtime()`이 `SET ROLE` 직후 호출(모든 시험 공통) |
| `crates/ontology-pgdiff/tests/pgdiff.rs` | P-D5 시작 시 명시적으로 호출 + 롤백된 트랜잭션 2건 뒤, "소유자는 전부 본다" 확인 직전에 재호출 |

## 부록 A CHECK 일치 확인

| 위치 | 정의 |
|---|---|
| `docs/architecture/proposals/AP-003-appendix-A-register-schema.md:129` | `actor_policy_version smallint CHECK ((actor = 'auto') = (actor_policy_version IS NOT NULL))` |
| `crates/ontology-pgdiff/sql/schema.sql:64` | `actor_policy_version smallint CHECK ((actor = 'auto') = (actor_policy_version IS NOT NULL))` |

## 검증

| 명령 | 결과 |
|---|---|
| `cargo fmt --all`, `cargo clippy -p ontology-pgdiff --all-targets -- -D warnings` | 통과 |
| `bash scripts/check-local.sh pgdiff`(임시 PG 17 컨테이너) | 5 passed, 12.8초 |
| 변이: `Db::runtime()`에서 `SET ROLE` 제거 | 5 FAILED — `session must run as pgdiff_runtime` (원복 후 작업 트리 clean 확인) |

## 보안 영향

시험 코드만 변경. 제품 코드·스키마·CI 정의 변경 없음. 시크릿 없음.

## Owner/PO 확인 필요

- 없음. 이 브랜치는 `dev/hp-017-fixes`와 독립(파일 겹침 없음)이라 순서 무관하게 반영 가능.
