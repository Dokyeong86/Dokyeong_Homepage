# ADR-0012 Ontology 코어: UUIDv7 · HLC · 상태 기반 CRDT 의미론 · 간선 집합 병합

- 상태: **Accepted** — 결론 표(UUIDv7·HLC·집합 기반 접기·사용자 교정 우선·단일 소유자 그래프·의존성 제한·서버에서 전체 그래프 비적재)(Owner 결정 **D-033**, 2026-12-13) / **Proposed** — 매칭 가중치·임계값 기본값, schema.org 정렬 3종(`Project`·`Task`·`Topic`), 압축 시점
- 일자: 2026-12-13
- 결정자: Owner (Architect 초안, PM 리뷰)
- 관련 Duet: D-001d(L1 하이브리드), D-001e·D-001f(AP-002 §3.1 데이터 모델 고정)
- 관련: [AP-003](../architecture/proposals/AP-003-ontology-core.md)(상세 명세), ADR-[0003](0003-data-storage.md) §3·§4, [0008](0008-service-contracts.md), [0009](0009-local-compute-l1-hybrid.md), [0011](0011-monorepo-and-toolchain.md), BASELINE SEC-20

## 결론
`crates/ontology-core`는 I/O·런타임·시계·난수가 없는 순수 Rust crate(native + wasm32)로, 서버·데스크톱·브라우저가 같은 코드로 같은 결과에 수렴한다.

| 항목 | 결정 |
|---|---|
| ID | UUIDv7, 생성은 포트(어댑터) |
| 순서 | HLC 64-bit(48 ms + 16 logical), 전순서 `(hlc, replica, event_id)`, drift 허용 5분 |
| 상태 | **이벤트 집합의 함수**(순서·중복 무관). 속성 = 출처 채널별 LWW, 관계 = OR-Set(add-wins), 병합 = 병합 간선 OR-Set의 연결 요소(대표 = 최소 ID) |
| 사용자 교정 | 억제(`FactSuppressed`)·거부(`MergeRejected`)·사용자 삭제는 커넥터 재동기화보다 우선 |
| 동일성 판정 | 근거 기록 필수, 자동 병합은 강한 식별자(이메일 일치·같은 소스 ID) + 임계값 이상일 때만. 이름 유사도만으로는 자동 병합하지 않음 |
| 테넌트 격리 | 그래프 = 단일 `OwnerId`, 교차 소유자 이벤트 거부, 두 소유자를 받는 API 없음 |
| 의존성 | 정상: `domain-core`·`uuid`·`serde`·`thiserror` / dev: `proptest` 1.12.0·`serde_json` |
| 서버 실행 | Workers(128 MB/isolate)에서 사용자 전체 그래프를 적재하지 않음 — 이벤트를 레지스터 갱신 연산으로 계획(`plan`)해 PG가 단조 SQL로 적용, 메모리 내 전체 접기는 로컬·재구축·차분 시험용(REVIEW-HP-022) |

## 배경
ADR-0003 §3.2·§4는 세부 설계를 Proposed로 남겼다. L1 하이브리드(ADR-0009)에서 기기·서버가 순서 보장 없이 이벤트를 주고받으므로, 결과가 적용 순서에 의존하면 복제본이 갈라진다. 또한 VISION §3의 "병합 근거 기록, 사용자가 수정 가능"을 정확히 되돌릴 수 있는 병합 모델이 필요하다.

## 선택지와 비교
| 항목 | 채택 | 대안 | 기각 사유 |
|---|---|---|---|
| ID | UUIDv7 | ULID | 신규 의존성, PostgreSQL `uuid` 비호환(문자열 저장) |
| 순서 | HLC | Lamport, 벡터 시계 | Lamport: 벽시계 근접성 없음(LWW가 사용자 직관과 어긋남) / 벡터 시계: 복제본 수에 비례하는 크기 |
| 관계 | OR-Set add-wins | remove-wins, LWW 집합 | remove-wins: 동시 추가 유실 / LWW: 시계 오차로 유실 |
| 병합 | 간선 집합 + 연결 요소 | 데이터 재기록(ID 치환) | 취소 시 원상 복원 불가·동시 병합 비교환 |

## 결정의 결과
| 구분 | 내용 |
|---|---|
| 장점 | 수렴·멱등·정확한 병합 취소를 속성 기반 테스트로 검증 가능. 서버·데스크톱 단일 구현. 근거 출처가 모든 사실에 붙음 |
| 비용 | OR-Set 태그·삭제 집합 증가(압축은 Phase 4), 읽기 시 해석 비용(채널·병합 요소 계산) |
| 되돌리기 | 이벤트 모델은 유지하고 접기 규칙만 바꾸면 이벤트 재생으로 새 프로젝션 생성 가능(중간 비용). ID·HLC 형식 변경은 높은 비용 |

## 확인 필요 사항
- schema.org 정렬: `Project`(pending 여부), `Task`, `Topic`의 대응 타입
- 커넥터의 결정적 `RelationId` 유도 방식(UUIDv5 vs v8) — 커넥터 ADR(Phase 3)
- OR-Set 압축 시점(인과 안정 판정) — Phase 4

## 이력
| 일자 | 내용 |
|---|---|
| 2026-12-13 | 신규 Proposed(Architect, RUN-05 B1). ADR-0013 §0의 "0012 예약" 사용 |
| 2026-12-13 | REVIEW-HP-022 반영: 구현(HP-022)으로 핵심 불변식 검증, 매칭 총점·병합 비활성 규칙 개정(AP-003), 서버 실행 행 추가. **Owner 승인 요청 준비됨** — 승인 범위: 결론 표(매칭 정책 기본값·schema.org 정렬·압축 시점은 Proposed 유지) |
| 2026-12-13 | **Owner 승인(D-033)**: 결론 표 Accepted. 매칭 기본값·schema.org 정렬 3종·압축 시점은 Proposed 유지. 구현 근거: HP-022·HP-033(속성 테스트, PG 차분 시험 P-D1~P-D5) |

## 출처
- crates.io API(2026-12-13 조회): proptest 1.12.0(2026-10-10, MIT OR Apache-2.0, MSRV 1.88), uuid 1.29.3, serde_json 1.0.157
- RFC 9562(UUIDv7). S. Kulkarni et al., "Logical Physical Clocks and Consistent Snapshots in Globally Distributed Databases"(2014) — HLC
- M. Shapiro et al., "A comprehensive study of Convergent and Commutative Replicated Data Types"(INRIA RR-7506, 2011) — OR-Set
