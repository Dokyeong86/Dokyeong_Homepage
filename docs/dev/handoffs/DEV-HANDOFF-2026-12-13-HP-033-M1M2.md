# DEV-HANDOFF 2026-12-13 — HP-033 ①② ontology-core 리뷰 후속 (REVIEW-HP-022 M1·M2)

- 근거: `docs/architecture/reviews/REVIEW-HP-022.md` §3·§4 Q1·§5, AP-003 §3.5·§5.1·§5.2(개정), PO 지시(작업 순서 ①② → ③)
- 브랜치: `dev/hp-033-ontology-fixes` (기준: PO 브랜치 39af7ac)
- 실행 위치: 클라우드 Claude Code 세션

## 결론

M1(적용 가능 특징만 총점 분모)과 M2(거부 쌍을 품는 연결 요소의 Auto 간선 전부 비활성)를 구현했다. 리뷰 예시 4개(10,000 / 9,700 / 7,900 / 이름만=Suggest)와 "어떤 이벤트 순서에서도 거부 쌍은 User 간선 경로로만 합쳐진다" 속성 테스트를 추가했고, 이전 규칙으로 되돌리는 변이를 각각 검출했다. ③(`plan(event) -> Vec<RegisterOp>` + PG 차분 시험)은 다음 작업.

## 변경 요약

| 파일 | 변경 |
|---|---|
| `src/identity.rs` | 특징별 적용 가능 조건(EmailExact: 양쪽 이메일 / EmailDomain: 양쪽 비공용 도메인 / NameSimilarity: 양쪽 이름 / SameSourceId: 양쪽에 같은 제공자의 source_id), 총점 = 적용 가능 특징만, 0개면 `NoMatch`. `FeatureScore.applicable` 추가(`#[serde(default = true)]` — 이전 증거 호환) |
| `src/graph.rs` | `Dsu`(최소 ID가 루트) 도입, `merge_components()`: User 요소 → 사용자가 이미 합친 거부 쌍 무시 → Auto 추가 후 남은 거부 쌍을 품는 요소의 Auto 간선 전부 비활성 → 최종 요소. `is_merge_active`·`AutoMergeRejected` 진단이 새 규칙을 따름 |
| `tests/scenarios.rs` | M1 7건(예시 4 + 적용 가능 0개 + 같은 제공자 다른 레코드 + 이전 JSON 호환), M2 2건(리뷰의 A–B 거부/B–C User/C–A Auto 사례와 사용자 우선, 다른 요소의 Auto 간선은 유지), 기존 도메인 테스트를 `applicable` 기준으로 갱신 |
| `tests/properties.rs` | M2 속성 테스트(밀집 생성기: 엔터티 5, 병합·거부·취소 위주, 순서 섞기 + 독립 오라클) |
| `tests/golden/entities_merged.json` | `"applicable": true` 필드 추가 |
| `docs/dev/ONTOLOGY-CORE.md` | 편차 #7·#8을 개정 내용으로 갱신, 테스트 수 |

## 검증

| 명령 | 결과 |
|---|---|
| `cargo fmt --all -- --check`, `cargo clippy --workspace --all-targets --locked -- -D warnings` | ok |
| `PROPTEST_CASES=256 cargo test -p ontology-core --locked` | 52 passed(단위 14, 골든 2, 가드 2, 속성 7, 시나리오 27) |
| `bash scripts/check-local.sh secrets ts rust`(wasm32 빌드·domain-deps·cargo-deny 0.22.3·gitleaks 포함) | exit 0 |

### 변이 시험

| 변이 | 검출 |
|---|---|
| M2를 이전 규칙(정확한 거부 쌍만 비활성)으로 되돌림 | `m2_rejected_pairs_only_join_through_user_edges`(속성) |
| 사용자 병합의 거부 우선 무시 | `m2_rejection_disables_every_auto_edge_of_the_component` |
| M1을 이전 규칙(모든 특징 분모)으로 되돌림 | M1 시나리오 5건 |
| `applicable`을 항상 true로 기록 | M1 시나리오 5건 + 도메인 테스트 |

## 편차·확인 필요

1. **직렬화 변경**: `MatchEvidence`에 `applicable` 필드가 추가되어 골든이 바뀌었다. AP-003 §7은 직렬화 변경 시 `schema_version` 증가를 요구하지만, 저장된 이벤트가 아직 없고 새 필드는 기본값(`true` = 이전 규칙의 의미)으로 이전 JSON을 그대로 읽으므로 `schema_version`은 1로 유지했다 — Architect 확인 필요.
2. 9,700·7,900·9,500 예시를 정확히 재현하려고 Jaro-Winkler 점수가 정확히 9,000·3,000·9,500인 이름 쌍(`facb/fhacib`, `abcdefghij/baklmnopqr`, `abcdefgh/abcdefgx`)을 썼다(사람 이름이 아님 — 테스트 목적).
3. 거부 쌍이 사용자 병합으로 이미 이어진 경우 그 거부는 무시된다(AP-003 §3.5 개정 (2)) — 이 경우 관련 Auto 간선도 다시 활성화됨을 테스트로 고정.

## Owner 조치

- 없음.
