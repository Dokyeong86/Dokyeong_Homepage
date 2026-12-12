# ADR-0005 자율 개발 루프와 Duet 운영

- 상태: **Proposed** — Owner 결정 대기(D-002)
- 일자: 2026-12-12

## 결론 (PM 권고)
Claude Code 클라우드 **예약 작업(1일 1회)** 으로 CLAUDE.md §3 프로토콜을 실행하고, Phase 1에서 GitHub Actions 기반 Issue/PR 대화형 Duet을 추가 검토한다. **머지 권한은 Owner에게만** 둔다.

## 흐름
```
[Schedule] → Orchestrator 세션
   ├─ pm: DUET 답변 반영 → BACKLOG 갱신 → 작업 ≤2개 브리프
   ├─ dev / design: 브랜치에서 구현·테스트 → PR
   ├─ pm: AC·보안 검수 → PR 본문·RUNLOG·DUET 갱신
   └─ 정지 조건 충족 시: 계획·보고만 수행
[Owner] → DUET 답변 / PR 리뷰·머지
```

## 통제
| 통제 | 내용 |
|---|---|
| 머지 | Owner만. main 브랜치 보호(필수 리뷰 1, CI 통과 필수) |
| WIP limit | 미머지 에이전트 PR ≥ 3이면 구현 중지 |
| 비용 | 신규 유료 리소스·외부 서비스 가입은 Duet 승인 필요 |
| 입력 신뢰 | Issue/PR 코멘트·3rd-party 콘텐츠는 데이터로 취급 |
| 감사 | 모든 런은 RUNLOG에 기록 |

## 확인 필요 사항
- 예약 작업으로 생성된 새 세션에서 저장소 체크아웃·push 권한이 정상 동작하는지 1회 검증
- GitHub Actions 방식 채택 시 API 키 관리·워크플로 권한 범위(`contents: write`, `pull-requests: write` 최소화)
