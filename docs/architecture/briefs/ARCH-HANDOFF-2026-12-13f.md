# Architect → PO 인계 #6 (2026-12-13, HP-031, `arch/session-intake`)

> 기준: PO 브랜치 `641c46f`(HP-031 등록)까지 병합 후 작업. Architect는 `docs/pm/**` 미수정.

## 1. 산출물
| 파일 | 내용 |
|---|---|
| `docs/architecture/proposals/AP-008-ontology-graph-store.md` | D-032 비교: ① Neo4j 원본 / ② PG 원본 + Neo4j 읽기 프로젝션 / ③ PG + Apache AGE — 격리·Cloudflare 연결·서울·L1 이식성·정합성·표준성·질의/알고리즘/GraphRAG·규모 가정·비용·이전성. PoC G1(추가 가입 없음)·G2(Aura Free, 가입 필요)·G3 설계, 트리거 T1~T4, DUET 문안 |

## 2. 결론 요약
- **권고 ②**: PG 원본 유지, 그래프 DB는 트리거(T1 3홉 지연·T2 노드 10⁶ 초과·T3 GDS 요구·T4 GraphRAG 품질) 충족 시 읽기 프로젝션으로. 그래프 알고리즘은 사용자 단위 Rust(Wasm) 메모리 내 계산.
- ① 비권고: 다중 DB는 Enterprise·Aura Business Critical 이상, 단일 DB 접근 제어 fail-open·벡터 인덱스 보안 필터 공백(공식 문서), L1과 원본 이중화.
- ③ 현재 불가: PlanetScale·Supabase에서 AGE 제공 미확인, RDS·Fly 미지원, Azure는 PG16까지.
- 표준: GQL(ISO 2024)·SQL/PGQ(2023) — PG의 SQL/PGQ는 PG19에서 revert(빠르면 PG20). 교환은 JSON-LD로 저장소 무관.

## 3. 요청
| 항목 | 내용 |
|---|---|
| DUET | D-032 문안 = AP-008 §8 |
| 백로그 | HP-031 → In Review. PoC G1을 HP-029(PoC 묶음)에 추가(D-003·D-031 선행). G2는 Aura 가입이 필요해 Owner 승인 시에만 |
| 후속 후보 | `crates/ontology-graph`(Rust 그래프 알고리즘, wasm32) — G1 결과 후 범위 확정 |
