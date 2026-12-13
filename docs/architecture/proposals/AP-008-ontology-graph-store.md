# AP-008 Ontology 그래프 저장소 비교 — Neo4j 원본 · PG + Neo4j 프로젝션 · PG + Apache AGE (HP-031, D-032)

> Architect agent, 2026-12-13. 상태: **제안(Proposed)**. 리소스 생성·가입 없음.
> 배경: Owner 질의 "Ontology는 Neo4j를 쓰는 것이 확장성·범용성 측면에서 낫지 않은가". 전제: D-006(PostgreSQL), D-024(R3: Workers = TS 껍데기 + Rust Wasm), ADR-0012·AP-003(이벤트 원천·순서 무관 접기·사용자 단위 그래프), ADR-0003 §10(Ontology 원천 = PG), D-029(국내 상주 미결).
> 사실은 **2026-12-13 웹 조회**. 2차 출처 "(2차)", 미확인 **확인 필요**.

## 0. 결론

| 판단 | 내용 |
|---|---|
| **권고** | **② PostgreSQL 원본 + (트리거 충족 시) Neo4j 읽기 프로젝션**. 지금은 그래프 DB를 도입하지 않고, 원본은 PG 이벤트 로그(AP-003)로 유지한다. 그래프 알고리즘(GraphRAG의 커뮤니티 탐지 등)은 **사용자 단위 부분 그래프를 Rust(Wasm)에서 메모리 내 계산**한다 |
| ① Neo4j 원본 | **비권고** — (1) 사용자별 물리 격리(다중 DB)는 자체 운영 Enterprise 또는 AuraDB Business Critical·Virtual Dedicated Cloud에서만 GA(2차·공식 발표), 단일 DB 내 속성 기반 접근 제어는 DENY가 평가 불가 시 **허용으로 실패(fail-open)**하고 벡터·전문 검색 인덱스 결과에는 보안 필터가 개별 적용되지 않는다(공식 문서) → SEC-20 충족을 애플리케이션 필터에만 의존. (2) L1 로컬(데스크톱·브라우저)에서 Neo4j를 내장할 수 없어 AP-003의 이벤트 원천·Rust 접기와 **원본이 둘**이 된다. (3) 비용이 PG 대비 큼 |
| ③ PG + Apache AGE | **현재 불가** — 후보 제공자(PlanetScale·Supabase)에서 AGE 제공이 **확인되지 않음**(Supabase는 자체 빌드 사례만, RDS·Fly 미지원, Azure Flexible은 PG 16까지 — 2차). 자체 운영 PG가 필요해 D-031·D-030과 충돌 |
| Owner 질의("확장성·범용성")에 대한 답 | **확장성**: 이 제품의 그래프는 **사용자 1명 단위로 닫혀 있고**(교차 사용자 질의 없음, SEC-20) 규모가 작다(가정: 사용자당 노드 10⁴~10⁶, 탐색 깊이 ≤ 3). 이 조건에서 그래프 DB의 이점(대규모 다중 홉 탐색)은 제한적이며, **PoC G1로 실측해 판단**한다. **범용성**: 표준 그래프 질의어(ISO GQL 2024, SQL/PGQ 2023)와 교환 형식(JSON-LD)은 저장소와 독립적으로 확보할 수 있다(§4.5) |
| 전환 조건 | 트리거(§6) 중 하나라도 충족되면 Neo4j 읽기 프로젝션(이벤트 재생으로 구축, 원본 아님)을 도입 |

## 1. 확인한 사실 (2026-12-13)

| # | 사실 | 출처 |
|---|---|---|
| N1 | Neo4j **Community Edition = 표준 DB 1개**, Enterprise = 개수 제한 없음 | [Operations Manual — Database administration](https://neo4j.com/docs/operations-manual/current/database-administration/) |
| N2 | **AuraDB 다중 DB GA는 Business Critical·Virtual Dedicated Cloud 등급만**(생성 시 설정). Professional은 2026-01 시점 미지원(Neo4j 직원 답변). 가격 페이지 표기와 상충 → **확인 필요** | [Neo4j 블로그 — Multiple databases GA in AuraDB](https://neo4j.com/blog/graph-database/multiple-databases-now-generally-available-in-auradb/), [커뮤니티](https://community.neo4j.com/t/multi-databases-scaling-with-auradb/76260), [Pricing](https://neo4j.com/pricing/) |
| N3 | 속성 기반 접근 제어: 권한당 속성 1개, **DENY는 조건 평가 불가 시 적용되지 않음(fail-open)**, 샤딩 DB 미지원, 성능 비용 큼(라벨 기반 권장). **전문·벡터 인덱스 결과는 항목별 보안 검사 불가** | [Property-based access control](https://neo4j.com/docs/operations-manual/current/authentication-authorization/property-based-access-control/), [Limitations](https://neo4j.com/docs/operations-manual/current/authentication-authorization/limitations/) |
| N4 | Aura **Query API = HTTPS(443), `/db/{db}/query/v2`**, Basic 인증, 명시적 트랜잭션은 `neo4j-cluster-affinity` 헤더 필요, Aura DB 이름은 현재 `neo4j` 고정(2차) | [Query API with Aura](https://neo4j.com/docs/aura/connecting-applications/query-api/), [Query API](https://neo4j.com/docs/query-api/current/) |
| N5 | Aura 가격 콘솔에 **GCP `asia-northeast3`(서울) Professional·Business Critical, AWS `ap-northeast-2` Business Critical SKU** 표기. 단가(2차): Professional 약 US$0.09/GB·h(≈ US$65/GB·월, 최소 1 GB), Business Critical 약 US$0.20/GB·h(≈ US$146/GB·월). Free = US$0 | [Aura pricing console](https://console.neo4j.io/pricing), 2차 집계 |
| A1 | Apache AGE: PG 11~18 지원, PG17용 1.7.0 계열(2026), openCypher | [apache/age](https://github.com/apache/age) |
| A2 | AGE 관리형 지원: **RDS·Aurora 미지원, Fly 미지원, Azure Flexible은 PG 16까지(PG 17 미지원 — Microsoft Q&A)**, Supabase는 공식 지원 확인 못 함(자체 빌드 사례만), **PlanetScale 확장 목록에서 확인 못 함** | [Azure Q&A](https://learn.microsoft.com/en-za/answers/questions/5817689/unable-to-enable-apache-age-extension-on-azure-pos), [Fly](https://community.fly.io/t/support-for-apache-age-in-managed-postgres/28748), [gdotv 정리](https://gdotv.com/blog/running-apache-age-docker-cloud/)(2차), [PlanetScale extensions](https://planetscale.com/docs/postgres/extensions) |
| S1 | **ISO/IEC 39075:2024 GQL** 2024-04-12 발행. **SQL/PGQ = ISO/IEC 9075-16:2023** | [Wikipedia GQL](https://www.Wikipedia.org/wiki/ISO/IEC_39075), [BigQuery Graph ISO](https://docs.cloud.google.com/bigquery/docs/graph-iso-standards?hl=en) |
| S2 | PostgreSQL SQL/PGQ(`GRAPH_TABLE`, `CREATE PROPERTY GRAPH`): 2026-03 커밋 → **2026-09-07 PG 19에서 revert**, 빠르면 PG 20(2027-09 예상 — 2차) | [pgsql-committers revert](https://www.postgresql.org/message-id/E1x3f62-00000003sxF-0zQO@gemulon.postgresql.org), [Neon PG19 노트](https://neon.com/postgresql/postgresql-19/sql-pgq-graph-queries)(2차) |
| S3 | Neo4j Cypher의 GQL 적합 범위 | **확인 필요** |

## 2. 규모 가정 (실측 전, PoC G1에서 검증)

| 항목 | 가정 | 근거 |
|---|---|---|
| 사용자당 노드 | 일반 10⁴~10⁵, 상위 1% 10⁶ | 캘린더·메일·GitHub·문서 수년치(추정). 메일 본문은 R2·속성으로, 노드는 Person·Message·Event·Document 단위 |
| 평균 차수 | 5~20 | `mentions`·`attends`·`authored` 중심(추정) |
| 탐색 깊이 | 비서 질의 대부분 1~2홉, 경로 탐색 ≤ 3홉 | AP-003 §4 `neighbors(depth=1)`, VISION §3 질의 예 |
| 교차 사용자 질의 | **없음**(제품 원칙·SEC-20) | 사용자별 격리 |

이 가정에서는 한 번의 질의가 다루는 그래프가 **사용자 1명분 수만~수십만 노드**로 제한된다. 그래프 DB의 대표 이점(수억 노드 그래프의 깊은 탐색)이 적용되는 구간이 아니다 — **단, 실측 전 판단이므로 G1로 확정**.

## 3. 선택지 비교

| 기준 | **① Neo4j 원본** | **② PG 원본 + Neo4j 프로젝션 (권고)** | **③ PG + Apache AGE** |
|---|---|---|---|
| **사용자 격리(SEC-20)** | 물리 격리 = DB/사용자 → Enterprise 자체 운영 또는 Aura Business Critical 이상(N1·N2). 단일 DB + 라벨/속성 접근 제어는 fail-open·인덱스 필터 공백(N3) → **앱 필터 의존** | 원본은 PG RLS + `UserScope`(ADR-0003 §3.3) 유지. 프로젝션은 읽기 전용·재구축 가능 — 격리 방식은 도입 시 결정(§6.2) | PG RLS가 AGE 내부 테이블에 적용되는지 **확인 필요**. 그래프별 스키마 분리 가능(사용자당 그래프 → 수만 개 스키마 운영 부담) |
| **Cloudflare 연결(R3)** | Workers → **Query API(HTTPS)** 가능(N4). Hyperdrive 대상 아님, Bolt 드라이버 불가 → 풀링·캐시 없음, Basic 인증 자격 증명을 Worker 시크릿에 | 원본 경로는 Hyperdrive(기존). 프로젝션은 Query API, 비동기 투영 Worker만 접근 | Hyperdrive 그대로(PG 확장) |
| **서울·D-029** | Aura 서울 SKU 표기 있음(N5 — 등급·단가 확인 필요) | 원본 서울 PG. 프로젝션 도입 시 Aura 서울 | 제공자 서울(단 AGE 미제공) |
| **L1 로컬 이식성(AP-003)** | 데스크톱·브라우저에 Neo4j 내장 불가 → 로컬은 별도 저장(SQLite) + Rust 접기 → **원본 모델 2개** | 변화 없음 — 원본 이벤트 로그·Rust 접기가 서버·로컬 공통 | 로컬 SQLite와 Cypher 질의 불일치(서버만 Cypher) |
| **원본 이중화·정합성** | 이벤트 로그(AP-003)를 유지하면 Neo4j는 사실상 프로젝션 — "원본"이라 부를 수 없음. 이벤트를 버리면 L1 동기화·병합 취소(P2)·멱등성 근거 상실 | 단일 원본. 프로젝션은 outbox → Queue → 투영 Worker(멱등 `MERGE` by `event_id`), 불일치 시 **재생으로 재구축** | 단일 원본(같은 PG) — 정합성 최상 |
| **표준성** | Cypher(openCypher), GQL 적합 범위 확인 필요(S3) | SQL(원본) + 필요 시 Cypher(프로젝션). 교환은 JSON-LD(저장소 무관) | openCypher. SQL/PGQ는 PG 20 이후(S2) |
| **질의·알고리즘·GraphRAG** | 가장 풍부(Cypher 경로 패턴, GDS 알고리즘 — Aura Graph Analytics는 별도 과금 **확인 필요**, 벡터 인덱스 — 단 N3의 보안 필터 공백) | 원본: 재귀 CTE(깊이 ≤ 3), pgvector. 알고리즘: **사용자 부분 그래프를 Rust(petgraph 등)로 메모리 내 계산** — Wasm·데스크톱 공용. 부족하면 프로젝션 GDS | Cypher 질의 가능, 알고리즘 라이브러리 없음 |
| **비용(초기)** | Aura Professional 최소 1 GB ≈ US$65/월 + 다중 DB 필요 시 Business Critical ≈ US$146/GB·월(2차) | **추가 0**(트리거 전까지) | 0(제공자 지원 시) |
| **운영·이전성** | 제2 데이터 시스템 운영, 백업·복원·스키마 관리 별도. 이전 시 그래프 → 관계형 재설계 | PG 단일 운영. 프로젝션은 버려도 되는 파생물 | 확장 버전 관리, 관리형 지원 공백이 이전 제약 |
| **종합** | 비권고 | **권고** | 현재 불가(조건부 재검토) |

## 4. 세부 근거

### 4.1 격리 — 왜 결정적인가
Ontology는 사용자 개인 메일·일정·문서에서 나온 사실이다. Neo4j 단일 DB 공유 시 격리는 (a) 모든 질의에 `user_id` 조건을 앱이 넣는 방식 또는 (b) 속성 기반 접근 제어에 의존하는데, (b)는 DENY fail-open·벡터/전문 인덱스 필터 공백(N3)이 문서화되어 있다. 물리 격리(사용자별 DB)는 Aura Business Critical 이상 비용이 들고, 사용자 수만 명 규모의 DB 개수 한도는 **확인 필요**. 반면 PG는 RLS `FORCE` + `SET LOCAL`(SEC-25)로 DB 계층 이중 방어가 이미 설계되어 있다.

### 4.2 L1 로컬과 "원본" 개념
AP-003은 이벤트 집합이 상태를 결정하도록(순서 무관·멱등·병합 취소 정확 복원) 설계했고, 같은 Rust 코드가 서버·데스크톱·브라우저에서 수렴한다. Neo4j를 원본으로 두려면 이 이벤트 모델을 버리거나(→ L1·감사·재처리 근거 상실), 유지하면서 Neo4j에 투영해야 한다(→ 그 시점에 Neo4j는 정의상 프로젝션 = ②).

### 4.3 Cloudflare 연결
Query API로 Workers에서 호출은 가능하다(N4). 다만 연결 풀·캐시(Hyperdrive)가 없고, 명시적 트랜잭션은 클러스터 친화 헤더를 다음 요청에 전달해야 하며, 자격 증명이 Basic 인증이라 SEC-44의 "서비스별 바인딩" 수준의 범위 제한이 어렵다. 쓰기는 투영 Worker 1곳으로 한정하는 ②가 위험이 작다.

### 4.4 GraphRAG·그래프 알고리즘
GraphRAG의 핵심 단계는 (1) 벡터 검색으로 시작 노드 찾기, (2) 1~2홉 확장으로 근거 부분 그래프 구성, (3) 선택적으로 커뮤니티 탐지·요약이다. (1)(2)는 PG(pgvector + 재귀 CTE)로 가능하다. (3)은 **사용자 단위 부분 그래프가 작다는 가정**(§2)에서 Rust 메모리 내 계산이 가능하고, 이는 데스크톱 로컬 모드에서도 동일하게 동작한다(Neo4j GDS는 서버 전용). 가정이 깨지면(트리거 T2·T3) 프로젝션 + GDS로 간다.

### 4.5 범용성(표준·교환)
- 질의 표준: ISO GQL(2024)·SQL/PGQ(2023)는 같은 그래프 패턴 문법 계열이다(S1). Neo4j Cypher의 GQL 적합 범위는 확인 필요(S3), PG의 SQL/PGQ는 PG 20 이후(S2). **지금 어느 쪽을 골라도 표준 질의어가 완비되지 않는다.**
- 교환 표준: ADR-0003 §3.2의 schema.org 정렬 + JSON-LD 내보내기는 저장소 무관. RDF/OWL이 필요하면 JSON-LD → RDF 변환(별도 결정). Neo4j도 RDF 저장소가 아니므로 이 기준에서 우위가 없다.

## 5. 권고 설계 (②, 지금 할 일)
| 항목 | 내용 |
|---|---|
| 원본 | PG `ontology` DB의 `events` + 프로젝션(ADR-0003 §10) — 변경 없음 |
| 그래프 질의 | `relations(user_id, src_id, dst_id, type)` 인덱스: `(user_id, src_id, type)`, `(user_id, dst_id, type)`. 1~3홉은 재귀 CTE + 깊이·방문 제한 |
| 그래프 인덱스 | **INCLUDE 인덱스 채택**: `(user_id, src_id, kind) INCLUDE (dst_id, …)`, `(user_id, dst_id, kind) INCLUDE (src_id, …)` — G1a에서 10⁶ 노드 3홉 p95 24.5 → 7.0 ms(heap 접근 제거). 레지스터 스키마는 AP-003 부록 A |
| 알고리즘 | `crates/ontology-graph`(신규 후보, 순수 Rust): 사용자 부분 그래프 적재 → PageRank·연결 요소·커뮤니티 탐지. **상한 노드 20만·2초 확정**(G1a: 20만 = 119 ms·97 MiB, 100만 = 1.85 s·477 MiB). **실행 위치는 Containers 또는 데스크톱** — 20만 노드 97 MiB(native)는 Workers 128 MB/isolate에 근접해 Workers에서는 노드 5만 이하로 제한(wasm32 측정은 C1′). 외부 crate 도입은 ADR-0011 §4.2 절차(G1a는 std만으로 구현) |
| outbox | `events` 삽입 트랜잭션에 outbox 행 추가(ADR-0003 §2 Transactional Outbox) — 지금은 검색 색인용, 트리거 시 Neo4j 투영에 재사용 |
| 내보내기 | JSON-LD(schema.org) — 저장소 독립 범용성 확보 |

## 6. Neo4j 읽기 프로젝션 — 트리거와 도입 설계

### 6.1 트리거(하나라도 충족 시 Architect가 도입 ADR 작성)
| ID | 조건 | 측정 |
|---|---|---|
| T1 | 3홉 경로·패턴 질의 **종단 간** p95 > 300 ms(Worker → Hyperdrive → PG, 서울). G1a: DB 내 질의 시간은 10⁶ 노드 3홉도 p95 7.0 ms(INCLUDE 인덱스, 로컬·웜 캐시) → 판정은 **왕복 횟수 × 네트워크 지연과 관리형 인스턴스 캐시 조건**이 좌우(G1b) | PoC G1b, 운영 지표 |
| T2 | 상위 1% 사용자 노드 > 10⁶ 또는 Rust 메모리 내 알고리즘이 상한 초과 | 운영 지표 |
| T3 | 제품 요구가 GDS급 알고리즘(유사도·임베딩·대규모 커뮤니티)을 서버에서 상시 요구 | PM 스펙 |
| T4 | GraphRAG 답변 품질 평가에서 PG 경로가 목표 미달(평가 세트·지표는 Phase 4 정의) | 평가 |

### 6.2 도입 시 설계 원칙
- **원본 아님**: outbox → Queue → 투영 Worker → Query API `MERGE`(키 = 엔터티 ID, `event_id`로 멱등). 불일치·장애 시 이벤트 재생으로 전체 재구축.
- **격리**: 사용자별 DB(Business Critical 이상) 또는 코호트별 인스턴스 + 모든 질의에 `user_id` 조건을 강제하는 질의 어댑터(+ 정적 검사). 벡터·전문 인덱스는 Neo4j에 두지 않는다(N3 — pgvector 유지).
- **위치**: Aura 서울(N5)로 D-029 정합.
- **쓰기 주체**: 투영 Worker만 쓰기 자격 증명 보유, 읽기 Worker는 읽기 전용 사용자.

## 7. PoC 설계

| ID | 목적 | 방법 | 통과 기준 | 필요 리소스 |
|---|---|---|---|---|
| **G1** | ②의 PG 경로가 규모 가정에서 충분한가 | 합성 그래프(사용자당 10⁴·10⁵·10⁶ 노드, 평균 차수 10), 질의: 1홉 이웃, 2홉 확장, 3홉 경로 존재, 최단 경로(≤ 3홉). Worker → Hyperdrive → PG(D-031 제공자, 서울)에서 p50·p95. 같은 부분 그래프로 Rust(wasm) PageRank·커뮤니티 탐지 시간·메모리 | 10⁵ 노드에서 2홉 p95·3홉 p95가 T1 기준 이내, Rust 알고리즘 상한 내 | Cloudflare 계정(D-003) + PG(D-031) — **추가 가입 없음**(HP-029와 묶음) |
| G1a (완료) | 로컬 PG 17 직접 접속 측정(POC-G1A, 2026-12-13) | 위 질의를 pgbench로 n=200, 인덱스 A(AP-008 §5) vs B(INCLUDE) | **결과**: 10⁵ 2홉 p95 1.26/0.78 ms, 3홉 7.20/4.49 ms, 10⁶ 3홉 24.53/**7.00** ms. 알고리즘 20만 노드 119 ms·97 MiB. RLS 격리 통과(정책 식 개정 → ADR-0003 §3.3). **T1 판정은 보류**(네트워크 미포함) | 완료 |
| **G1b** | 종단 간 판정 | Worker → Hyperdrive → PG(D-031, 서울), 데이터는 UUIDv7·INCLUDE 인덱스, 콜드·웜 캐시 각각, 동시 요청 1·10. **트랜잭션 왕복 최소화**: `BEGIN; SET LOCAL; 질의; COMMIT` 4회 왕복을 드라이버 파이프라이닝 또는 다중 문장 전송으로 1~2회로 줄이는 방식 비교(드라이버 지원 **확인 필요**). 3홉 존재 질의는 양방향 탐색(2홉 ∩ 1홉) 변형도 측정 | **판정 기준**: 10⁵ 노드 2홉·3홉 종단 간 p95 ≤ 300 ms(T1), 왕복당 지연·왕복 수를 함께 기록. 10⁶ 노드는 참고(상위 1%) | D-003 + D-031 |
| G2(선택) | 비교 기준선 | 같은 데이터·질의를 AuraDB Free(Query API)로 측정 | 참고값(결정 기준 아님) | **Aura 가입 = 외부 서비스 가입 → Owner 승인** |
| G3(선택) | AGE 재검토 | 제공자 확장 목록에 AGE가 생기면 같은 질의 측정 | — | — |

## 8. DUET 문안 (PO 등록)

**D-032 Ontology 그래프 저장소** · Phase 4 착수 전 · 근거 AP-008
> Architect 권고: **② PostgreSQL 원본 + 트리거 충족 시 Neo4j 읽기 프로젝션**. 지금은 그래프 DB를 도입하지 않고, 그래프 알고리즘은 사용자 단위로 Rust에서 계산합니다. 근거: (1) 사용자 격리 — Neo4j 다중 DB는 Enterprise·Aura Business Critical 이상, 단일 DB 접근 제어는 실패 시 허용(fail-open)·벡터 인덱스 필터 공백이 문서화됨, (2) 데스크톱 로컬 모드와 원본 모델 일원화, (3) 그래프가 사용자 단위로 작아 그래프 DB 이점이 제한적(가정 — PoC G1로 실측), (4) 추가 비용 0. Apache AGE는 후보 PG 제공자에서 제공이 확인되지 않아 현재 불가. 트리거: 3홉 질의 지연, 사용자 노드 10⁶ 초과, GDS급 알고리즘 요구, GraphRAG 품질 미달. — 답변 예: "②, G1 PoC 진행" / "① Neo4j 원본 검토 계속(Aura 가입 승인)"

## 9. 리스크
| 리스크 | 영향 | 완화 |
|---|---|---|
| 규모 가정 오류(사용자 그래프가 더 큼) | PG 질의 지연 | G1 실측, T1·T2 트리거 |
| Rust 메모리 내 알고리즘 한계 | 기능 제약 | 상한 설정, T2·T3 시 프로젝션 GDS |
| 프로젝션 도입 시 이중 시스템 운영 | 운영 부담 | 원본 아님(재구축 가능), 쓰기 주체 1곳 |
| 사실 미확인(N2 상충, S3, A2의 PlanetScale·Supabase) | 판단 오차 | 표기, G1과 함께 제공자 문서 확인 |

## 10. 변경 이력
| 일자 | 내용 |
|---|---|
| 2026-12-13 | 신규(Architect, HP-031, D-032) |
| 2026-12-13 | POC-G1A 반영(Architect): INCLUDE 인덱스 채택, 알고리즘 상한·실행 위치 확정, T1을 종단 간 기준으로 명확화, G1a 결과·G1b 판정 기준(왕복 최소화) 추가 |
