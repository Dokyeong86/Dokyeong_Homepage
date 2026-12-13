# Architect → PO 인계 #4 (2026-12-13, HP-028, `arch/session-intake`)

> 기준: PO 브랜치 `e126a4d`(Owner 결정 D-006 PG·D-018·D-024 기록)까지 병합 후 작업. Architect는 `docs/pm/**` 미수정.

## 1. 산출물 (HP-028 ①~⑤)
| # | 파일 | 내용 |
|---|---|---|
| ① | `docs/architecture/proposals/AP-007-managed-postgres-hyperdrive.md` §2 | PG 제공자 비교·선정: **1순위 PlanetScale Postgres 서울(GCP, Cloudflare 생성·청구, 약 US$10/월 + 사용량)**, 2순위 Supabase 서울(AWS). PoC D1 게이트 5개(서울 beta·저장 암호화·verify-full·PITR·pgvector 0.7). 하부 클라우드 해석은 **신규 D-030** |
| ② | `docs/adr/0003-data-storage.md` §9·§10 | §9(D1 중심 개정 3 초안) **불채택** 표기, §10 신설: Hyperdrive 연결 규칙, **Ontology 원천 = PG**(DO SQLite는 트리거 시 재구성 가능한 읽기 캐시만), RLS `SET LOCAL` 규칙 |
| ③ | `docs/adr/0004-auth-and-token-security.md` §1·§3.2 | **개정 3**: KEK = Secrets Store + 분할 키 + WebCrypto(HSM 아님), 외부 KMS 전환 트리거 3개(restricted scope 커넥터는 전환 전 도입 금지), vault = 전용 Worker + PG `vault` 클러스터 |
| ④ | `docs/adr/0007-runtime-platform.md`, AP-002 | **R3 개정**: 제목·도식·계층 표(Workers/DO = TS 껍데기 + Rust Wasm 1순위, Containers 2순위, 데이터 = Hyperdrive), 이전 대응표. AP-002 §0 개정 메모(Rust 단일 도메인 언어 원칙 유지) |
| ⑤ | AP-007 §4·§5 | D-007·D-029 PostgreSQL 기준 재제안 |
| — | AP-006 머리말 | 채택/불채택 부분 표기 |

## 2. DUET 요청 (문안: AP-007 §7)
| ID | 요청 |
|---|---|
| **D-030 (신규)** | 하부 클라우드 해석: "우리 AWS/GCP 계정을 직접 운영하지 않는 관리형 SaaS 허용" — 권고 허용 |
| D-006 후속 | 제공자: PlanetScale 서울 PoC D1 → 실패 시 Supabase 서울 |
| D-007 | 재제안 4: IdP Worker(Better Auth) + PG `idp`(Hyperdrive, 캐시 끔), PoC C2 게이트. 실패 시 IdP 컨테이너 예외(ZITADEL) 재상정 |
| D-029 | 재제안: (a′) 저장 원본 서울 PG + 엣지·큐·R2 규칙 + 처리방침 고지, 법률 확인 |
| (확인) | D-006 원문 "posture 사용" → PostgreSQL 해석을 Owner가 이의 없이 확정하는지 한 번 더 확인 권고 |

## 3. 백로그 요청
| 항목 | 담당 | 비고 |
|---|---|---|
| HP-028 → In Review | PM | |
| PoC D1·C1′·C2·C3(AP-007 §8) | architect + dev | D-003(Cloudflare 계정) 선행, D-030 답변 후 D1 |
| ADR-0011 갱신: `crates/*-wasm` 어댑터 crate·`workers/*` TS 배치·wasm 도구 버전 고정 | architect | R3 후속(소규모, 다음 인계) |
| BASELINE: SEC-21(KEK 위치) 문구를 ADR-0004 §1 개정 3에 맞춤, SEC-25에 `SET LOCAL` 규칙 추가 | architect | 다음 인계 |
| HP-022(ontology-core 구현)에 `crates/ontology-wasm` 범위 추가 여부 | PM | R3 승인 반영 |
