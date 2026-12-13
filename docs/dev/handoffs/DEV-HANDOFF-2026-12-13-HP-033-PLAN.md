# DEV-HANDOFF 2026-12-13 — HP-033 ③ 1단계: `plan(event) → RegisterOp` + CI 내장 PG 평가

- 근거: AP-003 부록 A(§0·§2·§2.1·§6·§7), PO 지시(③ 첫 확인 = CI 내장 PG 지원 여부)
- 브랜치: `dev/hp-033-register-plan` (기준: `dev/hp-033-ontology-fixes` — ①② 위에 쌓음)
- 실행 위치: 클라우드 Claude Code 세션

## 결론

1. **CI 내장 PG(PGlite 0.6.3) 평가**: RLS `FORCE` + `app.current_user_id()`(42501), `ON CONFLICT … DO UPDATE … WHERE (행 비교)` LWW, UUID 바이트 순서 비교, advisory lock·`hashtextextended`, `sha256` 모두 동작. 단 **엔진이 PostgreSQL 19.0**(운영 대상 17과 다름)이고 **단일 연결**이라 P-D3(병렬 트랜잭션)을 시험할 수 없다 → CI는 PostgreSQL 17 서비스 컨테이너(digest 고정) 권고. 평가는 저장소 밖 임시 디렉터리에서만 했다(저장소 의존성 추가 없음).
2. **`ontology_core::plan(owner, &Event) -> Result<Plan, ApplyError>`** 구현: 부록 A §2.1 매핑표 그대로, `Graph::apply`와 같은 거부 규칙(공통 `validate_event`로 추출). 차분 시험(P-D1~D5)과 SQL·`resolve_*` 추출은 **하네스 결정 후** 진행.

## 변경 요약

| 파일 | 변경 |
|---|---|
| `src/plan.rs`(신규) | `Plan { event: EventRow, ops }`, `EventRow`(payload·해시 제외 — 아래 편차 1), `RegisterOp` 12종, `ChannelState`, `channel_text`(`user`/`p:<id>`/`derived`), `target_key`(`p|…`/`r|…`/`k|…`), `type_tag`, `plan()` |
| `src/graph.rs` | 수락 규칙을 `validate_event(owner, event)`로 추출(`apply`·`plan` 공용, 동작 동일) |
| `src/kind.rs`, `src/value.rs` | `EntityKind`·`RelationKind`·`PropertyKey::as_str()`(serde 이름과 같음 — 테스트로 고정) |
| `tests/plan.rs`(신규) | 매핑표 전체, EventRow, 채널·target_key 형식, 속성 4건: `plan`과 `apply`의 거부 결과 동일(외부 소유자·외부 provenance·schema_version 0~2·자기 병합), `type_tag` = serde `type`, `target_key` 단사성, OrderKey 전달·`RefreshCanonical` 정확히 1회·마지막 |

## 검증

| 명령 | 결과 |
|---|---|
| `cargo clippy --workspace --all-targets --locked -- -D warnings`, `cargo fmt --check` | ok |
| `PROPTEST_CASES=256 cargo test -p ontology-core` | 61 passed(단위 16, 골든 2, 가드 2, plan 7, 속성 7, 시나리오 27) |
| `bash scripts/check-local.sh secrets ts rust` | exit 0 (wasm32 빌드·domain-deps·cargo-deny·gitleaks 포함) |

## 편차

1. **`EventRow.payload_json`·`content_hash` 제외**: 코어 정상 의존성은 domain-core·uuid·serde·thiserror만(AC-O-03)이라 JSON 직렬화(serde_json)·SHA-256을 코어에 넣지 않았다. 어댑터가 `serde_json::to_string(&event.payload)`(골든과 같은 직렬화)와 해시를 만든다 — 부록 A §2 주석("코어는 정규 바이트만 제공해도 됨")보다 한 단계 더 어댑터로 넘긴 것. Architect 확인 필요.
2. `plan`은 소유자를 인자로 받는다(`plan(owner, &event)`) — `OwnerMismatch` 판정에 필요. 두 소유자를 받는 공개 함수 없음(AC-O-07 가드 통과).
3. `Channel`은 별도 타입 대신 기존 `SourceKind`를 쓰고 텍스트 표현만 `channel_text`로 제공.

## 결정 필요 (PO/Architect)

- 차분 시험 하네스: (a) Rust 통합 테스트 + PG 드라이버 crate(신규 dev 의존성) + PG 17 서비스 컨테이너 — **권고**(proptest 축소 그대로, wasm-bindgen 도입을 C1′까지 미룸), (b) Node 테스트 + `ontology-wasm`(wasm-bindgen 도입) + PG, (c) Rust가 JSON을 내보내고 Node가 SQL 적용·비교.
- CI에 PG 17 서비스 컨테이너를 쓰면 `.gitlab-ci.yml` `rust` job 변경·CI 분 증가(ADR-0013 §8) — 정책 검사 영향 확인 필요.

## Owner 조치

- 없음.
