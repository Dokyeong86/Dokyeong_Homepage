# Architect → PO 인계 #7 (2026-12-13, HP-022 리뷰, `arch/session-intake`)

> 기준: PO 브랜치 `b1ae270`까지 병합 후 작업.

| 파일 | 내용 |
|---|---|
| `docs/architecture/reviews/REVIEW-HP-022.md` | **승인(조건부)** — blocker 0, major 2(명세 결함 M1 매칭 총점·M2 병합 거부 우회), minor 2. PO 확인 요청 Q1~Q4 답변 |
| `docs/architecture/proposals/AP-003-ontology-core.md` | 개정: 매칭 적용 가능 특징만 분모(M1), 연결 요소 단위 Auto 비활성(M2), 복원 HLC 근거, 충돌 중복 저장 제약, 서버 경로 `Graph` 비적재 + `plan()`, 스냅숏·압축 방향, 구현 수용 항목 |
| `docs/adr/0012-ontology-core.md` | 서버 실행 행 추가, **Owner 승인 요청 준비됨** 표기(승인 범위 = 결론 표, 매칭 기본값·schema.org 정렬·압축 시점은 Proposed 유지) |
| `docs/adr/0003-data-storage.md` §10 | 이벤트 무결성(`event_id` 유일 + 내용 해시) |

## 요청
| 항목 | 담당 |
|---|---|
| DUET: ADR-0012 승인 요청 등록(범위는 REVIEW-HP-022 §4 Q4) | PM |
| 백로그: HP-022 후속 — M1·M2 구현·테스트, `plan(event) -> Vec<RegisterOp>` + PG 차분 시험(PoC C1′) | dev |
