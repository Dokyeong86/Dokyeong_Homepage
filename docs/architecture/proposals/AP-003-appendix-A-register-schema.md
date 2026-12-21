# AP-003 부록 A — 서버 레지스터 스키마: `RegisterOp`·PostgreSQL 테이블·단조 SQL (HP-033 ③)

> Architect agent, 2026-12-13. 상태: **Proposed**(초안 — PoC C1′에서 확정). 근거: [AP-003](AP-003-ontology-core.md) §3.5·§1 서버 실행 경로, [REVIEW-HP-022](../reviews/REVIEW-HP-022.md) Q3, ADR-[0003](../../adr/0003-data-storage.md) §3.2·§3.3·§10, BASELINE SEC-25·SEC-44.
> 목적: Workers(128 MB/isolate)에서 사용자 전체 `Graph`를 적재하지 않고, **이벤트 1건을 레지스터 갱신 연산으로 바꿔 PG가 순서와 무관하게 같은 결과를 내도록** 적용한다. 메모리 내 `Graph` 접기와 **같은 관측 상태**가 나와야 한다(차분 시험, §6).

## 0. 결론
| 항목 | 결정(초안) |
|---|---|
| 핵심 성질 | 모든 쓰기 연산은 **멱등·교환 가능·단조**(LWW = 더 큰 OrderKey만 덮어씀, 집합 = 삽입만) → 같은 사용자 이벤트를 **동시·임의 순서로 적용해도 같은 상태**. 그래서 레지스터 갱신에는 사용자별 잠금이 **필요 없다** |
| 예외 | 병합 대표(`entity_canonical`)는 연결 요소 계산 결과(비단조) → `RefreshCanonical` 연산 1종만 사용자별 advisory lock 아래에서 **전체 재계산**(입력은 병합 간선·거부 쌍뿐 — 크기 작음) |
| 순서 키 | `OrderKey = (hlc BIGINT, replica_id UUID, event_id UUID)` — PG 행 비교 `(a,b,c) > (x,y,z)` |
| 코어 API | `ontology_core::plan(&Event) -> Result<Plan, ApplyError>`(순수 함수, `apply`와 같은 검증), `Plan = { event_row, ops: Vec<RegisterOp> }` |
| 읽기 | 레지스터 테이블 + 뷰 + 엔터티 단위 소량 데이터를 Wasm 해석기(`resolve_*`)에 넘겨 `facts`·`neighbors` 계산 — 읽기도 사용자 전체 적재 없음 |

## 1. `OrderKey`와 PG 타입 정합
| 항목 | 규칙 | 확인 |
|---|---|---|
| `hlc` | `u64`(48 bit ms + 16 bit logical) → `BIGINT`. 2⁶³ 미만이므로 부호 문제 없음(서기 약 10889년까지) | — |
| `replica_id`·`event_id` | `UUID`. Rust `Uuid`의 `Ord`는 16바이트 사전식, PG `uuid` 비교도 바이트 비교(`uuid_cmp` = memcmp — PG 소스 기준) | **차분 시험 P-D2로 실측 확인** |
| 비교 | `(hlc, replica_id, event_id)` 행 비교. 모든 LWW 테이블은 이 세 열을 `ok_hlc, ok_replica, ok_event`로 보관 | — |

## 2. `RegisterOp` 정의 (Rust 스케치 — 구현은 Dev)
```rust
pub struct Plan { pub event: EventRow, pub ops: Vec<RegisterOp> }

pub struct EventRow {               // events 테이블 1행
    pub owner: OwnerId, pub id: EventId, pub replica: ReplicaId, pub hlc: Hlc,
    pub schema_version: u16, pub type_tag: &'static str,
    // payload_json·content_hash는 코어에 두지 않는다(2026-12-13 수용 — AC-O-03, 코어에 serde_json·SHA-256 비도입). 어댑터가 생성.
}
// 정규 직렬화 규칙(결정): ontology-core 타입을 **Rust serde_json(compact, 필드 = 선언 순서)으로 직렬화한 바이트**가 유일한 정규형이며,
// 기준은 crates/ontology-core/tests/golden/*.json. 이 바이트는 Rust 어댑터 crate(ontology-wasm·ontology-pgdiff)만 만든다 —
// TS는 payload JSON을 직접 만들거나 재직렬화하지 않고 Wasm이 돌려준 바이트를 그대로 저장·해시한다. content_hash = SHA-256(그 바이트)
// (TS는 WebCrypto, Rust 시험은 dev 의존성). jsonb 재직렬화로 해시를 다시 계산하지 않는다(§7).

pub enum Channel { UserInput, Provider(ProviderId), Derived }   // SourceKind와 동일, 텍스트 표현 "user" | "p:<id>" | "derived"

pub enum RegisterOp {
    /// (entity, channel) LWW: 주장 또는 제공자 출처 삭제
    EntityChannel { entity: EntityId, channel: Channel, ok: OrderKey, state: ChannelState, provenance: Provenance },
    /// 사용자 삭제(집합 삽입)
    UserTombstone { entity: EntityId, ok: OrderKey },
    /// 사용자 복원(최대값 레지스터)
    UserRestore { entity: EntityId, ok: OrderKey },
    /// 속성 (entity, key, channel) LWW. value = None은 채널 값 제거
    Property { entity: EntityId, key: PropertyKey, channel: Channel, ok: OrderKey, value: Option<PropertyValue>, provenance: Provenance },
    /// 관계 OR-Set
    RelationAdd { relation: RelationId, src: EntityId, dst: EntityId, kind: RelationKind, ok: OrderKey, provenance: Provenance },
    RelationRemove { relation: RelationId },
    /// 병합 간선 OR-Set + 거부 쌍 집합
    MergeAdd { merge: MergeId, a: EntityId, b: EntityId, actor: MergeActor, evidence: MatchEvidence, ok: OrderKey },
    MergeRevert { merge: MergeId },
    MergeReject { a: EntityId, b: EntityId },          // a < b로 정규화
    /// 억제 OR-Set
    SuppressionAdd { suppression: SuppressionId, target: FactRef, target_key: String, ok: OrderKey },
    SuppressionLift { suppression: SuppressionId },
    /// 비단조 파생값 재계산 표시(병합 관련 연산이 하나라도 있으면 plan 끝에 1개)
    RefreshCanonical,
}
pub enum ChannelState { Asserted { kind: EntityKind }, Tombstoned }
```

### 2.1 이벤트 → 연산 매핑
| 이벤트 | 연산 |
|---|---|
| `EntityAsserted { entity, kind, provenance }` | `EntityChannel { channel = provenance.source, state = Asserted{kind} }` |
| `EntityTombstoned` (provenance = `UserInput`) | `UserTombstone` |
| `EntityTombstoned` (그 외) | `EntityChannel { state = Tombstoned }` |
| `EntityRestored` | `UserRestore` |
| `PropertySet` | `Property` |
| `RelationAdded` / `RelationRemoved` | `RelationAdd` / 관측 태그마다 `RelationRemove` |
| `EntitiesMerged` / `MergeReverted` / `MergeRejected` | `MergeAdd` / `MergeRevert`×n / `MergeReject` + `RefreshCanonical` |
| `FactSuppressed` / `SuppressionLifted` | `SuppressionAdd` / `SuppressionLift`×n |
| `Opaque` | 연산 없음(`events` 행만 — 전방 호환, AP-003 §3.2) |

`plan`은 `Graph::apply`와 **같은 거부 규칙**(`OwnerMismatch`·`SchemaTooNew`·`InvalidPayload`)을 적용한다. 거부되면 `events`에도 쓰지 않는다.

## 3. PostgreSQL 테이블 (`ontology` DB, 모두 `user_id` 선두 키 + RLS `FORCE`)
```sql
-- 공통: 모든 테이블에 RLS FORCE + 정책 USING/WITH CHECK (user_id = app.current_user_id()) (SEC-25)
--   app.current_user_id(): 범위 미설정·빈 문자열이면 오류 42501 (ADR-0003 §3.3, POC-G1A §5-1)

CREATE TABLE events (
  user_id uuid NOT NULL, event_id uuid NOT NULL,
  replica_id uuid NOT NULL, hlc bigint NOT NULL,
  schema_version smallint NOT NULL, type text NOT NULL,
  payload jsonb NOT NULL, content_hash bytea NOT NULL CHECK (octet_length(content_hash) = 32),
  received_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, event_id)
);
CREATE INDEX ON events (user_id, hlc, replica_id, event_id);      -- 재생·동기화 순서

CREATE TABLE entity_channel (            -- LWW
  user_id uuid, entity_id uuid, channel text,
  ok_hlc bigint NOT NULL, ok_replica uuid NOT NULL, ok_event uuid NOT NULL,
  state text NOT NULL CHECK (state IN ('asserted','tombstoned')),
  kind text,                               -- state='asserted'일 때만
  provenance jsonb NOT NULL,
  PRIMARY KEY (user_id, entity_id, channel)
);
CREATE TABLE entity_kind_last (          -- kind는 "가장 큰 OrderKey의 주장" — 삭제 후에도 유지(AP-003 §3.5)
  user_id uuid, entity_id uuid,
  ok_hlc bigint NOT NULL, ok_replica uuid NOT NULL, ok_event uuid NOT NULL,
  kind text NOT NULL,
  PRIMARY KEY (user_id, entity_id)
);
CREATE TABLE user_tombstone (user_id uuid, entity_id uuid, ok_hlc bigint, ok_replica uuid, ok_event uuid,
  PRIMARY KEY (user_id, entity_id, ok_event));
CREATE TABLE user_restore (user_id uuid, entity_id uuid, ok_hlc bigint, ok_replica uuid, ok_event uuid,
  PRIMARY KEY (user_id, entity_id));     -- 최대값

CREATE TABLE property_register (         -- LWW
  user_id uuid, entity_id uuid, key text, channel text,
  ok_hlc bigint NOT NULL, ok_replica uuid NOT NULL, ok_event uuid NOT NULL,
  value jsonb,                             -- NULL = 채널 값 제거
  provenance jsonb NOT NULL,
  PRIMARY KEY (user_id, entity_id, key, channel)
);

CREATE TABLE relation_add (user_id uuid, relation_id uuid, src_id uuid NOT NULL, dst_id uuid NOT NULL,
  kind text NOT NULL, ok_hlc bigint, ok_replica uuid, ok_event uuid, provenance jsonb NOT NULL,
  PRIMARY KEY (user_id, relation_id));
CREATE INDEX ON relation_add (user_id, src_id, kind) INCLUDE (dst_id, relation_id);   -- 인덱스만으로 탐색(POC-G1A: 10⁶ 노드 3홉 p95 24.5 → 7.0 ms)
CREATE INDEX ON relation_add (user_id, dst_id, kind) INCLUDE (src_id, relation_id);
CREATE TABLE relation_removed (user_id uuid, relation_id uuid, PRIMARY KEY (user_id, relation_id));

CREATE TABLE merge_edge (user_id uuid, merge_id uuid, a uuid NOT NULL, b uuid NOT NULL,
  actor text NOT NULL CHECK (actor IN ('auto','user')),
  actor_policy_version smallint CHECK ((actor = 'auto') = (actor_policy_version IS NOT NULL)),  -- MergeActor::Auto{policy_version} 복원(REVIEW-HP-033-PGDIFF ②)
  evidence jsonb NOT NULL,
  ok_hlc bigint, ok_replica uuid, ok_event uuid, PRIMARY KEY (user_id, merge_id));
CREATE TABLE merge_reverted (user_id uuid, merge_id uuid, PRIMARY KEY (user_id, merge_id));
CREATE TABLE merge_rejected (user_id uuid, a uuid, b uuid, CHECK (a < b), PRIMARY KEY (user_id, a, b));

CREATE TABLE suppression (user_id uuid, suppression_id uuid, target jsonb NOT NULL, target_key text NOT NULL,
  ok_hlc bigint, ok_replica uuid, ok_event uuid, PRIMARY KEY (user_id, suppression_id));
CREATE INDEX ON suppression (user_id, target_key);
CREATE TABLE suppression_lifted (user_id uuid, suppression_id uuid, PRIMARY KEY (user_id, suppression_id));

CREATE TABLE entity_canonical (           -- 파생(비단조) — RefreshCanonical만 씀
  user_id uuid, entity_id uuid, canonical_id uuid NOT NULL,
  PRIMARY KEY (user_id, entity_id));
CREATE TABLE canonical_state (user_id uuid PRIMARY KEY, refreshed_at_event uuid, refreshed_at timestamptz NOT NULL);

CREATE TABLE outbox (user_id uuid, event_id uuid, topic text, created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, event_id, topic));  -- 검색 색인·(트리거 시) 그래프 프로젝션용(AP-008)
```
- `target_key`: `FactRef`의 정규 문자열(예: `p|<entity>|<key>|<channel>`, `r|<src>|<dst>|<kind>`, `k|<entity>`) — 코어가 생성(조회 시 억제 판정 인덱스).
- `channel` 텍스트: `user` / `p:<provider_id>` / `derived`.
- `entity_canonical`에 없는 엔터티는 자기 자신이 대표.

## 4. 단조 SQL 템플릿 (한 트랜잭션, `SET LOCAL app.user_id` 선행 — SEC-25)
```sql
-- (1) 이벤트 행: 중복·충돌 판정
INSERT INTO events (user_id, event_id, replica_id, hlc, schema_version, type, payload, content_hash)
VALUES ($u, $e, $r, $h, $v, $t, $p, $c)
ON CONFLICT (user_id, event_id) DO NOTHING
RETURNING event_id;
-- 반환 0행 → SELECT content_hash … : 같으면 Duplicate(이후 연산 생략·커밋), 다르면 ConflictingDuplicate(롤백·격리·경보)

-- (2) LWW 업서트 (entity_channel / entity_kind_last / property_register / user_restore 공통 형태)
INSERT INTO property_register AS r (user_id, entity_id, key, channel, ok_hlc, ok_replica, ok_event, value, provenance)
VALUES ($u, $ent, $key, $ch, $h, $r, $e, $val, $prov)
ON CONFLICT (user_id, entity_id, key, channel) DO UPDATE
SET ok_hlc = excluded.ok_hlc, ok_replica = excluded.ok_replica, ok_event = excluded.ok_event,
    value = excluded.value, provenance = excluded.provenance
WHERE (excluded.ok_hlc, excluded.ok_replica, excluded.ok_event) > (r.ok_hlc, r.ok_replica, r.ok_event);
-- entity_kind_last는 state='asserted'인 EntityChannel 연산에서만 함께 실행

-- (3) 집합 삽입 (user_tombstone / relation_add / relation_removed / merge_edge / merge_reverted /
--     merge_rejected / suppression / suppression_lifted / outbox)
INSERT INTO relation_removed (user_id, relation_id) VALUES ($u, $rel) ON CONFLICT DO NOTHING;

-- (4) RefreshCanonical (병합 관련 연산이 있을 때만)
SELECT pg_advisory_xact_lock(hashtextextended($u::text, 0));
-- 입력: merge_edge LEFT JOIN merge_reverted, merge_rejected (사용자 단위, 소량)
-- → Wasm resolve_canonical(edges, rejections) (AP-003 §3.5 개정 규칙 M2와 동일 함수)
-- → DELETE FROM entity_canonical WHERE user_id = $u; INSERT … (요소별 대표 = 최소 EntityId)
-- → UPDATE canonical_state
```
- (2)·(3)은 교환·멱등이라 **동시 트랜잭션 간 잠금 불필요**. PK 충돌 시 PG 행 잠금으로 직렬화될 뿐 결과는 같다.
- (4)만 사용자별 잠금. 두 트랜잭션이 병합 이벤트를 동시에 넣어도, 잠금 아래에서 커밋된 전체 간선 집합으로 재계산하므로 마지막 계산이 항상 최신 집합을 반영(READ COMMITTED에서 잠금 획득 후 읽기).
- Hyperdrive 트랜잭션 풀링 규칙(ADR-0003 §10): 위 전체가 **한 트랜잭션**, 세션 수준 상태 없음.

## 5. 읽기 경로 (사용자 전체 적재 없음)
| 조회 | SQL | Wasm 해석 |
|---|---|---|
| 엔터티 가시성 | `entity_channel`(살아 있는 `asserted` 채널 존재) AND NOT(사용자 삭제 중 `ok > user_restore.ok` 존재) | — (SQL 뷰 `entity_visible`) |
| `facts(entity)` | 대표의 요소 구성원(`entity_canonical`)의 `property_register`·`entity_kind_last`·살아 있는 관계 + 해당 `target_key` 억제 | `resolve_facts(rows)` — 채널 우선순위(UserInput > Provider 최대 OrderKey > Derived)와 억제 표시를 코어와 동일 규칙으로 |
| `neighbors(entity, 1)` | 요소 구성원 기준 `relation_add` − `relation_removed` − 억제 − 대표 치환 | `resolve_neighbors(rows)` 정렬·중복 제거 |
| `entities_of_kind` | `entity_kind_last` + `entity_visible` + Kind 억제 제외 + 대표 단위 중복 제거 | — |

해석 함수는 `Graph` 조회 함수와 **같은 내부 로직을 공유**하도록 코어에서 추출(입력이 "엔터티 단위 레지스터 행"인 순수 함수). 현재는 `Graph::from_registers`가 이 역할을 하며, 엔터티 단위 부분 적재 형태는 C1′에서 확정(REVIEW-HP-033-PGDIFF ④). **진단(KindConflict 등)은 인메모리 전용** — 레지스터에는 마지막 kind만 있으므로 서버 경로 결과에 포함하지 않는다(③).

## 6. 차분 시험 (HP-033 ③ 수용 기준 초안)
| ID | 내용 |
|---|---|
| P-D1 | proptest 이벤트 집합(AP-003 P1 생성기 재사용) → (a) `Graph` 접기, (b) 무작위 순서·무작위 중복으로 `plan` + SQL 적용 → **관측 상태 덤프가 동일**(`facts`·`neighbors`·`canonical`·`entities_of_kind`) |
| P-D2 | `OrderKey` 비교 정합: 무작위 키 쌍에 대해 Rust `Ord`와 PG 행 비교 결과 동일(UUID 바이트 순서 포함) |
| P-D3 | 동시성: 같은 사용자 이벤트를 2~4개 병렬 트랜잭션으로 적용 → P-D1과 같은 결과 |
| P-D4 | 충돌 중복: 같은 `event_id`·다른 내용 → 두 번째 트랜잭션 롤백, 상태 불변 |
| P-D5 | RLS: 다른 `app.user_id`로는 0행(교차 사용자 누수 0) |
| 실행 환경 | **결정(2026-12-13, Architect): 선택지 (a)** — Rust 통합 시험 전용 crate `crates/ontology-pgdiff`(`publish = false`, 라이브러리 소비자 없음, `tests/`만) + dev 의존성 `tokio-postgres` 0.7.19(2026-12-03, MIT OR Apache-2.0, MSRV 1.85)·workspace `tokio` + **PostgreSQL 17 서비스 컨테이너(digest 고정)**. 근거: P-D3(병렬 트랜잭션) 가능, 운영과 같은 PG 17(PGlite는 PG 19·단일 연결), proptest 축소 그대로, wasm-bindgen 도입은 C1′까지 보류. 도메인 crate 제한: `ontology-core`의 의존성은 변하지 않음(새 crate에만 추가, `check-domain-deps.sh` 대상 아님). CI: 별도 job `rust:pgdiff`(check stage, `saas-linux-small-amd64`, timeout 15m, `PROPTEST_CASES=64`), 규칙 = WEB · (MR·MAIN) + `changes`: `crates/ontology-core/**/*`, `crates/ontology-pgdiff/**/*`, `crates/domain-core/**/*`, `Cargo.lock`, `.gitlab-ci.yml` — `rust` job에 합치지 않음(서비스 컨테이너 분 절약, D-022). `check-ci-policy.ts` job 목록·이미지 digest 규칙에 추가. cargo-deny·3일 규칙은 기존 게이트로 검사. TS 드라이버 경로는 C1′(실제 Hyperdrive)에서 따로 검증 |

## 7. 확인 필요
- PGlite(또는 대안)의 RLS·`ON CONFLICT … WHERE`·행 비교 지원, CI 시간
- `hashtextextended` advisory lock 키 충돌 확률 수용(사용자 ID 해시 64bit — 충돌 시 직렬화만 늘어남, 정합성 영향 없음)
- `payload jsonb` 저장 시 정규 직렬화와 해시 재계산 차이(해시는 원문 바이트 기준으로 계산·저장, jsonb 재직렬화로 재계산하지 않음)

## 8. 변경 이력
| 일자 | 내용 |
|---|---|
| 2026-12-13 | 신규(Architect, HP-033 ③ 요청) |
| 2026-12-13 | POC-G1A 반영: RLS 정책 함수 `app.current_user_id()`, `relation_add` INCLUDE 인덱스 |
| 2026-12-13 | §6 차분 시험 하네스 결정: (a) Rust `crates/ontology-pgdiff` + tokio-postgres + PG17 서비스 컨테이너, 별도 CI job |
| 2026-12-13 | §2 `EventRow`에서 `payload_json`·`content_hash` 제외 수용(HP-033 plan), 정규 직렬화 주체·규칙 명시 |
| 2026-12-13 | REVIEW-HP-033-PGDIFF 반영: `merge_edge.actor_policy_version`, 진단 = 인메모리 전용, 해석 함수 추출 C1′ 연기 |
