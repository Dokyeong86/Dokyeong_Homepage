# AP-003 Ontology 코어(`crates/ontology-core`) 설계 명세

> Architect agent, 2026-12-13. 인계: `docs/pm/briefs/RUN-05-handoff.md` B1. 상태: **Proposed** — 결정 요약은 [ADR-0012](../../adr/0012-ontology-core.md)(Proposed), Owner 승인 전 Accepted 아님.
> 근거: ADR-[0003](../../adr/0003-data-storage.md) §3·§4, [0008](../../adr/0008-service-contracts.md) §2, [0009](../../adr/0009-local-compute-l1-hybrid.md), [0011](../../adr/0011-monorepo-and-toolchain.md) §4.2·§5, `docs/pm/VISION.md` §3, BASELINE SEC-20.
> 이 문서는 **구현 가능한 명세**다. 코드 블록은 타입·시그니처 스케치이며 구현은 Dev 담당. 이름은 그대로 쓰고, 따를 수 없으면 구현 전에 Architect 확인을 받는다.

## 0. 결론 (선택 요약)

| # | 결정 항목 | 선택 | 기각안 | 핵심 근거 |
|---|---|---|---|---|
| 1 | ID 형식 | **UUIDv7**(RFC 9562), 생성은 어댑터(포트) | ULID | `uuid` crate가 이미 도메인 허용 목록(ADR-0011 §4.2)·`domain-core`에 있음. 신규 의존성 0, PostgreSQL `uuid` 타입 그대로 |
| 2 | 인과 순서 | **HLC**(Hybrid Logical Clock) 64-bit, 동률은 `(hlc, replica_id, event_id)` 전순서 | Lamport | 기기 간 시계 차가 있어도 인과 보존 + 벽시계 근접성(사용자에게 "언제" 표시, LWW 직관) — ADR-0003 §4 초안과 일치 |
| 3 | 속성 충돌 | **출처 채널별 LWW 레지스터**, 읽기 시 해석 규칙(사용자 입력 > 최신 제공자) | 엔터티 단일 LWW | 출처별 값을 잃지 않아야 "사실의 출처" 조회·근거 노출이 가능(VISION §3) |
| 4 | 관계 충돌 | **OR-Set(add-wins)** + 사용자 **억제(suppression)** | remove-wins | 동시성 의미론은 add-wins가 데이터 유실이 없음. 사용자 삭제가 커넥터 재동기화에 덮이는 문제는 CRDT가 아닌 억제 사실로 해결(§3.5) |
| 5 | 동일성 병합 | **병합 간선 집합(OR-Set) → 연결 요소 = 동일 엔터티**, 대표 ID는 요소 내 최소 `EntityId` | 데이터 재기록(rewrite) 병합 | 병합 취소가 간선 제거 한 번으로 정확히 복원, 동시 병합도 교환 법칙 성립 |
| 6 | 순서 무관 결정성 | 상태 = **이벤트 집합의 함수**(적용 순서·중복과 무관) | 인과 전달 전제 | L1 동기화(ADR-0009)에서 순서 보장 없이 수렴 |
| 7 | 테넌트 격리 | 그래프 인스턴스 = 단일 `OwnerId`, 교차 소유자 이벤트는 **적용 거부**, 두 소유자를 받는 API 없음 | 런타임 필터 | SEC-20을 타입·API 형태로 강제 |
| 8 | 신규 의존성 | 정상 의존성 **serde만 추가**(허용 목록 내), 테스트 전용 `proptest` 1.12.0·`serde_json` 1.0.157(dev) 제안 | `strsim`, `unicode-normalization` | 이름 유사도는 crate 내부 구현(Jaro-Winkler, §5.3), 유니코드 정규화는 어댑터 책임 |

## 1. crate 경계

| 항목 | 규칙 |
|---|---|
| 위치·이름 | `crates/ontology-core`, 패키지명 `ontology-core`(ADR-0011 §2) |
| 금지 | I/O, async 런타임, 시계 읽기, 난수 생성, 로깅 초기화. `scripts/check-domain-deps.sh` 대상(이미 경로 포함) |
| 정상 의존성 | `domain-core`(내부), `uuid`(workspace), `serde`(workspace, derive), `thiserror`(허용 목록, 버전은 workspace에 추가 — ADR-0011 §4.2 2.0.21) |
| dev 의존성 | `proptest` 1.12.0(MIT OR Apache-2.0, MSRV 1.88, 2026-10-10 게시 — crates.io API 2026-12-13 조회), `serde_json` 1.0.157(ADR-0011 §4.2 허용, dev 한정) |
| 빌드 대상 | native + `wasm32-unknown-unknown`. CI: `cargo build -p ontology-core --target wasm32-unknown-unknown --locked`(HP-020 `rust` job에 추가 — `rustup target add` 필요). `uuid`는 `v7` 생성 기능을 켜지 않으므로 wasm에서 `getrandom` 불필요 |
| **서버 실행 경로(REVIEW-HP-022 Q3)** | Workers 메모리는 128 MB/isolate(Wasm 포함). 측정 약 1 KiB/이벤트 → **Worker에서 사용자 전체 `Graph`를 적재하지 않는다.** 서버 쓰기는 순수 함수 `plan(event) -> Vec<RegisterOp>`(이벤트 → 레지스터 갱신 연산)를 PG가 단조·교환 가능한 SQL(`ON CONFLICT … WHERE excluded.order_key > current.order_key` 등)로 적용. `Graph`는 로컬 모드·재구축(Containers)·차분 시험 기준 모델용. 레지스터 스키마·SQL: [부록 A](AP-003-appendix-A-register-schema.md) |
| 시간·ID 공급 | 포트로 주입: `trait Clock { fn now_millis(&self) -> i64 }`, `trait IdSource { fn new_event_id(&mut self) -> EventId; fn new_entity_id(&mut self) -> EntityId; ... }` — 정의 위치 `crates/ports`, 구현은 어댑터. 코어 API는 값(`Hlc`, ID)을 인자로만 받는다 |
| `unsafe` | 금지(workspace lint) |

## 2. 타입

### 2.1 식별자
```rust
pub use domain_core::UserId as OwnerId;            // 테넌트 키. 별도 타입을 새로 만들지 않는다(SEC-20 타입 일원화)
pub use domain_core::EntityId;
id_type!(RelationId);   // domain-core의 id_type! 매크로 재사용(정규 하이픈 형식만 파싱)
id_type!(EventId);
id_type!(ReplicaId);    // 기기·서버 인스턴스별 복제본 ID. 기기 등록 시 1회 생성, 재사용 금지
id_type!(MergeId);      // 병합 간선 ID
id_type!(SuppressionId); // 억제 ID (REVIEW-HP-022: 구현 반영)
```
- 모두 UUIDv7. 코어는 **버전 비트를 검증하지 않는다**(외부 소스·마이그레이션 데이터 수용). 정렬에 시각 의미를 두지 않으며 순서는 항상 HLC로 판단.
- `id_type!` 매크로를 `domain-core`에서 `pub(crate)` → `#[macro_export]` 또는 `domain-core::id::define_id!`로 공개(Dev 작업, 소규모).

### 2.2 종류(kind) — 닫힌 열거 + 전방 호환
```rust
#[non_exhaustive]
pub enum EntityKind { Person, Organization, Project, Event, Document, Task, Message, Topic }

#[non_exhaustive]
pub enum RelationKind { Attends, Authored, Mentions, BelongsTo, MemberOf, RelatedTo }
```
| 종류 | schema.org 정렬 | 비고 |
|---|---|---|
| Person / Organization / Event / Message | `schema:Person` / `schema:Organization` / `schema:Event` / `schema:Message` | |
| Document | `schema:DigitalDocument` | |
| Project | `schema:Project` | pending 어휘 여부 **확인 필요** |
| Task | 대응 타입 **확인 필요**(후보 `schema:Action`) | JSON-LD 내보내기 시 결정 |
| Topic | `schema:DefinedTerm` 후보 — **확인 필요** | |

| 관계 | 정의역 → 치역(명령 계층에서 검증, §3.4) |
|---|---|
| Attends | Person → Event |
| Authored | Person → Document·Message |
| Mentions | Message·Document → 모든 종류 |
| BelongsTo | Task·Document → Project |
| MemberOf | Person → Organization·Project |
| RelatedTo | 모든 종류 → 모든 종류 |

**확장 전략**: 새 종류는 (1) 열거에 변형 추가, (2) 이벤트 `schema_version` +1, (3) 이전 버전 복제본(구버전 데스크톱)이 받으면 §3.2의 `Opaque` 이벤트로 보존·재전송하고 접기(fold)에서 무시. 종류 삭제·이름 변경은 금지(breaking) — 폐기는 `#[deprecated]` + 읽기 호환 유지. 사용자 정의 종류는 이번 범위 밖(§9).

### 2.3 속성 키·값
```rust
#[non_exhaustive]
pub enum PropertyKey {   // schema.org 속성명과 1:1 (직렬화 이름 = schema.org camelCase)
    Name, GivenName, FamilyName, Email, Telephone, Url, Description,
    StartDate, EndDate, Location, JobTitle, Identifier, DateCreated, DateModified, Status,
}

pub enum PropertyValue {
    Text(BoundedText),          // UTF-8, ≤ 16 KiB (MAX_TEXT_BYTES)
    Integer(i64),
    Boolean(bool),
    Instant(Timestamp),         // domain-core::Timestamp (unix ms)
    Email(EmailAddress),        // 소문자 정규화된 주소. 형식 검증은 RFC 5322 전체가 아닌 `local@domain` 최소 규칙
    Url(UrlText),               // 검증된 URL newtype(스킴 http/https/mailto만) — REVIEW-HP-022 수용
}
```
- 부동소수점 값은 두지 않는다(비교·직렬화 결정성). 필요 시 정수 + 단위.
- 값 생성자는 검증 실패 시 `ValueError`를 반환(생성 후 불변).
- **유니코드 정규화(NFC)·전각/반각 처리는 어댑터(커넥터) 책임**. 코어는 입력이 NFC라고 가정하고, 이름 비교용 정규화(§5.3)만 수행.

### 2.4 Provenance
`domain-core::Provenance`를 확장한다(Dev 작업 — 필드 추가, 기존 API 유지).

| 필드 | 타입 | 출처 | 비고 |
|---|---|---|---|
| owner | `OwnerId` | 기존 | |
| source | `SourceKind { UserInput, Provider(ProviderId), Derived }` | 기존 | `ProviderId`는 `[a-z0-9-]{1,32}` 검증 newtype으로 교체(현재 `String`) |
| source_id | `Option<BoundedText>` (≤ 512B) | 기존 `source_ref` 이름 변경 | 소스 시스템의 레코드 ID, 불투명 데이터 |
| fetched_at | `Timestamp` | 기존 `observed_at` 이름 변경 | 핸드오프 명칭에 맞춤 |
| scope | `Option<BoundedText>` (≤ 256B) | 신규 | 수집 시 OAuth scope(SEC-22 화면 표시와 동일 문자열) |
| confidence | `Confidence(u16)` 0..=10000 (basis point) | 신규 | 부동소수점 대신 정수. 제공자 원본 = 10000, 추론 = 계산값 |
| transform_version | `u16` | 신규 | 커넥터 변환기 버전(ADR-0003 §3.2) |

`content_hash`(ADR-0003 §3.2)는 저장 어댑터 관심사로 두고 코어에는 넣지 않는다.

## 3. 변경 기록(이벤트)

### 3.1 봉투
```rust
pub struct Event {
    pub id: EventId,             // 멱등 키
    pub owner: OwnerId,          // 모든 이벤트에 필수 (SEC-20)
    pub replica: ReplicaId,
    pub hlc: Hlc,
    pub schema_version: u16,     // 현재 1
    pub payload: EventPayload,
}
```
- 전순서 키: `OrderKey = (hlc, replica, id)` — `Ord` 구현, 모든 LWW 비교에 사용.
- `seq`(ADR-0003 §3.2 이벤트 테이블)는 **저장 계층의 복제본별 단조 카운터**로 동기화 커서 용도이며 코어 의미론에는 쓰지 않는다.

### 3.2 페이로드
| 변형 | 필드 | 의미 |
|---|---|---|
| `EntityAsserted` | entity, kind, provenance | 엔터티 존재 주장(핸드오프의 `EntityUpserted`). 같은 entity에 다른 kind가 주장되면 OrderKey 최대값의 kind 채택, 충돌은 진단(diagnostic)으로 노출 |
| `PropertySet` | entity, key, value: `Option<PropertyValue>`, provenance | `None` = 해당 채널에서 값 제거 |
| `RelationAdded` | relation, src, dst, kind, provenance | `relation`(RelationId)이 OR-Set 태그 |
| `RelationRemoved` | relations: `Vec<RelationId>` (관측한 태그) | 관측한 추가만 제거(add-wins) |
| `EntitiesMerged` | merge: MergeId, a, b, evidence: `MatchEvidence`, actor: `MergeActor { Auto { policy_version: u16 }, User }` | 병합 간선 추가 |
| `MergeReverted` | merges: `Vec<MergeId>` | 병합 간선 제거 |
| `MergeRejected` | a, b | 사용자: "같지 않음" — 이 쌍의 **자동** 병합 금지(사용자 병합은 가능) |
| `EntityTombstoned` | entity, provenance | 삭제(§3.5) |
| `EntityRestored` | entity | 사용자 복원(사용자 삭제만 해제) |
| `FactSuppressed` | target: `FactRef`, suppression: SuppressionId | 사용자 교정: 특정 사실 숨김 |
| `SuppressionLifted` | suppressions: `Vec<SuppressionId>` | 억제 해제 |
| `Opaque` | type_tag: `BoundedText`, schema_version, bytes: `Vec<u8>` | 상위 버전 이벤트 보존(전방 호환). 접기에서 무시, 재전송 시 그대로 |

`FactRef = Property { entity, key, source } | Relation { src, dst, kind } | Kind { entity }` — 억제는 **식별 정보 기준**이라 커넥터가 같은 사실을 새 RelationId로 다시 넣어도 숨겨진다.

### 3.3 HLC
```rust
pub struct Hlc(u64);  // 상위 48bit: unix ms, 하위 16bit: logical
impl Hlc {
    pub fn tick(last: Hlc, now_ms: i64) -> Result<Hlc, ClockError>;                    // 로컬 이벤트 생성
    pub fn recv(last: Hlc, remote: Hlc, now_ms: i64, max_drift_ms: i64) -> Result<Hlc, ClockError>; // 원격 수신
}
```
- 표준 HLC 알고리즘(Kulkarni et al., 2014). logical이 0xFFFF를 넘으면 `ClockError::LogicalOverflow`(호출자는 1ms 후 재시도).
- 원격 HLC가 `now + max_drift_ms`를 넘으면 `ClockError::DriftExceeded` — 기본 `max_drift_ms = 300_000`(5분). 거부된 이벤트 처리는 동기화 어댑터 정책.
- `now_ms`는 `Clock` 포트로 주입(코어는 시계를 읽지 않음).

### 3.4 명령(command)과 적용(apply) 분리
| 계층 | 역할 | 검증 |
|---|---|---|
| `Command` → `Vec<EventPayload>` | 사용자·커넥터 의도를 이벤트로 변환 | **엄격**: 관계 정의역/치역, 자기 자신과의 병합, 존재하지 않는 엔터티, 값 검증, 교차 소유자 |
| `Graph::apply(&Event)` | 이벤트를 상태에 접음 | **관용**(순서 무관 수렴을 위해): 아직 없는 엔터티를 가리키는 관계·속성도 보관(`pending`). 단, 아래 거부 규칙은 예외 없음 |

`apply` 거부(`ApplyError`): `OwnerMismatch`(SEC-20), `SchemaTooNew`(→ 어댑터가 `Opaque`로 감싸 재적용), `InvalidPayload`(값 검증 실패 — 신뢰할 수 없는 원격 입력 방어). 거부된 이벤트는 상태를 바꾸지 않는다.

### 3.5 접기(fold) 의미론 — 상태는 이벤트 집합의 함수
| 상태 요소 | 자료구조 | 규칙 |
|---|---|---|
| 적용된 이벤트 | `BTreeSet<EventId>`(+ 내용 해시) | 같은 ID 재적용은 무시(멱등). **같은 ID·다른 내용**은 `ApplyError::ConflictingDuplicate`(먼저 적용된 쪽 유지 — 프로토콜 위반). 저장 어댑터는 `event_id` 유일 + 내용 해시 일치를 DB 제약으로 강제해 원천에 들어오지 못하게 한다(REVIEW-HP-022 m1) |
| 엔터티 kind | entity별 OrderKey 최대 `EntityAsserted` | 동률 불가(전순서) |
| 속성 | `(entity, key, channel)` → LWW 레지스터. `channel = UserInput \| Provider(id) \| Derived` | 채널 내 OrderKey 최대값 승. 읽기 해석: 억제되지 않은 레지스터 중 **UserInput > Provider(OrderKey 최대) > Derived** |
| 관계 | OR-Set: `adds: BTreeMap<RelationId, RelationRecord>`, `removed: BTreeSet<RelationId>` | 살아있음 = adds에 있고 removed에 없음. remove가 add보다 먼저 와도 removed에 남아 이후 add를 무효화 → 교환 법칙 |
| 병합 | OR-Set: `merges: BTreeMap<MergeId, (a, b, evidence, actor)>`, `reverted: BTreeSet<MergeId>` | 활성 간선의 연결 요소 = 동일 엔터티. 대표 = 요소 내 최소 EntityId. **(개정 REVIEW-HP-022 M2)** 비활성 규칙: (1) 되돌린 간선 제외 → (2) User 간선만으로 연결 요소를 구하고, 거부 쌍의 두 끝이 같은 요소에 있으면 그 거부는 사용자 병합이 우선(무시) → (3) Auto 간선을 더해 요소를 구했을 때 **어떤 유효 거부 쌍이 같은 요소에 들면 그 요소에 기여한 Auto 간선 전부 비활성** → (4) 최종 요소 재계산. 모두 집합의 함수라 순서 무관 |
| 거부 쌍 | `BTreeSet<(EntityId, EntityId)>`(정렬 쌍) | 추가 전용(해제는 사용자 병합으로만 우회) |
| 삭제 | entity별 `{ user: 사용자 삭제 집합, provider: 채널별 LWW(Tombstoned vs Asserted) }` | **사용자 삭제는 제공자 재주장보다 우선**(`EntityRestored`로만 해제). `EntityRestored`는 **OrderKey가 더 작은 사용자 삭제를 해제**한다 — HLC `recv` 규칙상 삭제를 관측한 뒤의 복원은 항상 더 큰 HLC를 가지므로 "관측한 삭제 제거"와 같고, 동시 편집은 LWW로 결정된다(REVIEW-HP-022 Q2-4). 제공자 삭제는 **채널별** LWW이며, 살아 있는 채널이 하나라도 있으면 엔터티는 보인다 |
| 억제 | OR-Set of `(SuppressionId → FactRef)` | 살아있는 억제가 가리키는 사실은 조회에서 제외(감사용 옵션으로만 노출) |

모든 컬렉션은 `BTreeMap/BTreeSet`(결정적 순회 순서). `HashMap` 금지(wasm·플랫폼 간 순회 순서 차이 방지).

**병합 불변식**
1. 간선의 두 끝은 같은 `OwnerId`의 엔터티(그래프가 단일 소유자이므로 자동 성립).
2. `a == b` 간선은 명령 계층에서 거부.
3. 병합 결과 뷰의 속성·관계 = 요소 구성원 모두의 사실 합집합(같은 key는 §3.5 해석 규칙을 요소 전체에 적용).
4. `MergeReverted` 후 상태는 해당 간선이 없던 이벤트 집합의 상태와 **동일**(재기록 없음 → 정확 복원). 속성 기반 테스트 P2.
5. 서로 다른 kind의 엔터티 병합: Auto 금지, User는 허용하되 대표 kind = 대표 엔터티의 kind.

## 4. 조회 API (메모리 내, 동기)

```rust
impl Graph {
    pub fn new(owner: OwnerId) -> Self;
    pub fn owner(&self) -> OwnerId;
    pub fn apply(&mut self, event: &Event) -> Result<Applied, ApplyError>;   // Applied { New, Duplicate }
    pub fn canonical(&self, id: EntityId) -> EntityId;                       // 병합 대표
    pub fn entity(&self, id: EntityId) -> Option<EntityView<'_>>;            // 삭제·대기 상태면 None
    pub fn entities_of_kind(&self, kind: EntityKind) -> impl Iterator<Item = EntityView<'_>>;
    pub fn neighbors(&self, id: EntityId, depth: Depth) -> Vec<Neighbor>;    // Depth는 1만 허용(Depth::One) — 이번 범위
    pub fn facts(&self, id: EntityId) -> Vec<Fact<'_>>;                      // 모든 채널의 값 + Provenance + 억제 여부
    pub fn diagnostics(&self) -> &[Diagnostic];                              // kind 충돌, pending 참조 등
}
```
- `neighbors`: 대표 ID 기준, 살아있는(삭제·억제·대기 아님) 관계만, 방향(`Out`/`In`)과 관계 kind·Provenance 포함. 정렬: `(relation kind, neighbor id)`.
- 응답에 **항상 Provenance를 포함**(VISION §3 "근거 출처 노출").
- 서명에 두 번째 소유자를 받는 함수가 없다. 교차 소유자 조회는 **표현 불가**.
- 성능 목표는 Phase 4 측정 후 정의(ADR-0003 §3.2). 이번 범위의 기준: 이벤트 10만 건 접기 + `neighbors` 1,000회를 `cargo test --release`에서 측정해 기록(게이트 아님).

## 5. 동일성 판정(Identity resolution)

### 5.1 입력과 근거
```rust
pub struct MatchEvidence { pub features: Vec<FeatureScore>, pub total: Confidence, pub policy_version: u16 }
pub struct FeatureScore { pub feature: Feature, pub score: Confidence, pub weight: u16 }
pub enum Feature { EmailExact, EmailDomain, NameSimilarity, SameSourceId }
```
| 특징 | 정의 | 점수 |
|---|---|---|
| `EmailExact` | 정규화(소문자, 앞뒤 공백 제거) 이메일 집합의 교집합 ≥ 1. 제공자별 별칭 규칙(점·`+태그`)은 적용 **안 함**(오병합 방지) | 0 또는 10000 |
| `EmailDomain` | 이메일 도메인 일치. **공용 도메인**(설정 — gmail.com, naver.com 등)만 있으면 **적용 불가**(점수 0이 아니라 분모 제외) | 0 또는 10000 |
| `NameSimilarity` | §5.3 Jaro-Winkler(정규화 이름) | 0..=10000 |
| `SameSourceId` | 같은 `(provider, source_id)` | 0 또는 10000 |

**(개정 REVIEW-HP-022 M1)** 특징별 **적용 가능 조건**: `EmailExact` = 양쪽 모두 이메일 ≥ 1, `EmailDomain` = 양쪽 모두 공용 도메인이 아닌 이메일 도메인 보유, `NameSimilarity` = 양쪽 모두 이름 보유, `SameSourceId` = 양쪽에 같은 제공자의 `source_id` 존재.
`total = Σ(score × weight) / Σ(weight)` — **합은 적용 가능 특징만**(정수 연산, 내림). 적용 가능 특징이 0개면 `NoMatch`. 특징별 `applicable` 여부와 값을 `MatchEvidence`에 기록 → 병합 이벤트에 첨부 → UI 근거 표시. 기본 가중치 예: 이메일만 → 10,000(Auto), 이메일 + 이름 0.9 + 같은 회사 도메인 → 9,700(Auto), 이메일 같고 이름 0.3 → 7,900(Suggest), 이름만 0.95 → Suggest(강한 식별자 없음).

### 5.2 정책(설정, `MatchPolicy { version, weights, auto_threshold, suggest_threshold, public_domains }`)
| 규칙 | 기본값(Proposed) |
|---|---|
| 자동 병합 | `total ≥ auto_threshold(9000)` **그리고** 강한 식별자(`EmailExact` 또는 `SameSourceId`) 1개 이상 **그리고** 같은 kind **그리고** 거부 쌍 아님 |
| 제안(사용자 확인) | `suggest_threshold(6000) ≤ total` 이고 자동 조건 미충족 |
| 그 외 | 아무것도 하지 않음 — **임계 미만 자동 병합 금지**, 이름 유사도만으로는 어떤 점수여도 자동 병합 금지 |
| 가중치 | EmailExact 6, SameSourceId 6, EmailDomain 1, NameSimilarity 3 |
| 사용자 교정 | 병합 취소 = `MergeReverted`, 거부 = `MergeRejected`, 수동 병합 = `EntitiesMerged { actor: User }` — 모두 이벤트로 기록 |

판정 함수는 순수 함수: `fn score(a: &EntityView, b: &EntityView, policy: &MatchPolicy) -> MatchOutcome { AutoMerge(MatchEvidence) | Suggest(MatchEvidence) | NoMatch }`. 후보 쌍 생성(블로킹)은 이번 범위 밖 — 호출자가 쌍을 준다.

### 5.3 이름 정규화·유사도
- 정규화: 소문자화(`str::to_lowercase`), 공백류 연속 → 공백 1개, 앞뒤 공백 제거, 구두점 `.,'-` 제거. 한글은 그대로 비교(음절 단위 문자).
- Jaro-Winkler(prefix scale 0.1, 최대 접두 4) — crate 내부 구현, 문자(`char`) 단위. 테스트 벡터(예: "martha"/"marhta" ≈ 0.961, "dwayne"/"duane" ≈ 0.84 — 원 논문 값)를 단위 테스트에 고정.
- 한계(문서화): 한국어 이름의 성·이름 순서 차이, 로마자 표기 차이는 처리하지 않음 → 제안 단계로만 영향. 개선은 §9.

## 6. 테넌트 격리 불변식 (SEC-20)
| # | 불변식 | 강제 수단 |
|---|---|---|
| T1 | 모든 이벤트에 `owner` | 봉투 필수 필드, 역직렬화 시 누락 = 오류 |
| T2 | `Graph`는 생성 시 `OwnerId` 1개에 고정 | `apply`에서 `event.owner != self.owner` → `OwnerMismatch` |
| T3 | 교차 소유자 연산 표현 불가 | 두 그래프·두 소유자를 받는 공개 함수 없음. 병합·관계는 한 `Graph` 안에서만 생성 |
| T4 | Provenance의 owner = 이벤트 owner | `apply` 검증, 불일치 = `InvalidPayload` |
| T5 | 저장 어댑터는 `UserScope`로 `Graph`를 로드 | 포트 시그니처 `fn load(&self, scope: &UserScope) -> ...`(ADR-0003 §3.3). 코어는 `UserScope`를 받지 않고 `OwnerId`만 안다 — 스코프 검증은 경계(어댑터)의 책임 |

## 7. 직렬화
- 모든 공개 타입 `serde::{Serialize, Deserialize}` derive. 열거는 `#[serde(tag = "type", rename_all = "snake_case")]`, **값을 가진 원시 변형이 있는 `PropertyValue`는 인접 태그 `{"type", "value"}`**(REVIEW-HP-022 수용), 속성 키는 schema.org camelCase 이름.
- ID는 정규 하이픈 문자열, `Hlc`는 10진 문자열(JSON 정밀도 문제 회피 — 2^53 초과), `Confidence`는 정수.
- **안정 JSON 골든 파일**: `crates/ontology-core/tests/golden/*.json` — 이벤트 변형마다 1개. 직렬화 결과가 바뀌면 테스트 실패(스키마 변경은 `schema_version` 증가 + 골든 갱신 + 이 문서 개정).
- Protobuf 매핑 메모(ADR-0008, 계약 작성은 Phase 4): `proto/dokyeong/ontology/events/v1/events.proto`, 봉투 필드 그대로 + `oneof payload`, ID는 `string`(정규 UUID), `hlc`는 `fixed64`, `Confidence`는 `uint32`, `Opaque`는 원본 `bytes` + `type_url`. 열거 0값은 `*_UNSPECIFIED`. 코어 타입 ↔ 생성 타입 변환은 `crates/contracts` 쪽(코어는 prost 비의존).

## 8. 테스트 요구
| ID | 성질 | 방법 |
|---|---|---|
| P1 | **순서 무관 결정성**: 같은 이벤트 집합을 임의 순열로 적용한 그래프의 관측 상태(`facts`·`neighbors`·`canonical` 전체 덤프)가 동일 | proptest: 이벤트 생성기(소유자 1, 엔터티 ≤ 8, 이벤트 ≤ 64) + 순열 셔플 |
| P2 | **병합 후 취소 복원**: `S ∪ {merge m} ∪ {revert m}`의 관측 상태 = `S`의 관측 상태 | proptest |
| P3 | **재적용 멱등**: 각 이벤트를 1~3회 중복 적용해도 상태 동일 | proptest |
| P4 | **수렴**: 이벤트 집합을 두 복제본에 나눠 적용 후 서로 교환하면 동일 상태 | proptest |
| P5 | 교차 소유자 이벤트는 항상 거부되고 상태 불변 | proptest |
| U1 | HLC `tick`/`recv` 단조성·drift 거부·logical overflow | 단위 |
| U2 | Jaro-Winkler 테스트 벡터, 정규화 | 단위 |
| U3 | 매칭 정책: 이름만 일치 → 자동 병합 없음, 거부 쌍 → 자동 병합 없음, 공용 도메인 → 0점 | 단위 |
| U4 | 골든 JSON 왕복 | 단위 |
| U5 | wasm32 빌드 | CI |

proptest 기본 케이스 수 256, CI에서 `PROPTEST_CASES=256` 고정, 실패 시 회귀 파일(`proptest-regressions/`)은 커밋.

## 9. 범위 밖 / 후속
| 항목 | 이유·시점 |
|---|---|
| 저장(PostgreSQL 이벤트 테이블·프로젝션), 스냅숏 | Phase 4(ADR-0003 §3.2·§10). 스냅숏·압축 설계 방향(REVIEW-HP-022 Q3): `events`는 원본 대신 `EventId → 내용 해시`만 보관, 스냅숏 = 레지스터 상태 + 기준 HLC, 인과 안정 이후 제거 태그·되돌린 병합·해제된 억제 압축(복제본 HLC 하한 추적), 로컬·재구축 모드 이벤트당 상주 메모리 목표 ≤ 300 B(측정 후 확정) |
| E2EE 이벤트 암호화 | 어댑터·데스크톱(ADR-0009 §3) — 코어는 평문 이벤트만 다룸 |
| 후보 쌍 생성(블로킹), 대규모 매칭 | Phase 4 성능 측정 후 |
| depth > 1 탐색, 그래프 질의 언어 | Phase 4(ADR-0003 §3.2 재귀 CTE) |
| 사용자 정의 kind·속성 | 스키마 거버넌스 결정 필요 |
| 한국어 이름 변형(성·이름 순서, 로마자) 매칭 | 제안 품질 개선 시 |
| 스키마 업캐스터(`schema_version` 2 이상) | 첫 breaking 변경 시. 위치는 이 crate(ADR-0003 §3.2) |

## 10. 수용 기준
| ID | 기준 |
|---|---|
| AC-O-01 | `crates/ontology-core`가 workspace 멤버이고 `cargo build`·`cargo build --target wasm32-unknown-unknown`·`cargo clippy -D warnings`·`cargo test`가 `--locked`로 통과 |
| AC-O-02 | `scripts/check-domain-deps.sh`가 ontology-core를 검사해 통과(정상 트리에 금지 crate 0) |
| AC-O-03 | 정상 의존성은 `domain-core`·`uuid`·`serde`·`thiserror`만. dev 의존성 추가(`proptest`, `serde_json`)는 PR에 사유·대안·유지보수 상태 기록(CLAUDE.md §4), `deny.toml` 통과 |
| AC-O-04 | §2·§3의 타입·이벤트 변형·이름이 이 문서와 일치(변경 시 Architect 확인) |
| AC-O-05 | P1~P5 속성 기반 테스트, U1~U4 단위 테스트 존재·통과 |
| AC-O-06 | `HashMap`·`HashSet`·부동소수점이 상태·직렬화 경로에 없음(grep 기반 검사 또는 clippy `disallowed_types` 설정) |
| AC-O-07 | 공개 API에 두 `OwnerId`/두 `Graph`를 받는 함수 없음, `OwnerMismatch` 테스트 존재 |
| AC-O-08 | 이름 유사도만 일치하는 쌍은 어떤 가중치 설정에서도 `AutoMerge`가 나오지 않음(테스트) |
| AC-O-09 | 골든 JSON 파일이 이벤트 변형마다 1개, 왕복 테스트 통과 |
| AC-O-10 | §4 성능 측정값(이벤트 10만 건 접기, neighbors 1,000회)을 `docs/dev/`에 기록(게이트 아님) |
| AC-O-11 | `domain-core` 변경(ID 매크로 공개, Provenance 필드 확장·이름 변경)은 기존 테스트 유지 + 신규 필드 테스트 |

## 11. 리스크
| 리스크 | 영향 | 완화 |
|---|---|---|
| OR-Set 태그·삭제 집합이 무한 증가 | 메모리·저장 | 스냅숏 + 인과 안정(모든 복제본이 관측) 이후 압축 — Phase 4 설계, 그 전까지 측정만 |
| 커넥터가 동일 사실을 매 동기화마다 새 `RelationId`로 추가 | 중복 관계 | 커넥터 규칙: `RelationId`를 `(provider, source_id, kind)`에서 **결정적으로 유도**(UUIDv8 이름 기반 또는 v5 — 커넥터 ADR에서 확정). 읽기 뷰는 `(src, dst, kind)` 기준으로 묶어 표시 |
| HLC drift 거부로 기기 시계가 틀린 사용자 이벤트 유실 | 데이터 유실 | 거부 이벤트는 어댑터가 보류 큐에 보관, 기기에 시계 경고 |
| 자동 병합 오류(동명이인·공유 메일함) | 잘못된 지식 | 강한 식별자 필수, 공유 주소(`info@`, `team@` 등) 목록 설정 추가 검토, 취소 1회로 정확 복원(P2) |

## 12. 변경 이력
| 일자 | 내용 |
|---|---|
| 2026-12-13 | 신규(Architect, RUN-05 B1) |
| 2026-12-13 | REVIEW-HP-022 반영(Architect): §5.1·§5.2 매칭 총점을 **적용 가능 특징만 분모**로(M1), §3.5 병합 비활성을 **연결 요소 단위**로(M2), 삭제·복원 HLC 근거, 충돌 중복의 저장 제약(m1), §1 서버 경로에서 `Graph` 비적재 + `plan()` 함수, §9 스냅숏·압축 방향, 구현 수용 항목(`SuppressionId`·`UrlText`·인접 태그) |
| 2026-12-13 | 부록 A(서버 레지스터 스키마: `RegisterOp`·PG 테이블·단조 SQL·차분 시험) 추가(HP-033 ③) |
| 2026-12-13 | REVIEW-HP-033-PGDIFF 반영: `Graph` 상태 = `RegisterState`(접기 = `plan()` 적용, 인메모리·PG 단일 정의). `facts`의 Kind 사실은 현재 주장 중인 채널만, `source_ids`는 채널별 현재 레코드(엔터티 종류 해석 `entity_kind_last`는 불변) |
