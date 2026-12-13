# DEV-HANDOFF 2026-12-13 — PoC G1a 그래프 질의 규모 실측, 로컬 (HP-029, D-032 ②)

- 브리프: `docs/pm/briefs/DEV-LOCAL-01.md` T3
- 브랜치: `dev/hp-029-poc-g1a` (기준: `claude/tender-ramanujan-e9yruj` @ 66edb4f)
- 산출물: `docs/dev/POC-G1A.md`(결과·방법·한계), `poc/g1/`(재현 스크립트, workspace 밖)
- 실행 위치: 클라우드 Claude Code 세션(Owner PC 아님), 로컬 Docker PostgreSQL 17 — 외부 가입·클라우드 리소스 없음

## 결론

로컬 PG 17에서 PG 경로의 그래프 질의는 AP-008 T1 후보치(300 ms)보다 1~2자릿수 빠르다: 10⁵ 노드 2홉 p95 1.26 ms, 3홉 p95 7.20 ms, 10⁶ 노드 3홉 p95 24.53 ms(포함 인덱스로 7.00 ms). Rust 메모리 내 알고리즘(PageRank·WCC·LPA)은 노드 20만에서 119 ms·97 MiB로 상한(20만·2초) 안이다. **네트워크(Worker → Hyperdrive → 서울 PG)와 콜드 캐시가 빠진 측정**이므로 T1 판정은 G1b 후에 한다.

## 검증 명령과 결과

| 명령 | 결과 |
|---|---|
| `bash poc/g1/run.sh` | exit 0, 125초. RLS 격리 검사 5항목 통과, 질의 4종 × 사용자 4 × 인덱스 구성 2 = 32건 측정, 알고리즘 4건 |
| 격리(`sql/isolation.sql`, `app_runtime`) | 미설정 0행, u1 범위 50,000행·타 소유자 0, u1 범위의 u2 조회 0행, COMMIT 후 0행 |

## 편차

1. 실행 위치: Owner PC 아님(T0 인계 참조). Docker는 세션 컨테이너에서 기동.
2. 열 이름 `owner_id`(브리프) — ADR-0003 §3.2는 `user_id`.
3. 사용자 2×10⁵ 노드(u3)를 추가해 알고리즘 상한(노드 20만)을 직접 측정.
4. 알고리즘은 외부 crate 없이 std만 사용(petgraph 미도입).
5. 인덱스 구성 B(`INCLUDE` 포함 인덱스)를 추가 측정 — 브리프 범위 밖이지만 비용이 작고 10⁶ 노드 3홉을 3.5배 개선해 기록.

## 확인 필요

1. **RLS 정책 식**: `current_setting('app.user_id', true)::uuid`는 같은 세션에서 `SET LOCAL`을 쓴 뒤에는 빈 문자열이 남아 **오류**를 낸다(첫 실행에서 재현). PoC는 `NULLIF(…, '')::uuid`로 0행 처리. ADR-0003 §3.3 정책 문구를 어느 동작(오류 vs 0행)으로 할지 Architect 결정 필요.
2. G1b 조건: Hyperdrive 경유 왕복 지연, 관리형 인스턴스 메모리(콜드 캐시), 동시성, UUIDv7.
3. wasm32에서 알고리즘 시간·메모리(Workers 메모리 한도 128 MB로 알려짐) — 20만 노드 97 MiB(native)라 한도에 근접.
4. 합성 그래프에 커뮤니티 구조가 없어 LPA 결과(1개)는 의미 없음 — 시간만 유효.

## Owner 조치

- 없음.

## 후속 제안

- G1b 질의 세트에 포함 인덱스(B)와 양방향 3홉 탐색 변형을 함께 넣어 비교.
- `crates/ontology-graph`(AP-008 §5) 도입 시 CSV 대신 정수 ID 이진 적재 경로.
