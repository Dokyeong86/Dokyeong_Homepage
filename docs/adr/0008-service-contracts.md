# ADR-0008 서비스 계약: Protobuf 단일 원천, Buf 검사, ConnectRPC

- 상태: **Accepted** — §1의 계약 원칙(Protobuf 단일 원천, Buf lint·breaking 검사, 외부 공개 API는 OpenAPI)(Owner 결정 D-001e·D-001f: AP-002 §3.1 "지금 고정") / **Proposed** — §3 Rust 구현 crate 선택, §2 세부 규칙
- 일자: 2026-12-12
- 결정자: Owner (Architect 초안, PM 리뷰)
- 관련 Duet: D-001b(마이크로서비스), D-001e·D-001f(AP-002 §3.1)
- 관련: ADR-[0002](0002-application-stack.md), [0006](0006-server-boundary-no-rsc.md), [0007](0007-runtime-platform.md), [0011](0011-monorepo-and-toolchain.md), BASELINE SEC-06·SEC-16

## 1. 결론

| 항목 | 결정 | 상태 |
|---|---|---|
| 계약 원천 | **Protobuf(proto3) 단일 원천** — 서비스 간 RPC, 웹·데스크톱 클라이언트 API, 비동기 이벤트 스키마 모두 | Accepted |
| 검사 | **Buf**로 lint + breaking change 검사를 CI 필수 게이트로(첫 `.proto` 추가 시점부터) | Accepted |
| 프로토콜 | **ConnectRPC**: 하나의 서비스 정의로 Connect(HTTP/JSON·바이너리), gRPC, gRPC-Web 동시 제공 | Accepted (AP-001 §2.2, AP-002 승계) |
| 외부 공개 API | OpenAPI 3.x를 Protobuf에서 생성(Phase 5, 외부 공개 시점) | Accepted |
| Rust 구현 crate | 1순위 `connectrpc`, 대체 `tonic`(+gRPC-Web) — 어댑터 뒤에 격리 | **Proposed**(0.x, §3) |

## 2. 규칙 (Proposed)

| 항목 | 규칙 |
|---|---|
| 위치 | `proto/dokyeong/<service>/v1/*.proto`, 이벤트는 `proto/dokyeong/<service>/events/v1/*.proto` |
| 패키지 | `dokyeong.<service>.v1` — 메이저 버전은 패키지 이름으로만 올림(`v2` 신규 패키지 병행) |
| Buf 설정 | `buf.yaml` v2, lint `STANDARD`, breaking `FILE` 기준(Connect JSON 클라이언트가 있으므로 필드 이름 변경도 breaking으로 취급), 비교 대상 `main` |
| 호환성 | 필드 번호·이름 재사용 금지(`reserved`), 필수 의미는 검증 규칙으로 표현, enum 0값은 `*_UNSPECIFIED` |
| 검증 | 메시지 수준 제약 선언(protovalidate 등 — Rust 지원 상태 확인 필요). 서비스는 수신 즉시 검증(SEC-06) |
| 오류 | Connect 오류 코드 + `google.rpc` 오류 상세(`BadRequest`, `ErrorInfo` 등). 내부 오류 메시지·스택은 외부로 노출 금지 |
| 메타데이터 | `traceparent`(W3C), 내부 서비스 토큰 헤더(SEC-16), 요청 ID. 개인정보를 메타데이터에 넣지 않음 |
| 한도 | 서비스별 최대 메시지 크기·deadline 명시(기본값은 Phase 2 PoC 측정 후) |
| 코드 생성 | `buf generate`. Rust: 계약 전용 crate(`crates/contracts`), TS: `packages/contracts`(`@bufbuild/protobuf` 2.x + `@connectrpc/connect` 2.x). 생성 코드 커밋 여부는 Phase 2 PoC에서 결정 |
| 이벤트 봉투 | 이벤트 ID(UUIDv7), 발생 시각, `user_id`, 스키마 버전, 상관관계 ID. CloudEvents 호환 여부는 Phase 3 설계 |

## 3. Rust 구현 성숙도 (2026-12-12 조회, crates.io API)

| crate | 버전 | 최초 게시 | 누적 다운로드 | MSRV | 상태 판단 |
|---|---|---|---|---|---|
| `connectrpc` | 0.10.0 (2026-12-10) | 2025-10-14 | 약 1,070만 | 1.88 | README 자기 서술: "pre-1.0, API는 0.x에서 바뀔 수 있음", ConnectRPC 적합성 테스트 통과(서버 3,600 / 클라이언트 6,872건). 저장소 필드 `github.com/connectrpc/connect-rust` — **ConnectRPC 프로젝트 공식 편입·거버넌스 여부 확인 필요**. 메시지 타입은 prost가 아닌 `buffa`(0.9.2) 사용 |
| `tonic` | 0.14.10 (2026-12-10) | — | 약 5.2억 | 1.88 | gRPC 전용, 사용량 최대. 브라우저는 gRPC-Web 계층 필요. 메시지 타입 `prost` 0.14.6 |
| (TS) `@connectrpc/connect` | 2.4.1 | — | — | — | 1.x 이후 안정 라인 |
| (TS) `@bufbuild/protobuf` | 2.17.0 | — | — | — | — |
| (CLI) `@bufbuild/buf` | 1.76.0 | — | — | — | — |

**판단(Proposed)**: Connect 프로토콜을 Rust에서 그대로 제공할 수 있는 `connectrpc`를 1순위로 두되, 0.x·신생(약 14개월)이므로
1. RPC 프레임워크 타입은 `adapter-rpc` crate 밖으로 노출하지 않는다(서비스 로직은 포트 trait 구현만).
2. Phase 2 PoC 통과 기준: TS `@connectrpc/connect` 클라이언트와 상호운용(단항·서버 스트리밍), deadline 전파, 최대 메시지 크기 제한, 오류 상세 왕복, OpenTelemetry 컨텍스트 전파.
3. 기준 미달 또는 유지보수 중단 징후(6개월 무릴리스, 보안 권고 미대응) 시 `tonic` + gRPC-Web으로 대체 — 계약(`.proto`)은 그대로.

## 4. 결정의 결과
| 구분 | 내용 |
|---|---|
| 장점 | 언어 중립 계약 1벌로 Rust·TS·(향후) 외부 클라이언트 동시 지원. breaking change를 CI에서 기계적으로 차단. 이벤트 스키마도 같은 규칙 |
| 비용 | 코드 생성 파이프라인 유지, Rust Connect 구현 0.x 추적 |
| 되돌리기 | RPC 구현 교체는 어댑터 교체(중간). Protobuf 자체 폐기는 높은 비용(그래서 지금 고정) |

## 5. 확인 필요 사항
- `connectrpc` crate의 ConnectRPC 공식 프로젝트 편입·보안 대응 정책
- Rust용 protovalidate 구현 상태
- Protobuf → OpenAPI 3.x 생성 도구 선택(Phase 5)
