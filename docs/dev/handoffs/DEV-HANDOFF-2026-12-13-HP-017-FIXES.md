# DEV-HANDOFF 2026-12-13 — HP-017 리뷰 수정 (REVIEW-HP-017 M-1, m-1~m-4)

- 근거: `docs/design/reviews/REVIEW-HP-017.md` §3, PO 지시(수정 묶음, 브랜치 `dev/hp-017-fixes`)
- 브랜치: `dev/hp-017-fixes` (기준: PO 브랜치 d5bf332)

## 결론

M-1(major)과 m-1~m-4를 모두 고치고 각 항목에 회귀 단언을 붙였다. 갤러리 e2e 30건(기존 27 + 신규 3)을 3회 반복해 90/90 통과, `check-local.sh secrets ts web` exit 0.

## 변경

| ID | 수정 | 회귀 단언 |
|---|---|---|
| M-1 | `.dk-field__reveal { flex: none; white-space: nowrap }`, `.dk-field__input { min-width: 0 }` | 390×844에서 모든 "비밀번호 보기" 버튼 높이 = `control.height-md`, 버튼 오른쪽 끝 ≤ 셀 오른쪽 끝 |
| m-1 | Access Receipt request 예시 = `POLICY_REQUEST`(StatusChip neutral "연결 전"). connected만 "동기화됨" | request 블록 chip에 "연결 전", "동기화됨" 없음 |
| m-2 | 타이포 견본 순서 = FOUNDATIONS §2.2(display → h1–h4 → body → ui → caption → tick → data → quest-*) | Instrument 장의 스타일 순서 목록 일치 |
| m-3 | Data table empty: 행동 버튼을 `.dk-table__action`(`margin-inline-start: space.12`)으로 감쌈(공백 문자 제거) | 계산된 `margin-inline-start` = `--dk-space-12` |
| m-4 | — | hover 단언 2건: Button secondary `background-color` = `bg.hover`, Link standalone `color` = `link.hover`(전환이 끝난 값을 poll로 확인) |

## 함께 고친 것 (시험 안정성)

- 기존 "dialog and sheet open states: axe 0" 시험이 이 브랜치에서 alert Dialog의 danger 버튼 대비 위반으로 3/3 실패했다. 원인은 **열림 페이드(`duration.base`) 중간 프레임을 axe가 측정**한 것이었다. 애니메이션이 끝난 뒤(`document.getAnimations()`에 running 없음) 검사하도록 바꿔 결정적으로 통과한다. 정착 상태에서는 위반이 없다(제품 대비 문제 아님). HP-017 첫 인계 때의 통과는 타이밍 운이었던 것으로 본다.

## Owner 조치

- 없음.
