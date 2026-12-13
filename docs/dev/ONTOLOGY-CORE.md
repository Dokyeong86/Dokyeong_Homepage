# `crates/ontology-core` 구현 기록 (HP-022, AP-003 · ADR-0012)

- 작성: Dev agent, 2026-12-13(HP-033 ①② 반영 갱신). 브리프: `docs/pm/briefs/DEV-LOCAL-01.md` T2, HP-033. 근거: AP-003(Proposed), ADR-0012(Proposed), ADR-0011 §2·§2.1·§4.2.
- **전제: AP-003·ADR-0012는 Proposed다.** PO 브리프가 명시적으로 배정해 구현했다. Owner가 ADR-0012를 다르게 확정하면 이 crate도 고쳐야 한다.

## 1. 결론

| 항목 | 결과 |
|---|---|
| 수용 기준 | AC-O-01~11 충족(§2). 해석이 필요했던 부분은 §4에 적었다 |
| 테스트 | ontology-core 52건(단위 14, 골든 2, 가드 2, 속성 기반 7, 시나리오 27) + domain-core 16(+doctest 1) + ports 4, `PROPTEST_CASES=256`. HP-033에서 M1 7건·M2 3건(속성 1) 추가 |
| 성능(AC-O-10, 게이트 아님) | 이벤트 10만 건 접기 **약 192 ms(1.9 µs/건)**, `neighbors` 1,000회 **약 20 ms(20 µs/회)**, 접기 중 RSS 증가 **약 104 MiB** |
| 주의 | 메모리: 이벤트 1건당 약 1 KiB(이벤트 원본 + 상태 보관). Workers 메모리 한도(128 MB로 알려짐 — 확인 필요) 안에서 사용자당 수십만 이벤트를 한 번에 올리는 구성은 어렵다 → 스냅숏·압축(Phase 4) 전에는 서버·데스크톱 쪽 사용이 현실적 |

## 2. 수용 기준 대응

| AC | 내용 | 근거 |
|---|---|---|
| AC-O-01 | workspace 멤버, native·wasm32 빌드, clippy `-D warnings`, test가 `--locked`로 통과 | `Cargo.toml` members `crates/*`. `cargo build -p ontology-core --target wasm32-unknown-unknown --locked` 통과(디버그 6초). CI `rust` job·`check-local.sh`에 같은 명령 추가 |
| AC-O-02 | `check-domain-deps.sh` 통과 | `ok: ontology-core (12 crates in normal tree)` — domain-core, serde(+serde_core/serde_derive), thiserror(+impl), uuid, proc-macro2, quote, syn, unicode-ident |
| AC-O-03 | 정상 의존성 = domain-core·uuid·serde·thiserror, dev = proptest·serde_json, `deny.toml` 통과 | `crates/ontology-core/Cargo.toml`, `cargo deny --locked --all-features check` ok. 의존성 기록 §5 |
| AC-O-04 | §2·§3 타입·이벤트 변형·이름 일치 | `src/{ids,kind,value,hlc,event}.rs`. 이름이 다른 곳은 §4 표 |
| AC-O-05 | P1~P5, U1~U4 | `tests/properties.rs`(P1 순서 무관, P2 병합 후 취소, P3 멱등, P4 수렴, P5 교차 소유자), U1 `src/hlc.rs`, U2 `src/identity.rs`, U3 `tests/scenarios.rs`, U4 `tests/golden.rs` |
| AC-O-06 | `HashMap`·`HashSet`·부동소수점 없음 | `tests/guards.rs`가 `src/` 전체를 검사(식별자·실수 리터럴). Jaro-Winkler도 정수 유리수 연산 |
| AC-O-07 | 두 `OwnerId`/`Graph`를 받는 공개 함수 없음, `OwnerMismatch` 테스트 | `tests/guards.rs`(공개 시그니처 검사), `tests/scenarios.rs::owner_mismatch_is_rejected_and_changes_nothing`, P5 |
| AC-O-08 | 이름만 일치하면 어떤 가중치에서도 AutoMerge 없음 | `tests/properties.rs::ac_o_08_name_only_never_auto_merges`(가중치·임계값 무작위 256건) + 시나리오 테스트 |
| AC-O-09 | 이벤트 변형마다 골든 JSON 1개, 왕복 | `tests/golden/*.json` 12개, 파일 목록이 변형 목록과 정확히 같은지도 검사 |
| AC-O-10 | 성능 측정 기록 | §3 |
| AC-O-11 | domain-core 변경 + 기존 테스트 유지 + 신규 필드 테스트 | `define_id!` 공개(+serde), Provenance 확장(`source_ref`→`source_id`, `observed_at`→`fetched_at`, `scope`·`confidence`·`transform_version` 추가, `ProviderId` 검증 newtype). 기존 테스트 8건 유지(Provenance 2건은 새 이름으로 갱신), 신규 테스트 8건 |

## 3. 성능 측정 (AC-O-10, 게이트 아님)

```bash
cargo run --release -p ontology-core --example perf
```

- 환경: 클라우드 세션 컨테이너, Intel Xeon 2.30 GHz(4 vCPU), rustc 1.97.0, release 프로필(`lto = "thin"`, `codegen-units = 1`). native x86_64만 측정 — wasm32 실행 시간은 측정하지 않았다(확인 필요).
- 데이터(결정적 LCG): 단일 소유자, 엔터티 10,000(Person/Event/Project), 속성 20,000(이름·이메일, 20%는 UserInput), 관계 69,000(평균 차수 ≈ 13.8), 병합 500, 억제 500 = 이벤트 100,000건, **섞은 순서로** 적용.
- AP-003 §4는 "`cargo test --release`에서 측정"이라고 했으나 테스트 실행 시간을 늘리지 않으려고 `examples/perf.rs`로 분리했다(편차 §4-12).

| 측정 | 1회 | 2회 | 3회 | 중앙값 |
|---|---|---|---|---|
| 접기(100,000건 `apply`) | 191.8 ms | 193.9 ms | 192.3 ms | **192.3 ms (1.92 µs/건)** |
| 첫 파생 계산(병합 연결 요소·억제 집합·진단) | 21.7 ms | 20.9 ms | 19.5 ms | 20.9 ms |
| `neighbors(_, Depth::One)` × 1,000 | 19.3 ms | 21.7 ms | 19.8 ms | **19.8 ms (19.8 µs/회)** — 결과 합계 15,485 |
| `facts` × 1,000 | 13.3 ms | 12.8 ms | 12.4 ms | 12.8 ms |
| `entities_of_kind(Person)` | 5.6 ms | 5.4 ms | 5.3 ms | 5.4 ms (3,036 뷰) |
| 접기 중 RSS 증가 | 106,296 KiB | 106,312 KiB | 106,312 KiB | **≈ 104 MiB** |

- 같은 측정의 첫 실행(빌드 직후)은 접기 281 ms·`neighbors` 26.7 ms였다(캐시 상태 차이로 추정).
- 쓰기 1건마다 파생 캐시를 비우고 다음 조회에서 다시 계산한다. 쓰기와 조회가 번갈아 오는 패턴에서는 조회마다 약 20 ms가 든다 → 일괄 적용 후 조회하는 사용 방식을 전제로 한다. 증분 갱신은 후속 과제(§6).

## 4. 해석·편차 (Architect 확인 요청 포함)

| # | 항목 | AP-003 | 구현 | 이유 |
|---|---|---|---|---|
| 1 | URL 값 | `Url(BoundedText)` | `Url(UrlText)` newtype | 검증 안 된 `BoundedText`가 URL로 들어가지 못하게 |
| 2 | `PropertyValue` 직렬화 | `#[serde(tag = "type")]` | `tag = "type", content = "value"`(인접 태그) | 내부 태그는 `Integer(i64)` 같은 원시값 변형을 표현할 수 없다 |
| 3 | `SuppressionId` | §2.1 목록에 없음 | 추가 | §3.2 `FactSuppressed`가 사용 |
| 4 | `EntityRestored` | "restore가 관측 제거" | 페이로드에 관측 목록이 없어 **OrderKey가 더 작은 사용자 삭제를 관측한 것으로 본다**(HLC 인과) | 순서 무관 결정성 유지 |
| 5 | 제공자 삭제 | 채널 LWW | 채널별 LWW, **살아 있는 채널이 하나라도 있으면 보임** | 한 소스 삭제가 다른 소스의 엔터티를 지우지 않게 |
| 6 | `FactRef::Kind` 억제 | 의미 미정 | 뷰의 `kind()` = `None`, `entities_of_kind`에서 제외(엔터티 자체는 조회 가능) | 사용자가 "종류가 틀렸다"고 표시하는 경우 |
| 7 | Auto 병합 비활성 조건 | **개정(REVIEW-HP-022 M2, HP-033 반영)** | User 간선 요소 → 그 안에서 이미 합쳐진 거부 쌍은 사용자 우선으로 무시 → Auto 간선을 더했을 때 남은 거부 쌍을 품는 요소의 **Auto 간선 전부 비활성** → 최종 요소 재계산 | 이전 구현(정확한 쌍만)은 B–C(User)·C–A(Auto)로 거부된 A–B가 합쳐지는 결함이 있었음. 속성 테스트 `m2_rejected_pairs_only_join_through_user_edges`가 이전 규칙을 검출(변이 시험) |
| 8 | 매칭 총점 | **개정(REVIEW-HP-022 M1, HP-033 반영)** | 적용 가능 특징만 분모(양쪽에 데이터가 있을 때), `FeatureScore.applicable` 기록(이전 증거는 serde 기본값 `true`), 적용 가능 특징 0개 → `NoMatch` | 리뷰 예시 10,000 / 9,700 / 7,900 / 이름만 Suggest를 테스트로 고정. 같은 제공자지만 다른 레코드면 `SameSourceId`는 적용 가능·0점 |
| 9 | 거부 쌍 매칭 | 자동 병합만 금지 | `NoMatch`(제안도 안 함) | 사용자가 이미 "다르다"고 답함 |
| 10 | Jaro-Winkler | prefix 0.1, 최대 4 | + Winkler 원 논문의 **Jaro > 0.7일 때만 보정** | 참조 값(0.961/0.840/0.813) 재현 |
| 11 | `Clock` 포트 | `now_millis() -> i64` | 기존 `ports::Clock::now() -> Timestamp` 재사용, `IdSource`는 `crates/ports`에 신규 | 기존 포트와 중복 방지 |
| 12 | 성능 측정 위치 | `cargo test --release` | `examples/perf.rs` | 테스트 시간 증가 방지, 테스트 skip 없음 |
| 13 | `ConflictingDuplicate` | 오류 반환 | 먼저 적용된 쪽 유지(이 경우만 순서 의존) | 프로토콜 위반 — 어댑터가 격리해야 함 |
| 14 | `facts()` 범위 | 모든 채널 | 채널별 최신 kind 주장 + 값이 있는 속성 레지스터 + 살아 있는 관계(억제 여부 표시) | 같은 채널의 과거 이력은 이벤트 로그 몫 |
| 15 | `*-wasm` crate | ADR-0011 §2.1 | **만들지 않음.** 따라서 `pnpm-workspace.yaml`의 `workers/*`, `wasm-bindgen-cli` 버전 고정은 보류 | 브리프 문구 "첫 `*-wasm` crate 도입 시"에 해당하지 않음. ontology-core의 wasm32 빌드만 CI에 추가 |

## 5. 의존성 기록 (CLAUDE.md §4)

| crate | 버전(게시일) | 범위 | 사유 | 대안 | 유지보수 상태 |
|---|---|---|---|---|---|
| serde | 1.0.230 | domain-core·ontology-core 정상 | 공개 타입 직렬화(AP-003 §7), 허용 목록 | 수작업 직렬화 | 이미 workspace 사용 |
| thiserror | 2.0.21 (2026-09-23) | domain-core·ontology-core 정상, `default-features = false` | 오류 타입 정의, 허용 목록(ADR-0011 §4.2) | 수동 `Display` 구현 | dtolnay 유지, MIT OR Apache-2.0 |
| serde_json | 1.0.157 (2026-12-07) | dev 전용 | 골든·직렬화 테스트 | 없음(JSON 골든이 요구사항) | 이미 lockfile에 있음 |
| proptest | 1.12.0 (2026-10-10) | dev 전용, `default-features = false, features = ["std"]` | P1~P5 속성 기반 테스트(AP-003 §8) | quickcheck(축소 기능 약함), 자체 생성기 | proptest-rs 조직 유지, MIT OR Apache-2.0, MSRV 1.88 |

- proptest가 끌어오는 dev 전이 의존성(신규): autocfg 1.5.1, bitflags 2.13.2, chacha20 0.10.2, core_detect 1.0.0, cpufeatures 0.3.2(2026-12-09), getrandom 0.4.4(2026-12-07), num-traits 0.2.19, r-efi 7.2.0, rand 0.10.5(2026-12-09), rand_core 0.10.1, rand_xorshift 0.5.0, regex-syntax 0.8.12, unarray 0.1.4. 모두 게시 후 3일 이상, `cargo deny` licenses·advisories·bans·sources 통과. 정상 트리에는 들어가지 않는다(`check-domain-deps.sh`).
- `r-efi`는 `MIT OR Apache-2.0 OR LGPL-2.1-or-later` — cargo-deny가 허용 라이선스 조합으로 통과시켰다(MIT 선택).

## 5a. HP-033 ③ — 레지스터 상태와 PG 차분 시험

- `Graph`의 상태를 부록 A §3의 레지스터 테이블(`RegisterState`)로 바꾸고, 접기 = `plan()` 연산 적용으로 통일했다(인메모리와 PostgreSQL이 같은 LWW·집합 규칙). 조회는 레지스터만 읽으므로 `Graph::from_registers(PG 스냅숏)`이 같은 조회 결과를 낸다. `resolve_canonical()`이 `RefreshCanonical`의 공용 함수.
- 동작 변화 2건: Kind 사실은 **현재 그 엔터티를 주장하는 채널**만 나열(소스에서 삭제된 채널의 과거 주장은 이벤트 로그 몫), `source_ids()`는 채널별 현재 레코드에서 가져온다. KindConflict 진단은 그래프 내부의 `kinds_seen`(레지스터 아님)으로 유지.
- 성능(같은 예제): 10만 이벤트 접기 약 245 ms(이전 192 ms — 연산 생성 비용), 접기 중 RSS 증가 약 77 MiB(이전 104 MiB — 이력 대신 레지스터만 보관).
- `crates/ontology-pgdiff`: P-D1~P-D5를 PostgreSQL 17에 대해 검증(상세는 HP-033 인계 문서).

## 6. 한계·후속

- 메모리: 이벤트 원본을 모두 보관(중복 판정·재전송용)하고 OR-Set 태그·삭제 집합이 줄지 않는다. 스냅숏·인과 안정 이후 압축은 Phase 4(AP-003 §11).
- 파생 캐시(연결 요소·억제·진단)는 쓰기마다 전체 재계산. 쓰기·조회가 섞이는 부하에서는 증분 union-find로 바꿀 필요가 있다.
- wasm32 실행 성능·크기는 `*-wasm` crate(PoC C1′)에서 측정.
- schema.org 정렬(`Project`·`Task`·`Topic`)은 ADR-0012 확인 필요 사항 그대로.
