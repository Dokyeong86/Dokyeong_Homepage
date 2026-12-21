# Governance

> 결론: 디자인 시스템은 Design agent가 소유하고 SemVer로 관리한다. **UI를 바꾸는 PR은 Design 리뷰를 통과해야 하며, 토큰에 없는 색·간격 값은 반려한다.** 대비 스크립트가 실패하면 머지하지 않는다.

## 1. 버전 (SemVer)

| 변경 | 버전 | 예 |
|---|---|---|
| 토큰 삭제·이름 변경·`$type` 변경, 테마/모드 세트 삭제, 컴포넌트 API 파괴적 변경 | **major** | `text.tertiary` → `text.muted` |
| 토큰·테마·컴포넌트 추가, 기존 토큰을 `$deprecated` 처리 | minor | `status.info` 추가 |
| 값 조정(대비 기준 유지·의미 불변), 문서 수정 | patch | `line.control` 3.45 → 3.6 |
| 값 조정으로 의미가 바뀜(예: 경고색 hue 변경) | minor + CHANGELOG에 시각 비교 | |

- 버전 원천: `tokens.json`의 `$extensions["com.dokyeong.version"]`(패키지 버전과 동일하게 유지 — dev 생성기가 일치 검사 권장).
- 지원 중단: DTCG `$deprecated: "대체 토큰 경로 또는 사유"` → 다음 major에서 삭제. 최소 1 minor 동안 유지.

## 2. 기여 흐름

| 단계 | 담당 | 산출 |
|---|---|---|
| 1 제안 | 누구나(주로 dev·Design) | 이슈/브리프: 문제, **기존 조합으로 안 되는 이유**(Subtraction first), 영향 화면 |
| 2 설계 | Design | 토큰·스펙 초안, 대비 실측(스크립트 쌍 추가) |
| 3 기술 확인 | Architect(필요 시) | 생성기·플랫폼(Tauri) 영향, 성능·CSP |
| 4 구현 | dev | `packages/ui/` 컴포넌트 + 테스트(키보드·axe) |
| 5 리뷰 | Design(필수) + Architect | §3 체크리스트 |
| 6 기록 | Design | CHANGELOG, 버전 증가, ACCESSIBILITY §7 점검 기록 |
| 7 승인·머지 | Owner | — |

## 3. UI PR 리뷰 체크리스트 (Design)

| # | 항목 | 반려 기준 |
|---|---|---|
| 1 | 토큰만 사용 | 하드코딩 색·간격·radius·duration(§4 예외 제외), 원시 램프(`primitive.color.*`) 직접 참조 |
| 2 | 대비 | `contrast-check.mjs` 실패, 측정 안 된 새 전경/배경 조합 |
| 3 | 테마 | instrument.light/dark 중 하나에서만 확인, Quest 요소가 업무툴에 혼입 |
| 4 | 키보드 | 포커스 순서 이상, 트랩, `:focus-visible` 표시 없음, 고정 바에 포커스 가림 |
| 5 | 스크린리더 | 이름 없는 컨트롤, 색·아이콘만으로 상태 전달, 상태 변화 미통지 |
| 6 | 모션 | `prefers-reduced-motion` 미처리, 5초 초과 루프에 정지 수단 없음, 레이아웃 속성 애니메이션 |
| 7 | 일관성 | 스펙에 없는 변형 임의 추가, 그림자·카드·알약 버튼 등 금지 표현(CONCEPT §7) |
| 8 | 보안 UX | 3rd-party 연결 화면에 Access Receipt 9행 누락 |
| 9 | 외부 자원 | 외부 폰트 CDN·외부 이미지 URL(SEC-05) |
| 10 | 증빙 | 라이트/다크(해당 시 Quest) Playwright 스크린샷, 접근성 점검 결과 첨부 |

## 4. 하드코딩 예외 목록 (AC1)

토큰 밖 값이 허용되는 곳은 아래뿐이다. 새 예외는 이 표에 추가하는 PR로만.

| 위치 | 값 | 사유 |
|---|---|---|
| `docs/design/assets/quest/src/*` 렌더·페인팅 스크립트 | 붓 터치 색 변주(무작위 jitter), 광원 위치·강도, 보조광 흰색 `#FFFFFF` 0.5 | 생성 예술의 연속값. 기준 색은 `primitive.color.art.*`와 일치(QUEST.md §2·§3). 후속: 렌더 스크립트가 tokens.json을 직접 읽도록 전환(HP-107 후속) |
| Quest 모션 수치 | translateY 8px·220px, scale 1.012, rotate ≤ 1°, 항목 지연 80ms | 연출 진폭은 토큰화 이득이 없음 — QUEST.md §6 표가 원천 |
| 밑줄 오프셋 | 3px | 서체 메트릭 의존 값 |
| Switch 트랙·노브 | 32×16 / 12px | 컴포넌트 고유 형태(COMPONENTS §5) |
| 레이아웃 계산의 상대 단위 | `%`, `vw`·`vh`를 토큰과 함께 쓰는 `clamp()`·`min()`·`calc()`(예: `clamp(var(--dk-grid-margin-compact), 4vw, var(--dk-grid-margin-expanded))`, `min(var(--dk-layout-dialog-sm), calc(100vw - 2 * var(--dk-space-24)))`) | 뷰포트 비례 값은 토큰화할 수 없음. 절대 단위(px·rem) 리터럴은 여전히 금지(REVIEW-HP-017 ③) |
| 컨셉 보드 `docs/design/concept-board/*.dc.html` | 인라인 색·Google Fonts 링크 | 시안 도구 전용. 제품 코드로 복사 금지 |

## 5. 측정·기록 의무

- 대비: 새 조합은 `contrast-check.mjs`의 쌍 목록에 추가해 실측. 문서에는 스크립트 출력만 인용.
- 이미지 위 텍스트: `tools/scrim-check.py`로 실측.
- 컴포넌트: 키보드·VoiceOver·NVDA·axe 결과를 ACCESSIBILITY.md §7에 날짜와 함께.
- 추측 수치 금지: 측정하지 않은 성능·만족도·대비 값은 쓰지 않는다.
