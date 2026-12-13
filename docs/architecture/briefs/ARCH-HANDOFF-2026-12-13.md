# Architect → PO 인계 (2026-12-13, `arch/session-intake`)

> Architect 클라우드 세션(D-023). 아래 커밋을 PO 브랜치(`claude/tender-ramanujan-e9yruj`)에 반영할지는 PO 세션이 결정한다. Architect는 `docs/pm/**`를 수정하지 않았다 — §2·§3은 PO 등록 요청이다.
> 브랜치 기준: PO 브랜치 `3b9cac8`까지 병합 완료(충돌 없음).

## 1. 산출물

| 커밋 | 내용 | 관련 |
|---|---|---|
| `9c61c62`, `a169edd` | **AP-004** 데이터·KMS·IdP 제공자와 Cloudflare ↔ AWS 연결 경로(원래 AP-003으로 작성 → PO 배정 번호와 충돌해 AP-004로 변경). ADR-0003·0004·0007 연결 | D-006·D-007·D-018, 신규 D-024 |
| `933c957` | ADR-0013 "확인 필요" 16 → 8건: GitLab 문서 원본으로 Free 등급 확정(프로젝트 변수 환경 범위 Free 등), 롤백 제약, 사전 빌드 컨테이너 이미지 | HP-020 |
| `2bf2a76` | **AP-003 Ontology 코어 명세** + **ADR-0012(Proposed)** — RUN-05 B1 | HP-021(추정 — PO 확인) |
| `8c946fb` | **REVIEW-HP-020**: 승인(blocker 0, major 1 조건부, minor 4), 편차 D1~D6 수용, 제약 문서 갱신 | HP-020 |
| `ee417f0` | ADR-0005 §4.1 클라우드 세션 자격 증명 | D-023 후속, D-020 |

## 2. DUET 등록 요청

| ID | 문안 위치 | 긴급도 |
|---|---|---|
| D-006 | AP-004 §8 | Phase 2 착수 전 |
| D-007 | AP-004 §8 (선행: D-003 도메인) | Phase 2 착수 전 |
| D-018 | AP-004 §8 — 권고 K4(token-vault만 AWS 서울, IAM 태스크 역할) | Phase 3 착수 전(D-006과 함께 답변 가능) |
| **D-024(신규)** | AP-004 §8 — Containers → RDS 사설 연결 PoC P1, 실패 시 DB 사용 서비스 AWS 배치. **D-001c 적용 범위 조정 가능성** | Phase 2 착수 전 |
| **D-020-1 승격** | GitHub `main` 보호가 현재 **미설정**(API 확인: `protected=false`, ruleset 0). 클라우드 세션 3개가 push 권한을 가진 상태 → **지금 설정 권고**(또는 GitLab 이전 직후 GitHub 저장소 보관 처리) | **즉시** |
| **D-020-4 재검토** | ADR-0005 §4.1 — GitLab.com Free는 Project Access Token 불가 → 클라우드 세션용 **봇 계정 권고**(외부 계정 생성 = Owner 결정) | GitLab 이전 후 클라우드 세션 push 시작 전 |

## 3. 백로그 반영 요청

| 항목 | 담당 | 시점 | 근거 |
|---|---|---|---|
| ontology-core 구현(AC-O-01~11) | dev | PO 판단 | AP-003 §10 |
| REVIEW-HP-020 M1(fork MR + heavy runner) | dev | PC runner 등록 전 | REVIEW-HP-020 §3 |
| REVIEW-HP-020 m1~m4(Access 검사 강화, 롤백 입력 검증, 운영 검증 재시도, G4-post 실패 절차) | dev | HP-005 전 | REVIEW-HP-020 §3 |
| PoC P1~P3(AWS·Cognito, 유료 리소스) | architect + dev | D-006·D-007·D-024 답변 후 | AP-004 §5 |
| AWS 비용 견적 확정(요금 계산기) | PM | D-006 답변 전 | AP-004 §7 |

## 4. 남은 Architect 항목
- ADR-0013 남은 "확인 필요" 8건: 대부분 첫 GitLab 파이프라인·미리보기 PoC 실측 대상(이전 후).
- HP-011 AC1(Accepted 범위 확인)은 D-016과 함께 Owner 답변 대기.
- ADR-0003·0004의 "확인 필요"는 AP-004 PoC로 해소 예정.
