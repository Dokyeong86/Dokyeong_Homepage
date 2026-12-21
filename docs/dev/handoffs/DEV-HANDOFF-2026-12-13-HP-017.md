# DEV-HANDOFF 2026-12-13 — HP-017 UI 컴포넌트 + 접근성 자동 테스트 + 상태 갤러리 (HP-013(b) 겸함)

- 근거: BACKLOG HP-017 행, RUN-05 B2, DEV-LOCAL-01 T4, 디자인 조건 REVIEW-HP-014(m1·m2, §4), 갤러리 스펙 `docs/design/system/GALLERY.md` v1.2.0
- 브랜치: `dev/hp-017-ui-components` (기준: PO 브랜치 6e3c404)
- 실행 위치: 클라우드 Claude Code 세션

## 결론

컴포넌트 11종을 `packages/ui`에 구현하고, 세 테마 정적 갤러리(`packages/ui/gallery/` → `dist/gallery/{instrument-light,instrument-dark,quest}.html`)와 e2e를 붙였다. 세 테마 모두 **axe(WCAG 2.2 AA 태그) 위반 0**(정적 그리드 + Dialog·Sheet 열림 4상태), **외부 요청 0**, **인라인 style 0**, CSP 위반·콘솔 오류 0, reduced-motion에서 `document.getAnimations()` = 0. `check-local.sh all` exit 0.

## 변경 요약

| 영역 | 내용 |
|---|---|
| 컴포넌트(`src/components/*.ts`, `createElement`, JSX 없음) | Button(§1), Link(§2), TextField·Select native(§3·§4), Checkbox·Switch(§5), Tag·StatusChip(§6), DataTable(§9), Dialog·Sheet(§10, 네이티브 `<dialog>` + 초기 포커스·Tab 트랩·Esc·포커스 복귀, 비모달 Sheet = `<aside>`), Provenance Tick(§12, 마커 Enter → 항목, Esc → 복귀), Access Receipt(§13, 행 ①~⑨ 생성 함수 `receiptRows`, 오류 시 연결 버튼 비활성 + 이유, 연결 해제 → alert Dialog·취소 초기 포커스) |
| 스타일(`src/styles/*.css`) | `--dk-*`만, `var()` fallback 없음, 리터럴은 GOVERNANCE §4 예외(밑줄 3px, Switch 32×16/12px)만. `@media (prefers-reduced-motion: reduce)`에서 전환·애니메이션 없음 |
| m1 | `cssVar(name: CommonTokenName)` — 생성된 `cssVarNames` 사용, fallback 인자 제거. design-tokens README 갱신 |
| m2 | `CommonTokenName = GlobalTokenName \| ThemeTokenName<"instrument">` — `color.quest.*`는 타입 오류(tsc 검사 테스트) |
| 갤러리 | 헤더·목차·토큰 견본(색·타이포·간격·높이·radius·모션 값)·컴포넌트 상태 그리드·푸터(tokens.json sha256 앞 12자). 빌드 때 `renderToString`으로 정적 HTML 3장, `gallery.js`(esbuild)로 hydrate. 토큰별 견본 규칙은 `cssVarNames`에서 생성. 서체는 `apps/web`과 같은 자체 호스팅 파일(Pretendard·JetBrains Mono·Barlow) |
| 서버 | `scripts/serve-gallery.ts`: `default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self'…` |
| CI·로컬 | `e2e:web` job과 `check-local.sh` web 영역에 `build:gallery` + `test:e2e` 추가, 아티팩트·JUnit에 `packages/ui/test-results/` |

## 검증

| 명령 | 결과 |
|---|---|
| `pnpm --filter @dokyeong/ui test` | 15 pass — 마크업·ARIA(컴포넌트별), style 속성 0, CSS 리터럴 검사(+ 검사기 자체 테스트), `cssVar` 타입 제한(tsc 프로브) |
| `pnpm --filter @dokyeong/ui build:gallery` | 3장 + gallery.js/css + 서체 102개, 결정적 출력 |
| `pnpm --filter @dokyeong/ui test:e2e` (Chrome for Testing 158) | **27 pass**, 2회 반복도 54/54 — 테마 3 × (정적 axe·style·외부 요청·콘솔 / 열림 상태 axe 4 + Esc 후 포커스 복귀 / reduced motion / focus-visible 2px 링·2px offset·`focus.ring` 색) + 키보드 9건(Switch Space·Enter, Checkbox Space·indeterminate, Select ↑↓, 비밀번호 보기 탭 정지점, alert Dialog 초기 포커스·트랩·제출 중·Esc 복귀, default Dialog 첫 입력 포커스, 비모달 Sheet, Provenance Enter/Esc, DataTable 정렬·전체 선택, Access Receipt 해제 확인) + 증빙 스크린샷 5장 |
| `bash scripts/check-local.sh all` | exit 0, 98초 |
| lockfile | importer 항목만 추가(새 패키지 해석 0), 라이선스 검사 패키지 수 227 그대로 |

증빙 스크린샷(`packages/ui/test-results/screenshots/gallery-<theme>-<width>.png`, 1440×900 세 테마 + 390×844 Instrument 2장, `deviceScaleFactor: 2`)은 커밋하지 않는다 — CI 아티팩트로 남는다.

## 편차 (Design 확인 요청)

1. **글자색 견본 배경**: GALLERY §3.1은 글자 토큰을 `bg.canvas`·`bg.surface` 위에 보이라고 했지만, `text.on-action`·`text.disabled`는 그 배경에서 axe 대비 위반이 난다(원래 짝이 아님). `text.on-action`은 `action.primary` 위에, `text.disabled`는 비활성 Button 안에 보였다(WCAG 1.4.3은 비활성 컴포넌트를 예외로 둔다). 나머지는 스펙대로.
2. **reduced-motion의 Dialog**: 스펙은 "opacity만" 허용이지만 §6 기준(`getAnimations()` = 0)과 맞추려고 전환 없이 즉시 표시.
3. **리터럴 회피**: Checkbox 체크 표시는 회전 대신 `✓` 글리프, Select 꺾쇠는 `▾` 글리프, 갤러리 좌우 여백은 breakpoint 미디어 쿼리(변수 불가) 대신 `clamp(margin-compact, 4vw, margin-expanded)`.
4. **§5 상호작용 캡처**: hover·active·focus-visible을 컴포넌트별 이미지로 남기지 않고, focus-visible은 계산된 스타일로 검증, 열림·제출 중·키보드는 동작으로 검증했다(PO의 "상호작용 캡처 축소" 결정에 맞춤). Quest 390 스크린샷은 스펙상 선택이라 생략.
5. 범위 밖: Quest rarity·combobox(Known gaps Tick 표시), Tabs·Panel·Toast.

## 기타

- `@dokyeong/ui`의 `typecheck`·`test`는 먼저 `design-tokens` 빌드를 실행한다(`dist/tokens.ts`가 생성물이라 CI `ts` job에서 typecheck가 빌드보다 먼저 돈다).
- 갤러리 빌드는 Pretendard를 `apps/web/src/fonts/pretendard`에서 상대 경로로 가져온다(같은 파일 재사용, 저장소 내부).
- CI 시간: 로컬 기준 갤러리 빌드 약 3초 + e2e 약 25초(Playwright 브라우저는 `e2e:web`이 이미 설치) → `e2e:web` +1분 미만 예상(확인 필요).

## Owner 조치

- 없음.
