# REVIEW-HP-022 — `crates/ontology-core` 아키텍처 리뷰

- 리뷰어: Architect agent, 2026-12-13
- 대상: PO 브랜치 `b1ae270`(`926b980` 구현 + `51605e4` 인계), [DEV-HANDOFF](../../dev/handoffs/DEV-HANDOFF-2026-12-13-HP-022.md), [ONTOLOGY-CORE.md](../../dev/ONTOLOGY-CORE.md)
- 기준: [AP-003](../proposals/AP-003-ontology-core.md), [ADR-0012](../../adr/0012-ontology-core.md), ADR-0003 §10, ADR-0011 §2·§2.1·§5, BASELINE SEC-20

## 1. 판정: **승인(조건부)** — blocker 0, major 2, minor 2

구현이 명세의 핵심 불변식(순서 무관 결정성·병합 취소 복원·멱등·수렴·교차 소유자 거부)을 속성 기반 테스트로 입증했고, 변이 시험으로 테스트의 검출력까지 보였다. **major 2건은 명세(AP-003) 쪽 결함**이며, 이번 리뷰에서 AP-003을 개정했다(AP-003 §12 변경 이력). 구현 반영은 다음 Dev 작업(PoC C1′ 전)으로 요청한다.

## 2. 재현 검증 (이 세션, 2026-12-13)

| 확인 | 결과 |
|---|---|
| `PROPTEST_CASES=256 cargo test -p ontology-core -p domain-core -p ports --locked` | 전부 통과(ontology-core 단위 14·골든 2·가드 2·속성 6·시나리오 19, domain-core 16+doctest 1, ports 4) |
| `cargo build -p ontology-core --target wasm32-unknown-unknown --locked` | 통과(이 환경은 타깃 미설치로 처음 실패 → `rustup target add` 후 8초. CI job은 타깃을 설치함 — 문제 아님) |
| `scripts/check-domain-deps.sh` | ontology-core 정상 트리 12 crates, 금지 crate 0 |
| 코드 확인 | `Graph`가 이벤트 원본 전체(`events: BTreeMap<EventId, Event>`)를 보관 — 메모리 사용의 주원인(§4 Q3) |

## 3. 지적 사항

| ID | 심각도 | 위치 | 지적 | 조치 |
|---|---|---|---|---|
| M1 | **major**(명세 결함) | `identity::score`, AP-003 §5.2 | 총점 분모에 **데이터가 없는 특징까지 포함** → 기본 가중치에서 이메일 단독 일치 3,750, 이메일 + 이름 0.9 + 같은 도메인이어도 6,062로 자동 병합(9,000) 불가. "근거 없음"과 "불일치"가 같은 0점으로 취급되는 설계 오류 | **AP-003 §5.1·§5.2 개정**(적용 가능 특징만 분모, 아래 §4 Q1). 구현·테스트 갱신 요청 |
| M2 | **major**(명세 결함) | `Graph` 병합 비활성 규칙(편차 #7), AP-003 §3.5 | 접기는 거부 쌍과 **정확히 같은** Auto 간선만 비활성. 동시 편집에서 A–B 거부 후 다른 복제본이 B–C(사용자)·C–A(Auto)를 만들면 **연결 요소 안에서 A와 B가 합쳐져 사용자 거부를 우회**. 결정성은 유지되나 사용자 교정 의미 위반 | **AP-003 §3.5 개정**: 연결 요소에 거부 쌍이 포함되면 그 요소의 **Auto 간선 전부 비활성**(User 간선 유지) 후 요소 재계산 — 집합의 함수라 순서 무관 유지. 속성 테스트 추가 요청 |
| m1 | minor | `Graph::apply` `ConflictingDuplicate`(편차 #13) | 먼저 적용된 쪽 유지 = 이 경우만 순서 의존 | 수용. **저장 어댑터가 `event_id` 유일 + 내용 해시 일치를 DB 제약으로 강제**해 충돌 중복이 원천에 들어오지 못하게 한다(ADR-0003 §10에 규칙 추가 요청 — 다음 Architect 인계). 코어는 오류 반환 유지 |
| m2 | minor | 메모리(편차 없음, 성능 기록) | 이벤트 원본 전체 보관으로 1 KiB/이벤트 | §4 Q3 설계로 해결(서버 경로에서 `Graph` 전체 적재 금지) |

## 4. PO 확인 요청 4건에 대한 답

### Q1. 매칭 총점 — 의도가 아니다(명세 결함, M1)
- 의도는 "근거가 있는 특징끼리의 가중 평균"이었다. 개정 규칙(AP-003 §5.2):
  - **적용 가능 조건**: `EmailExact` = 양쪽 모두 이메일 ≥ 1 / `EmailDomain` = 양쪽 모두 **공용 도메인이 아닌** 이메일 도메인 보유 / `NameSimilarity` = 양쪽 모두 이름 보유 / `SameSourceId` = 양쪽에 **같은 제공자**의 `source_id`가 있음.
  - `total = Σ(score × weight) / Σ(weight)`, **합은 적용 가능 특징만**. 적용 가능 특징이 0개면 `NoMatch`.
  - `MatchEvidence`에 특징별 `applicable` 여부를 기록(근거 표시).
- 결과 예(기본 가중치 6/6/1/3): 이메일만 있음 → 10,000(강한 식별자 → Auto) / 이메일 + 이름 0.9 + 같은 회사 도메인 → 9,700(Auto) / 이메일 같고 이름 0.3(공유 메일함 의심) → 7,900(Suggest) / 이름만 0.95 → 9,500이지만 강한 식별자 없음 → **Suggest**(AC-O-08 유지).

### Q2. 해석·편차 15항목
| # | 판정 | 비고 |
|---|---|---|
| 1 `UrlText` | 수용 | AP-003 §2.3 반영 |
| 2 인접 태그 직렬화 | 수용 | §7 반영(`{"type","value"}`) |
| 3 `SuppressionId` | 수용 | §2.1 반영 |
| 4 `EntityRestored` = OrderKey 작은 사용자 삭제 해제 | **수용** | HLC가 인과를 보존하므로 "삭제를 본 뒤 복원"은 항상 복원의 HLC가 더 크다(`recv` 규칙). 동시 편집은 LWW로 결정 — 결정적. §3.5에 근거 명시 |
| 5 제공자 삭제 = 채널별, 하나라도 살아 있으면 보임 | 수용 | 명세 의도와 일치 |
| 6 `FactRef::Kind` 억제 | 수용 | |
| 7 Auto 병합 비활성(정확한 쌍만) | **개정 필요** | M2 — 연결 요소 단위 규칙 |
| 8 매칭 총점 | **개정 필요** | M1 |
| 9 거부 쌍 → `NoMatch` | 수용 | |
| 10 Winkler 보정(Jaro > 0.7) | 수용 | 원 논문 규칙 |
| 11 `Clock` 재사용, `IdSource` 신규 | 수용 | `ports → ontology-core` 의존은 ADR-0011 의존 방향(ports → 도메인)과 일치 |
| 12 성능 측정 `examples/perf.rs` | 수용 | |
| 13 `ConflictingDuplicate` | 수용(조건) | m1 |
| 14 `facts()` 범위 | 수용 | 채널 내 과거 이력은 이벤트 로그 |
| 15 `*-wasm` 미생성 | 수용 | 첫 `*-wasm`(PoC C1′)에서 워크스페이스·CLI 고정 |

### Q3. 메모리 — Workers 한도와 설계 반영
- **사실**: Workers 메모리 **128 MB/isolate**(JS 힙 + **Wasm 할당 포함**, 호출 단위가 아니라 isolate 단위 — 한 isolate가 여러 요청을 처리), Free·Paid 동일. Durable Objects도 Workers 한도를 따르며 같은 isolate의 객체끼리 128 MB를 공유할 수 있다([Workers limits](https://developers.cloudflare.com/workers/platform/limits), [DO pricing](https://developers.cloudflare.com/durable-objects/platform/pricing)).
- **결론**: 측정치(약 1 KiB/이벤트)로는 Worker 1개 안에서 안전하게 다룰 수 있는 `Graph`가 **수만 이벤트 이하**다(다른 요청·런타임 몫을 빼면 실질 50~70 MB 가정 — 추정). 사용자 전체 이력을 Worker에 올리는 구성은 **금지**.
- **설계 반영**(AP-003 §1·§9 개정, ADR-0003 §10과 정합):
  1. **서버 쓰기 경로(Workers, O1)**: `Graph`를 적재하지 않는다. ontology-core에 **순수 함수 `plan(event) -> Vec<RegisterOp>`**(이벤트 → 레지스터 갱신 연산)를 추가하고, PG가 같은 LWW·OR-Set 규칙을 `INSERT … ON CONFLICT … WHERE excluded.order_key > current.order_key` 등 **단조·교환 가능한 SQL**로 적용한다. 이벤트당 메모리 O(1).
  2. **`Graph`(메모리 내 전체 접기)의 용도**: 데스크톱·브라우저 로컬 모드, 재구축·검증 작업(Containers — 메모리 크기를 고를 수 있음), **차분 시험의 기준 모델**(PG 프로젝션 = `Graph` 접기 결과, 속성 테스트).
  3. **메모리 감축(Phase 4 스냅숏·압축)**: (a) `events`에 원본 대신 `EventId → 내용 해시(32 B)`만 보관(중복·충돌 판정용, 재전송 원본은 저장소에서), (b) 스냅숏 = 레지스터 상태 직렬화 + 기준 HLC, 이후 이벤트만 접기, (c) 모든 복제본이 관측한 HLC 이전의 제거 태그·되돌린 병합·해제된 억제는 압축(인과 안정 — 복제본 HLC 하한 추적 필요).
  4. **예산 목표**: 로컬·재구축 모드에서 이벤트당 상주 메모리 ≤ 300 B(측정 후 확정).

### Q4. ADR-0012 Owner 승인 요청 준비 — **준비됨(개정 포함)**
- 승인 대상: ID(UUIDv7)·HLC·집합 기반 접기(속성 채널별 LWW, 관계 OR-Set, 병합 간선 집합)·사용자 교정 우선·테넌트 불변식 — **구현·속성 테스트·변이 시험으로 검증됨**.
- 승인과 함께 고정할 것: M1·M2 개정 반영, 서버 경로에서 `Graph` 비적재(Q3-1).
- Proposed로 남길 것: 매칭 정책 기본값(가중치·임계값 — Phase 4 평가 세트로 조정), schema.org 정렬 3종, 압축 시점.
- PO에게: DUET에 "ADR-0012 승인 요청"을 위 범위로 등록 권고.

## 5. 후속 요청
| 항목 | 담당 | 시점 |
|---|---|---|
| M1 구현(적용 가능 특징 분모, `applicable` 기록, 예시 4개 테스트) | dev | PoC C1′ 전 |
| M2 구현(연결 요소 단위 Auto 비활성) + 속성 테스트(거부 쌍이 어떤 이벤트 순서에서도 같은 대표로 합쳐지지 않음 — 단 User 간선 경로 제외) | dev | PoC C1′ 전 |
| `plan(event) -> Vec<RegisterOp>` + PG 차분 시험 | dev + architect(레지스터 스키마) | PoC C1′ |
| ADR-0003 §10에 `event_id` 유일 + 내용 해시 제약(m1) | architect | 다음 인계 |
| ADR-0012 승인 요청 DUET 등록 | PM | 즉시 가능 |
