# Architect → PO 인계 #3 (2026-12-13, HP-027, `arch/session-intake`)

> 기준: PO 브랜치 `c312f74`(D-028)까지 병합 후 작업. Architect는 `docs/pm/**` 미수정.

## 1. 산출물
| 파일 | 내용 |
|---|---|
| `docs/architecture/proposals/AP-006-cloudflare-native-data-identity.md` | **HP-027 산출물** — 요청 ①~⑥ 전부: 저장소 배치·SQLite 제약·DO Ontology 적합성(①), Rust 접근 경로 R1/R2/R3와 AP-002 영향(②), 고객용 IdP(③), KMS 대안과 HSM 부재 리스크(④), 국내 상주(⑤), PG 이전 경로(⑥) |
| `docs/adr/0003-data-storage.md` §9 | **개정 3 초안**(Proposed). 승인 전까지 §1~§5 유지 |
| `docs/adr/0004-auth-and-token-security.md` | 갱신 3 메모: §1 HSM 원칙 개정 필요 표시 |
| AP-005 머리말 | 보류 표시(D-028) |

## 2. DUET 요청 (문안: AP-006 §10)
| ID | 요청 | 주의 |
|---|---|---|
| D-006 | 재제안 3으로 교체 | **ADR-0003 Accepted 원칙(PostgreSQL 중심) 변경** — Owner 명시 승인 필요 |
| D-024 | 재제안 3(R3: TS 껍데기 + Rust wasm) | **AP-002·ADR-0007 변경** 포함 |
| D-007 | 재제안 3(IdP Worker, Better Auth) | 선행 D-003, PoC C2 게이트 |
| D-018 | 재제안 3(Secrets Store KEK + WebCrypto) | **ADR-0004 §1(Accepted) HSM 원칙 개정** — Owner 명시 승인 필요 |
| D-027 | **종료** 제안 | GCP 불필요 |
| **D-029(신규)** | 국내 데이터 상주: (a) APAC 최선 노력 + 국외 보관 고지(법률 검토) / (b) 국내 PG | 권고 (a) + 법률 확인 |

## 3. 백로그 요청
| 항목 | 담당 | 비고 |
|---|---|---|
| HP-027 → In Review | PM | |
| HP-023 대체: Cloudflare 요금 확인(Workers Paid 포함량·D1/DO/Vectorize/R2 단가) | PM | 외부 클라우드 대비 고정비 최저 예상 |
| HP-025 대체: PoC C1~C3(Cloudflare 계정만, 신규 외부 가입 없음) | architect + dev | D-003(계정) 선행 |
| 법률 확인: 개인정보 국외 보관·이전 고지 요건 | PM(외부 자문) | D-029 |
| BASELINE SEC-25 개정(RLS → D1 정적 규칙 + 구조적 격리) | architect | D-006 승인 후 |
| HP-022(ontology-core 구현) 영향: `crates/ontology-wasm` 어댑터 crate 추가 | dev | D-024 R3 승인 후 별도 항목 |
