# ADR-0003 데이터 저장소

- 상태: **Proposed** — Owner 결정 대기(D-006, Phase 2 착수 전)
- 일자: 2026-12-12

> **재검토 중 (2026-12-12)**: Owner 기준 변경(엔터프라이즈 표준 구성)에 따라 v3 제안이 나왔다. [`docs/pm/analysis/D-001-v3-enterprise.md`](../pm/analysis/D-001-v3-enterprise.md) 결정 후 이 ADR을 갱신 또는 대체한다.

## 결론 (PM 권고)
전역 데이터와 사용자 데이터를 물리적으로 분리한다. **사용자별 Durable Object(SQLite 스토리지)** 를 개인 Ontology의 저장 단위로 사용해 테넌트 격리를 구조적으로 보장한다.

| 데이터 | 저장소(권고) | 비고 |
|---|---|---|
| 계정·세션·커넥터 카탈로그·연결 메타데이터·감사 로그 | D1 | 전역 관계형 |
| 개인 Ontology(Entity/Relation/Provenance), 동기화 커서, 비서 메모리 | 사용자별 Durable Object (SQLite) | 1 user = 1 DO, 교차 접근 불가 구조 |
| OAuth 토큰 | 암호문만 저장(D1 또는 사용자 DO), 봉투 암호화 | ADR-0004 |
| 임베딩 | Vectorize (`userId` 메타데이터 필터 강제) | 공유 인덱스이므로 쿼리 계층에서 필터 강제 필수 |
| 첨부·내보내기 파일 | R2 | 서명 URL, 짧은 만료 |
| 캐시·feature flag | KV | 시크릿·PII 저장 금지 |
| 동기화 작업 | Queues / Workflows | 재시도·멱등성 |

## 대안
| 대안 | 장점 | 단점 |
|---|---|---|
| Postgres(외부, Hyperdrive 경유) + pgvector + RLS | 성숙한 SQL·분석, 단일 저장소 | 외부 벤더 추가, RLS 설계 실수 시 전체 노출, 지연 |
| 그래프 DB(외부 managed) | 그래프 질의 표현력 | 비용·운영 부담, 개인 규모에서는 과함 |

## 확인 필요 사항
- Durable Object SQLite 스토리지 용량 한도 및 요금(요금제별)
- Vectorize 인덱스·메타데이터 필터 한도
- 사용자 데이터 삭제 시 DO·Vectorize·R2 전 계층 삭제 절차(Phase 2 설계)
