# Architect → PO 인계 #9 (2026-12-13, POC-G1A 반영, `arch/session-intake`)

> 기준: PO 브랜치 `295daef`까지 병합 후 작업.

## 1. RLS 정책 식 — **오류(fail-closed loud) 채택**
| 파일 | 변경 |
|---|---|
| ADR-0003 §3.3 | 정책 = `user_id = app.current_user_id()`(USING·WITH CHECK). 함수는 `current_setting('app.user_id', true)`가 NULL 또는 `''`이면 `RAISE … ERRCODE 42501`, 아니면 `::uuid`. `STABLE`, `search_path` 고정 |
| BASELINE SEC-25 | v0.4.1: 같은 기준 |
| AP-003 부록 A §3 | 공통 정책 문구 동일화, `relation_add` INCLUDE 인덱스 |

근거(0행 대신 오류): 범위 누락은 항상 코드 결함 / 0행은 "데이터 없음"과 구별 안 돼 결함을 숨김 / 읽은 뒤 쓰는 로직이 잘못된 분기 / 쓰기는 어차피 WITH CHECK에서 실패 → 동작 일관 / 오류는 경보 대상. 데이터 비노출은 두 방식 모두 충족.
후속(Dev): G1a 질의를 이 함수로 재실행해 계획·지연 변화 확인(STABLE 함수 = 인덱스 조건 예상).

## 2. AP-008 G1 갱신
- INCLUDE 인덱스 채택(10⁶ 3홉 p95 24.5 → 7.0 ms).
- 알고리즘 상한 노드 20만·2초 확정, 실행 위치 = Containers·데스크톱(Workers는 5만 이하 — wasm32 측정은 C1′).
- T1을 **종단 간** p95 기준으로 명확화, G1a 결과 행 추가, **G1b 판정 기준**: 10⁵ 노드 2·3홉 종단 간 p95 ≤ 300 ms + 왕복 수·왕복당 지연 기록, 왕복 최소화(파이프라이닝·다중 문장, 드라이버 지원 확인 필요), 콜드·웜·동시 1·10, 양방향 탐색 변형.
