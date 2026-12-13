# Architect → PO 인계 #2 (2026-12-13, HP-026, `arch/session-intake`)

> 기준: PO 브랜치 `86f0c3a`(D-026 기록)까지 병합 후 작업. Architect는 `docs/pm/**` 미수정.

## 1. 산출물
| 파일 | 내용 |
|---|---|
| `docs/architecture/proposals/AP-005-non-aws-data-identity.md` | **HP-026 산출물.** AWS 제외 조건 재제안: DB = Cloud SQL 서울 ×2, KMS = Cloud KMS 서울, Containers ↔ DB = Cloud SQL 커넥터 강제 + Auth Proxy 사이드카 + WIF 단기 토큰(업무 서비스는 Cloudflare Containers 유지), token-vault = Cloud Run 서울(무비밀), IdP = ZITADEL 자체 운영(서울) |
| AP-004 머리말 | 보류 표시(D-026), AWS 이전 시점 기준안으로 보존 |
| ADR-0003 §5, ADR-0004 §3.2·§4 | 현재 Phase 권고를 AP-005로 갱신(상태 변경 없음, Proposed 유지) |

## 2. DUET 요청 (문안: AP-005 §10)
| ID | 요청 |
|---|---|
| D-006·D-007·D-018·D-024 | "AWS 제외 재제안 대기" 표시를 AP-005 권고로 교체 |
| **D-027(신규)** | GCP 계정·결제 개설 + PoC(Q1~Q3) 예산 승인 — 외부 서비스 가입·유료(정지 조건). D-006과 함께 답변 가능 |

## 3. 백로그 요청
| 항목 | 담당 | 비고 |
|---|---|---|
| HP-026 → In Review | PM | AP-005 검수 |
| HP-023 대체: **GCP 비용 견적**(Cloud SQL 서울 전용 코어 ×2, Cloud Run, KMS, Secret Manager, egress) | PM | D-006 답변 선행 조건(AP-005 §8) |
| HP-025 대체: **GCP PoC Q1~Q3** | architect + dev | D-027 승인 후. Q1이 D-024의 핵심(커넥터 강제의 Cloud SQL 원문 확인 포함) |

## 4. Owner께 드릴 핵심 한 줄
AWS 없이도 업무 서비스는 Cloudflare에 두고, **DB·키·IdP·토큰 금고만 GCP 서울**에 두는 구성이 가능합니다(PoC Q1 확인 전제). 사용자 데이터는 국내(서울)에 보관되고, 같은 이미지·표준 PostgreSQL이라 AWS 이전 경로도 유지됩니다.
