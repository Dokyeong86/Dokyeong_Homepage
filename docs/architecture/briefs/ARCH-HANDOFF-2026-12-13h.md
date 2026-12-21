# Architect → PO 인계 #8 (2026-12-13, HP-033 ③ 레지스터 스키마, `arch/session-intake`)

> 기준: PO 브랜치 `1564241`까지 병합 후 작업.

| 파일 | 내용 |
|---|---|
| `docs/architecture/proposals/AP-003-appendix-A-register-schema.md` | `RegisterOp` 정의·이벤트 → 연산 매핑, PG 테이블(모두 `user_id` 선두·RLS), 단조 SQL 템플릿(LWW = 더 큰 OrderKey만, 집합 = 삽입만 → 잠금 불필요), 비단조 예외 `RefreshCanonical`(사용자별 advisory lock + Wasm 재계산), 읽기 경로(엔터티 단위 해석 함수), 차분 시험 P-D1~P-D5 |
| AP-003 §1, ADR-0003 §10 | 부록 A 연결. §3.2 `entities`·`relations` 프로젝션은 레지스터 테이블 + 읽기 뷰로 대체 |

요청: HP-033 ③ 착수 조건 충족(스키마 초안). CI 차분 시험용 내장 PG(PGlite 등) 지원 범위는 확인 필요 — Dev 착수 시 첫 확인 항목.
