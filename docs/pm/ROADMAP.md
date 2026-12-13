# ROADMAP

> 상태: Draft v0.1 (2026-12-12, PM agent 1차). 일정은 Phase 0 완료 후 실제 처리 속도를 보고 추정한다(현 시점 날짜 약속 없음).

## 요약

```
Phase 0 Foundation ──▶ Phase 1 Portfolio MVP ──▶ Phase 2 Accounts & Security
                                                        │
                    Phase 5 Beta ◀── Phase 4 Ontology & Assistant ◀── Phase 3 Integrations
```

| Phase | 목표 | 주요 산출물 | 종료 기준 (Exit criteria) | 선행 결정 |
|---|---|---|---|---|
| **0. Foundation** | 자율 개발 루프와 안전한 배포 파이프라인 가동 | Legacy 정리, 모노레포 스캐폴드, CI 보안 게이트, Cloudflare preview/prod 배포, 자율 실행 스케줄 | PR마다 preview URL 생성, main 머지 시 prod 배포, CI(타입·린트·테스트·시크릿 스캔·의존성 검사) 통과 | D-001, D-002, D-003 |
| **1. Portfolio MVP** | 공개 포트폴리오 오픈 | Home, About/Career, Works(케이스 스터디), Writing, Contact; YAML 콘텐츠(빌드 시 검증); SEO/OG | 커스텀 도메인 운영, Lighthouse ≥ 90, 실제 콘텐츠 반영 | D-004, D-005 |
| **2. Accounts & Security** | 누구나 가입 가능한 안전한 계정 체계 | 가입/로그인(Passkey + OAuth), 세션 관리, 계정 삭제·데이터 내보내기, 개인정보 처리방침, 감사 로그, Rate limit, 봇 방어 | BASELINE 통제 Phase 2 항목 100% 충족, Owner 계정 운영 | D-006, D-007 |
| **3. Integrations** | 3rd-party 연결 프레임워크 + 첫 커넥터(읽기 전용) | Connector 인터페이스, OAuth 토큰 금고(봉투 암호화), 동기화 잡(Queue/Workflow), 연결 해제·폐기 | Owner 계정에서 커넥터 2개 이상 증분 동기화 안정 동작 | D-008 |
| **4. Ontology & Assistant v1** | 개인 Ontology와 비서 기능 | Entity/Relation 스키마, Identity resolution, 의미 검색 인덱스, 출처 포함 Q&A, 일일 브리핑 | Owner 2주 dogfooding, 답변 출처 정확성 자체 평가 기록 | LLM 제공자 ADR(추후) |
| **5. Beta** | 초대 기반 외부 공개 | 초대/대기열, 운영 모니터링, 장애 대응 런북, 3rd-party 앱 심사 대응 | 외부 사용자 N명 운영, 보안 사고 0 | 앱 심사 범위, 공개 정책 |

## Phase별 리스크 (현 시점 식별)

| ID | 리스크 | 영향 Phase | 대응 |
|---|---|---|---|
| R1 | Google API의 restricted scope(Gmail 등)는 공개 앱에서 검증·보안 평가(CASA) 요구 가능 — **현행 요건 확인 필요** | 3, 5 | 초기 커넥터는 restricted scope 제외(Calendar, GitHub 등), Gmail은 Beta 범위 결정 시 재검토 |
| R2 | Google API User Data Policy의 Limited Use 조항(AI 모델 학습 활용 제한 등) — **현행 조항 확인 필요** | 4 | 사용자 데이터 학습 미사용을 원칙으로 명시 |
| R3 | 개인정보보호법상 국외 이전(Cloudflare, LLM 제공자 등) 고지·동의 — **법률 검토 필요** | 2, 5 | 처리방침에 수탁·국외이전 명시, Beta 전 검토 |
| R4 | 3rd-party 데이터(메일 본문 등)를 통한 prompt injection | 4 | 비서 도구 읽기 전용 기본, 쓰기 작업은 사용자 확인 필수 |
| R5 | 자율 에이전트의 범위 이탈·비용 증가 | 전체 | WIP limit, 정지 조건, Owner만 머지(CLAUDE.md §3–4) |
| R6 | Workers 런타임 제약(번들 크기, Node API 호환성) | 0–4 | ADR-0002에서 런타임 적합성 우선으로 스택 선택 |
