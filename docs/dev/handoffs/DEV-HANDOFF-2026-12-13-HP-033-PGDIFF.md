# DEV-HANDOFF 2026-12-13 — HP-033 ③ PG 차분 시험 하네스 (`ontology-pgdiff`, `rust:pgdiff`)

- 근거: AP-003 부록 A §2~§6(결정 (a)), ADR-0011 §4.2, ADR-0003 §3.3·§10, 정규 직렬화 규칙(PO 4b34160)
- 브랜치: `dev/hp-033-pgdiff` (기준: PO 브랜치 346438b)
- 실행 위치: 클라우드 Claude Code 세션, 로컬 Docker PostgreSQL 17(digest 고정, 저장소 밖 데이터)

## 결론

부록 A §6의 P-D1~P-D5를 PostgreSQL 17에 대해 구현해 모두 통과했다(`PROPTEST_CASES=64` 약 13초, 256에서 약 58초). P-D1 "관측 상태 동일"을 만족시키려고 **`Graph`의 상태를 레지스터 테이블 형태로 바꾸고 접기를 `plan()` 연산 적용으로 통일**했다 — PG에서 읽은 레지스터로 만든 그래프와 인메모리 접기의 조회 덤프(facts·neighbors·canonical·entities_of_kind)가 같다. 하네스 결함을 일부러 넣은 변이 4건을 모두 검출했다. CI `rust:pgdiff` job을 추가했다.

## 변경 요약

| 영역 | 변경 |
|---|---|
| `ontology-core` | `registers.rs`(신규): `RegisterState`(부록 A §3 테이블), `apply(op)` = SQL과 같은 LWW(OrderKey가 더 클 때만)·집합 규칙, `resolve_canonical()`(M2 규칙, `RefreshCanonical` 공용). `Graph` 상태 = `RegisterState` + 진단용 `kinds_seen` + 인접 색인, 접기 = `plan()` 연산 적용, `Graph::from_registers`, `registers()`, `canonical_rows()`, `OrderKey::MIN/MAX`. 테스트 3건(레지스터 접기 = 그래프, 레지스터로 만든 조회 = 원래 조회, canonical = resolve_canonical) |
| `crates/ontology-pgdiff`(신규, 시험 전용) | `sql/schema.sql`(부록 A §3 + RLS FORCE + `app.current_user_id()` + 비소유 런타임 역할), `tests/support`(이벤트당 트랜잭션: `SET LOCAL` 범위 → events 행(정규 바이트 = serde_json compact, SHA-256은 SQL `sha256(convert_to(…))`) → 중복·충돌 판정 → 연산별 단조 SQL → `RefreshCanonical`(사용자 advisory lock + `resolve_canonical`) / 테이블 → `RegisterState` 판독), `tests/pgdiff.rs`(P-D1~D5) |
| CI | `rust:pgdiff` job(check stage, `saas-linux-small-amd64`, 15m, PG 17 서비스 digest 고정, `POSTGRES_HOST_AUTH_METHOD=trust`, `PROPTEST_CASES=64`, 규칙 = WEB · MR/MAIN + 지정 경로). `rust` job은 `--exclude ontology-pgdiff`. `check-ci-policy.ts` 필수 job 목록에 추가 + 단위 테스트(누락·태그·서비스 digest) |
| 로컬 | `check-local.sh`에 `pgdiff` 영역(자동 감지·`all` 포함): `PGDIFF_DATABASE_URL`이 있으면 그것, 없으면 같은 digest의 임시 Docker 컨테이너를 띄우고 끝나면 삭제 |
| PoC G1a | 정책을 `app.current_user_id()`로 바꿔 재측정, NULLIF 정책과 같은 실행에서 비교(`POC-G1A.md` §5.1) |

## 검증

| 명령 | 결과 |
|---|---|
| `PROPTEST_CASES=256 cargo test -p ontology-core` | 64 passed(레지스터 3건 신규 포함) |
| `PROPTEST_CASES=64 cargo test -p ontology-pgdiff`(PG 17) | 5 passed, 약 13초 / 256 케이스 약 58초 |
| `PGDIFF_DATABASE_URL` 없이 | 실패(건너뛰지 않음, 설정 안내 메시지) |
| `bash scripts/check-local.sh pgdiff` | 통과, 18초(컨테이너 기동 포함) |
| `cargo clippy --workspace --all-targets --locked -D warnings`, `cargo deny` | 통과 |
| wasm32 빌드, `check-domain-deps.sh` | 통과 — ontology-core 정상 트리 변화 없음(12 crates) |
| `node scripts/ci/check-ci-policy.ts` + 정책 테스트 | ok, 25 pass |
| `bash scripts/check-local.sh all`(secrets·ts·rust·pgdiff·npm·web) | exit 0, 130초 — web e2e 134, 갤러리 e2e 27, pgdiff 5 포함 |

### 시험 내용

| ID | 방법 |
|---|---|
| P-D1 | AP-003 P1 생성기(이벤트 ≤ 48) → 섞은 순서 + 재전달 중복으로 PG 적용 → PG 레지스터 = `Graph.registers()`, `entity_canonical` = `Graph.canonical_rows()`, `Graph::from_registers(PG)`의 조회 덤프 = 접기 덤프, `events` 행(type·해시·payload) 일치 |
| P-D2 | 무작위 `OrderKey` 쌍(HLC 일부러 동률 다수, UUID 바이트 무작위)에서 PG 행 비교 `<`·`=` = Rust `Ord` |
| P-D3 | 같은 이벤트들을 2~4개 세션이 동시에 적용(일부러 겹치는 중복 포함) → P-D1과 같은 결과. 교착·직렬화 오류(40P01·40001)는 재시도 |
| P-D4 | 같은 `event_id`·다른 내용 → `ConflictingDuplicate`, 롤백, 상태 불변. 원래 이벤트 재전달은 `Duplicate` |
| P-D5 | 다른 소유자 범위 = 모든 테이블 0행, 범위 미설정·빈 문자열 = 42501, 내 범위에서 다른 소유자 행 쓰기 = WITH CHECK 42501 |

### 변이 시험(하네스 SQL을 일부러 깨뜨림)

| 변이 | 검출 |
|---|---|
| LWW 조건 반대(오래된 값이 이김) | P-D1, P-D3 |
| LWW 조건 제거(도착 순서대로 덮어씀) | P-D1, P-D3 |
| `RefreshCanonical` 생략 | P-D1, P-D3 |
| 정상 중복을 충돌로 처리 | P-D1, P-D3, P-D4 |

## 의존성 기록 (CLAUDE.md §4)

| crate | 버전(게시일) | 범위 | 사유 | 대안 | 유지보수 상태 |
|---|---|---|---|---|---|
| tokio-postgres | 0.7.19 (2026-12-03), MIT OR Apache-2.0 | `ontology-pgdiff` dev 전용(ADR-0011 §4.2 허용) | PG 17에 병렬 트랜잭션(P-D3)으로 접속, 순수 Rust | sqlx(매크로·의존성 큼), postgres(동기 — 동시성 시험이 번거로움), PGlite(PG 19·단일 연결 — 평가 완료) | rust-postgres 조직, 2026-12 릴리스 |

- 함께 들어온 전이 crate 44개(postgres-protocol·postgres-types 0.6.13/0.2.15, sha2·hmac·md-5 RustCrypto, whoami 등) — 모두 게시 후 3일 이상(가장 최근 siphasher 1.0.5 2026-12-10), `cargo deny` licenses·advisories·bans·sources 통과. 모두 dev 경로라 `ontology-core` 정상 트리는 그대로.

## 편차·확인 필요

1. **`Graph` 내부 표현 변경**(부록 A 범위를 넘는 코어 변경): P-D1의 "관측 상태 동일"은 레지스터만으로 조회를 재현할 수 있어야 가능하므로 접기를 레지스터 기반으로 바꿨다. 동작 변화 2건 — Kind 사실은 현재 주장 중인 채널만, `source_ids()`는 채널별 현재 레코드만(ONTOLOGY-CORE.md §5a). 기존 테스트는 수정 없이 모두 통과. Architect 확인 요청.
2. **스키마 추가 열** `merge_edge.actor_policy_version`: 부록 A의 `actor text`만으로는 `MergeActor::Auto { policy_version }`을 복원할 수 없다.
3. P-D1 덤프에서 **진단(diagnostics)은 제외**: KindConflict는 모든 주장 이력이 필요한데 레지스터에는 마지막 kind만 있다(진단은 인메모리 전용으로 유지).
4. `resolve_facts`/`resolve_neighbors`를 Worker 읽기 경로용으로 따로 추출하지는 않았다 — 지금은 `Graph::from_registers`가 같은 역할을 한다. Worker(Wasm)에서 엔터티 단위 부분 적재로 쓰는 형태는 C1′에서 정한다.
5. HLC는 `bigint`에 넣으려고 2⁶³ 미만이어야 한다(물리 시간 기준 서기 약 10889년까지, 부록 A §1). 넘으면 하네스가 실패한다.
6. CI `rust:pgdiff`의 실제 시간은 GitLab에서 처음 실행해야 확정된다(아래는 추정).

## CI 시간 (D-022 예산용)

| job | 근거 | 예상 |
|---|---|---|
| `rust:pgdiff` | 로컬 2 vCPU(`taskset -c 0,1`, `-j2`) 측정: 빈 빌드 디렉터리에서 컴파일 23초, 테스트(64 케이스) 17초. 서비스 컨테이너 기동·이미지 pull 약 0.5분 가정 | **약 2~3분(SaaS small이 이 측정 환경보다 2~3배 느리다고 가정)**(확인 필요). 실행 조건이 ontology-core·pgdiff·domain-core·Cargo.lock·CI 파일 변경 MR로 한정 |
| `e2e:web`(갤러리 추가분) | 로컬: 갤러리 빌드 약 3초 + e2e 27건 약 25초, Playwright 브라우저는 기존 단계에서 이미 설치 | **+0.5~1분**(확인 필요) |

## Owner 조치

- 없음(로컬 Docker만 사용, 외부 가입 없음).
