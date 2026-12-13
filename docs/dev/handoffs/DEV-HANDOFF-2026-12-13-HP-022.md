# DEV-HANDOFF 2026-12-13 — HP-022 `crates/ontology-core` (AP-003)

- 브리프: `docs/pm/briefs/DEV-LOCAL-01.md` T2
- 브랜치: `dev/hp-022-ontology-core` (기준: `claude/tender-ramanujan-e9yruj` @ 66edb4f)
- 커밋: `926b980` feat(ontology) 본 구현, 이 문서 커밋
- 상세 기록: `docs/dev/ONTOLOGY-CORE.md`(AC 대응표, 성능, 해석·편차 15항목, 의존성 기록)
- 실행 위치: 클라우드 Claude Code 세션(Owner PC 아님, T0 인계 참조)

## 결론

AC-O-01~11을 충족하는 `crates/ontology-core`를 구현했다. 순서 무관 결정성(P1)·병합 취소 복원(P2)·멱등(P3)·수렴(P4)·교차 소유자 거부(P5)를 속성 기반 테스트 256건씩으로 검증했고, native·wasm32 빌드, clippy, cargo-deny, 도메인 의존성 검사, `check-local.sh all`이 모두 통과했다. **AP-003·ADR-0012가 Proposed 상태**라는 점과 매칭 기본 가중치 해석(아래 확인 필요 1)은 Architect·Owner 확인이 필요하다.

## 변경 요약

| 영역 | 변경 |
|---|---|
| `crates/ontology-core`(신규) | ID(`RelationId`·`EventId`·`ReplicaId`·`MergeId`·`SuppressionId`), `EntityKind`·`RelationKind`(정의역/치역), 검증 값 타입(`PropertyValue`·`EmailAddress`·`UrlText`), HLC(48+16bit, drift 5분), `Event`·12개 페이로드, `Graph`(접기·조회), `Command`(엄격 검증), `identity`(정수 Jaro-Winkler, 근거 기록 매칭) |
| `crates/domain-core` | `define_id!` 매크로 공개(+serde 정규 문자열), Provenance 확장(`source_id`·`fetched_at` 이름 변경, `scope`·`confidence`·`transform_version` 추가, `ProviderId` 검증 newtype), `BoundedText`·`Confidence`·`ValueError`, `Timestamp` serde |
| `crates/ports` | `IdSource` 포트 추가(ports → ontology-core 의존) |
| CI·로컬 검사 | `rust` job: `rustup target add wasm32-unknown-unknown`, `cargo build -p ontology-core --target wasm32-unknown-unknown --locked`, `PROPTEST_CASES=256`. `check-local.sh`도 동일 |
| 기타 | `.prettierignore`에 골든 JSON 경로(바이트 단위 비교) |

## 검증

| 명령 | 결과 |
|---|---|
| `cargo fmt --all -- --check` | ok |
| `cargo clippy --workspace --all-targets --locked -- -D warnings` | ok |
| `PROPTEST_CASES=256 cargo test --workspace --locked` | 72 passed / 0 failed (ontology-core 43, domain-core 16+doctest 1, ports 4, 기타 기존) |
| `cargo build -p ontology-core --target wasm32-unknown-unknown --locked` | ok (debug 6초, release 8초) |
| `bash scripts/check-domain-deps.sh` | ontology-core 정상 트리 12 crates, 금지 crate 0 |
| `cargo deny --locked --all-features check` (0.22.3) | advisories·bans·licenses·sources ok |
| `bash scripts/check-local.sh all` | exit 0, 62초 (e2e 134 passed 포함) |
| `cargo run --release -p ontology-core --example perf` | 10만 이벤트 접기 중앙값 192 ms, `neighbors` 1,000회 19.8 ms, RSS +104 MiB |

### 변이 시험 (브리프 요구 아님, 테스트가 결함을 잡는지 확인)

| 변이 | 검출한 테스트 |
|---|---|
| 속성 LWW가 첫 쓰기 유지(순서 의존) | P1, P3, P4 |
| `apply`의 소유자 검사 제거 | P5 |
| 병합 취소 무시 | P2 |
| 강한 식별자 없이 자동 병합 | AC-O-08 |
| 사용자 삭제 우선 규칙 제거 | 시나리오 2건 |
| `src/`에 `HashMap` 추가 | AC-O-06 가드 |
| 이벤트 필드 직렬화 이름 변경 | 골든 테스트 |
| 중복 이벤트 재접기 | 검출 안 됨 — 접기가 멱등이라 동작 변화가 없는 등가 변이 |

## 편차

`docs/dev/ONTOLOGY-CORE.md` §4 표 15항목. 주요 항목:

1. `Url(UrlText)` newtype, `PropertyValue` 인접 태그 직렬화(`{"type":…,"value":…}`), `SuppressionId` 추가.
2. `EntityRestored`는 OrderKey가 더 작은 사용자 삭제를 해제(페이로드에 관측 목록이 없어 HLC 인과로 해석).
3. 성능 측정은 `cargo test --release` 대신 `examples/perf.rs`.
4. `*-wasm` crate를 만들지 않았으므로 `pnpm-workspace.yaml`의 `workers/*`, `wasm-bindgen-cli` 고정은 보류(브리프 "첫 `*-wasm` crate 도입 시" 조건 미해당).
5. 브리프 원칙(dev.md: Proposed ADR 의존 작업은 중단·보고)과 달리 진행 — PO 브리프가 명시 배정했기 때문. Owner 확정 결과에 따라 수정 가능.

## 확인 필요

1. **매칭 기본값**: `total = Σ(score×weight)/Σ(weight)`를 문자 그대로 적용하면 기본 가중치(6/6/1/3)에서 이메일 단독 일치 = 3,750으로 제안 임계(6,000)에도 못 미친다. 자동 병합에는 이메일 + 소스 ID + 이름이 거의 모두 필요. 의도인지, 데이터가 없는 특징을 분모에서 빼야 하는지 Architect 확인 필요.
2. 메모리: 이벤트 1건당 약 1 KiB. Cloudflare Workers 메모리 한도(128 MB로 알려짐 — 확인 필요) 안에서 대규모 그래프를 한 번에 올리기 어렵다. Phase 4 스냅숏·압축 설계에 반영 필요.
3. schema.org 정렬(`Project`·`Task`·`Topic`) — ADR-0012 확인 필요 사항 그대로.
4. wasm32에서의 실행 시간·바이너리 크기 — `*-wasm` crate(PoC C1′)에서 측정.

## Owner 조치

- 없음(외부 리소스·설정 변경 없음). ADR-0012 승인 여부는 기존 Duet 흐름대로.

## 후속 제안

- 파생 캐시 증분 갱신(쓰기·조회 혼합 부하 대비).
- Architect: AP-003 §4 해석 항목(§4 표 4~9) 확정 후 문서 개정.
