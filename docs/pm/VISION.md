# VISION

> 상태: Draft v0.1 (2026-12-12, PM agent 1차) — Owner 검토 필요 항목은 `DUET.md` 참조

## 1. 결론
하나의 도메인에서 **(A) Owner 포트폴리오**와 **(B) 개인 비서형 플랫폼**을 함께 운영한다.
B는 "가입 → 3rd-party 연결 → 개인 Ontology 생성 → 비서 기능 사용"의 흐름을 가지며, **Owner 본인이 첫 사용자(dogfooding)** 로서 검증한 뒤 외부에 단계적으로 공개한다.
A는 B 자체를 "직접 기획·운영 중인 제품" 사례로 보여주는 포트폴리오 역할도 한다.

## 2. 페르소나

| ID | 페르소나 | 핵심 니즈 | 우선순위 |
|---|---|---|---|
| P0 | Owner (PM/PO/기술영업 겸업) | 흩어진 업무 도구(메일·캘린더·문서·이슈)를 하나의 맥락으로 묶어 일일 브리핑·검색·질의 | 최우선 (dogfooding) |
| P1 | 포트폴리오 방문자 (채용 담당, 파트너, 고객사) | Owner의 역량·사례를 빠르게 파악 | 높음 |
| P2 | 가입 사용자 (지식노동자) | 본인 계정으로 안전하게 도구 연동, 개인화 비서 | 중간 (Beta 이후) |

## 3. 핵심 개념 — 개인 Ontology

연동된 3rd-party 데이터를 공통 스키마로 정규화한 사용자별 지식 그래프.

| 구성 | 예시 |
|---|---|
| Entity | Person, Organization, Project, Event, Document, Task, Message, Topic |
| Relation | `attends`(Person→Event), `authored`(Person→Document), `mentions`(Message→Entity), `belongs_to`(Task→Project), `related_to` |
| Provenance | `source`(google_calendar 등), `source_id`, `fetched_at`, `scope` — 모든 사실은 출처를 가진다 |
| Identity resolution | 동일 인물/조직을 소스 간 병합(이메일, 도메인, 이름 유사도) — 병합 근거 기록, 사용자가 수정 가능 |

비서 기능은 Ontology 위에서 동작하며, 답변에는 **근거 출처(provenance)를 함께 노출**한다.

## 4. 제품 원칙

1. **Security & Privacy by default** — 최소 scope, 읽기 전용 우선, 토큰 암호화, 사용자 단위 데이터 격리, 언제든 연결 해제·데이터 삭제.
2. **Owner-first** — Owner가 매일 쓰지 않는 기능은 외부 공개하지 않는다.
3. **Explainable** — 비서의 답변·추천은 출처를 보여준다.
4. **Confirm before act** — 3rd-party에 쓰기(메일 발송, 일정 생성)는 명시적 사용자 확인 후에만. 초기 Phase는 읽기 전용.
5. **Incremental** — 각 Phase는 독립적으로 가치를 내고 배포 가능해야 한다.

## 5. Non-goals (현 시점)
- 팀/조직 단위 멀티테넌시, 공유 워크스페이스
- 네이티브 모바일 앱
- 3rd-party에 대한 자동 쓰기 작업(Phase 4 이전)
- 유료 과금(Beta 이후 별도 결정)

## 6. 성공 지표 (초안, Phase별 확정)
| Phase | 지표 |
|---|---|
| Portfolio | 핵심 페이지 Lighthouse Performance/Accessibility ≥ 90, 커스텀 도메인 운영 |
| Platform (dogfooding) | Owner 주 5일 이상 사용, 연결 소스 ≥ 3, 브리핑 유용성 자체 평가 기록 |
| Beta | 초대 사용자 N명(Duet 결정), 보안 사고 0건, 연결 해제·삭제 요청 처리 100% |
