# Components — v1.1.1 스펙

> 결론: 공통 13종 + Quest 전용 2종 = **15종**. 모두 의미 토큰만 쓰므로 한 구현이 세 테마(instrument.light/dark, quest.dark)를 지원한다. 네이티브 HTML 요소가 있으면 그것을 먼저 쓴다(`<button>`, `<a>`, `<select>`, `<dialog>`, `<table>`) — ARIA는 네이티브로 안 될 때만.
> 범위: 스펙(Design). 구현은 dev(`packages/ui/`, HP-103 이후). 브리프 RUN-03 B4의 요청 목록(Tabs·Toast·Badge·Card/Panel·QuickViewToggle·QuestHUD)과 Orchestrator 목록(Select·Checkbox/Switch·Provenance Tick·Access Receipt·Data table)의 합집합이다. Badge = §6 Tag/Status chip, Card/Panel = §8 Panel.

## 공통 규칙

| 항목 | 규칙 |
|---|---|
| 토큰 표기 | 이 문서의 토큰 행은 의미 색 토큰을 `color.` 없이 줄여 적는다: `text.primary` = `color.text.primary` = CSS `--dk-color-text-primary`. 그 외(`space.*`, `radius.*`, `control.*`, `duration.*`, `focus.width` 등)는 `primitive.`를 뺀 경로 그대로다. 코드에서는 `@dokyeong/design-tokens`의 `TokenName` 타입(전체 경로)을 쓴다. 공통 컴포넌트는 두 테마 공통 이름만 쓰고, `color.quest.*`는 Quest 전용 컴포넌트에서만 쓴다(REVIEW-HP-014) |
| 포커스 | `:focus-visible` → `focus.width` 2px `focus.ring` 외곽선, `focus.offset` 2px. 애니메이션 없음 |
| 비활성 | 가능하면 숨기지 말고 비활성 + 이유 안내(`text.tertiary`). 비활성 요소에도 이유를 읽을 수 있게 `aria-describedby` |
| 로딩 | 레이블 유지 + `aria-busy="true"`, 폭 고정(레이아웃 흔들림 금지) |
| 타깃 | 최소 높이 `control.height-sm` 32px(WCAG 2.5.8 ≥ 24px). **터치(`@media (pointer: coarse)`)에서는 단독 링크·버튼(로고, 헤더 nav, 푸터 링크, 빠른 보기, 로그인, 모션 토글, 더 보기, `summary`)을 `control.height-lg` 48px 이상**으로 한다(WCAG 2.5.5 AAA 권고 44px 충족). 문장 안 인라인 링크는 예외. 헤더가 두 줄이 되는 좁은 폭은 헤더 높이 변수와 `scroll-padding-top`을 함께 늘린다(v1.1.0, REVIEW-HP-103a F-09) |
| 전환 | 색 변화 `duration.fast` + `easing.standard`. reduced-motion이면 0ms |
| 텍스트 | 동사로 시작하는 짧은 한국어 레이블("연결하기", "저장"). 영문 라벨은 Quest 메뉴만(`lang="en"`) |

---

## 1. Button

| 항목 | 스펙 |
|---|---|
| 해부 | 컨테이너(`radius.sm`, `borderWidth.hairline`) · 레이블(`typography.ui`, 600) · 선택 아이콘(`control.icon-md`, 레이블 앞, 간격 `space.8`) |
| 변형 | **primary**: 면 `action.primary`, 글자 `text.on-action` · **secondary**: 투명, 테두리 `line.control`, 글자 `text.primary` · **quiet**: 테두리 없음, 글자 `text.primary`, 호버 시 `bg.hover` · **danger**: 투명, 테두리·글자 `status.danger` |
| 크기 | sm 32 / md 40(기본) / lg 48(Quest 메뉴·주 CTA). 좌우 여백 `space.12` / `space.16` / `space.24` |
| 상태 | default · hover(primary → `action.primary-hover`, 나머지 → `bg.hover`) · active(hover와 동일 색, 이동·축소 없음) · focus-visible · disabled(`text.disabled`, 테두리 `line.hairline`) · loading(레이블 유지 + 끝에 Tick 3점 `···`, `aria-busy`) |
| 토큰 | `action.primary(-hover)`, `text.on-action`, `text.primary`, `line.control`, `bg.hover`, `status.danger`, `text.disabled`, `focus.ring`, `radius.sm`, `control.height-*`, `duration.fast` |
| 키보드 | Tab 포커스, Enter·Space 실행 |
| ARIA | 네이티브 `<button type>`. 아이콘만 있는 버튼은 `aria-label` 필수. 토글이면 `aria-pressed` |
| reduced-motion | 색 전환 0ms |
| Do | 화면당 primary 1개. 파괴적 행동(연결 해제·삭제)은 danger + 확인 Dialog |
| Don't | 알약형(`radius.circle`) 버튼, 그림자 버튼, 링크 이동에 `<button>` 사용, primary 여러 개 나란히 |

## 2. Link

| 항목 | 스펙 |
|---|---|
| 해부 | 텍스트(`link.default`) · 본문 안에서는 밑줄 1px(offset 3px) · 외부 링크는 끝에 ↗ 아이콘 + 스크린리더용 "(외부 사이트)" |
| 변형 | **inline**(본문 속, 밑줄 항상) · **standalone**(내비게이션·목록, 밑줄은 호버 시) · **tick**(`typography.tick`, Provenance·연표 라벨) |
| 상태 | default · hover(`link.hover`, 밑줄) · focus-visible · visited(색 변화 없음 — 정보 화면 일관성) · current(`aria-current="page"`, `text.primary` + `borderWidth.selected` 밑줄) |
| 토큰 | `link.default`, `link.hover`, `text.primary`, `focus.ring`, `typography.ui/body/tick` |
| 키보드 | Tab, Enter |
| ARIA | 네이티브 `<a href>`. 새 창 열기는 기본 금지, 꼭 필요하면 레이블에 "(새 창)" |
| reduced-motion | 해당 없음 |
| Do | 목적이 드러나는 레이블("사례 3 원문 보기") |
| Don't | "여기", "더보기" 단독, 색만으로 본문 링크 구분, 버튼처럼 꾸민 링크(이동이면 Link, 실행이면 Button) |

## 3. TextField

| 항목 | 스펙 |
|---|---|
| 해부 | 레이블(위, 항상 보임, `typography.ui` 600) · 필수 표시("(필수)" 텍스트) · 입력 상자(`bg.surface`, `line.control`, `radius.sm`, 높이 md 40) · 도움말(`typography.caption`, `text.tertiary`) · 오류 메시지(아이콘 + `status.danger` 텍스트 + 해결 방법) |
| 변형 | text · email · password(보기 토글 버튼 포함) · search · textarea(min-height, 자동 늘림) · readonly(테두리 `line.hairline`, 배경 `bg.subtle`) |
| 상태 | default · hover(테두리 `text.tertiary`) · focus-visible(포커스 링) · filled · invalid(테두리 `status.danger` 2px + 메시지) · disabled · readonly |
| 토큰 | `bg.surface`, `bg.subtle`, `line.control`, `line.hairline`, `text.primary/secondary/tertiary`, `status.danger`, `focus.ring`, `radius.sm`, `space.8`(레이블-입력), `space.4`(입력-도움말) |
| 키보드 | Tab, 일반 텍스트 편집. 비밀번호 보기 토글은 별도 Tab 정지점 |
| ARIA | `<label for>`, 도움말·오류를 `aria-describedby`로 연결, 오류 시 `aria-invalid="true"`. 제출 실패 시 첫 오류 필드로 포커스 + 상단 오류 요약(링크 목록) |
| 검증 시점 | blur 또는 제출 시. 타이핑 중 오류 표시 금지 |
| reduced-motion | 해당 없음 |
| Do | `autocomplete` 속성 지정, 비밀번호 붙여넣기 허용(3.3.8) |
| Don't | placeholder를 레이블 대용, 빨간 테두리만으로 오류 표시 |

## 4. Select

| 항목 | 스펙 |
|---|---|
| 해부 | 레이블 · 네이티브 `<select>`(TextField와 같은 상자) · 오른쪽 chevron(`control.icon-sm`, `text.secondary`) |
| 변형 | **native**(기본, 항목 ≤ 15개) · **combobox**(검색 필요 시: APG Combobox 패턴, 목록 = Elevation 1) |
| 상태 | TextField와 동일 + combobox 열림(목록 `bg.surface`, `shadow.overlay`, 선택 항목 `bg.selected`, 활성 항목 `bg.hover`) |
| 토큰 | TextField 토큰 + `bg.selected`, `bg.hover`, `shadow.overlay`, `layer.overlay` |
| 키보드 | native: 브라우저 기본. combobox: ↓/↑ 이동, Enter 선택, Esc 닫기(값 유지), Home/End, 타이핑 필터 |
| ARIA | combobox: `role="combobox"` + `aria-expanded` + `aria-controls` + `aria-activedescendant`, 목록 `role="listbox"`, 항목 `role="option"` + `aria-selected` |
| reduced-motion | 목록 등장 0ms(기본은 opacity `duration.fast`) |
| Do | 선택지가 2–4개면 라디오 버튼 목록 고려(Subtraction) |
| Don't | 네이티브로 충분한데 커스텀 드롭다운 제작 |

## 5. Checkbox · Switch

| 항목 | Checkbox | Switch |
|---|---|---|
| 용도 | 제출 전 선택(폼, 표 행 선택, 동의) | 즉시 적용되는 설정(브리핑 알림 켜기) |
| 해부 | 16px 상자(`line.control`, `radius.xs`) + 레이블(클릭 영역 포함, 행 높이 ≥ 32) | 트랙 32×16(`radius.xs`, `line.control`) + 사각 노브 12px + 레이블 + 상태 텍스트("켜짐/꺼짐") |
| 상태 | unchecked · checked(면 `action.primary`, 체크 `text.on-action`) · indeterminate(가로선) · hover(`bg.hover` 배경 원) · focus-visible · disabled · invalid(동의 필수 미체크 시 메시지) | off(노브 `text.tertiary`) · on(트랙 `action.primary`, 노브 `text.on-action`) · focus-visible · disabled · pending(서버 반영 중: `aria-busy`, 실패 시 원위치 + Toast) |
| 토큰 | `line.control`, `action.primary`, `text.on-action`, `bg.hover`, `text.disabled`, `focus.ring`, `radius.xs`, `duration.fast` | 동일 + `text.tertiary` |
| 키보드 | Space 토글 | Space(·Enter) 토글 |
| ARIA | 네이티브 `<input type="checkbox">`, indeterminate는 JS 속성 | `<button role="switch" aria-checked>` + 보이는 레이블 연결 |
| reduced-motion | 체크 표시 즉시 | 노브 이동 0ms |
| Do | 그룹은 `<fieldset>` + `<legend>` | 상태 텍스트를 함께 보여 색 의존 제거 |
| Don't | 즉시 적용 설정에 Checkbox | 저장 버튼이 필요한 폼 안에 Switch |

## 6. Tag · Status chip (Badge)

| 항목 | 스펙 |
|---|---|
| 해부 | Node 점 6px(`radius.circle`, 상태색) · 레이블(`typography.caption`, `text.secondary`) · 선택 테두리(`line.hairline`, `radius.xs`) · 높이 24, 좌우 `space.8` |
| 변형 | **status**: success / warning / danger / neutral(`text.tertiary` 점) · **tag**: 점 없음, 분류 라벨 · **location**: 데이터 위치 "로컬" / "클라우드"(Tick 아이콘) · **count**: 숫자(`typography.data`) · Quest **rarity**: 점 대신 ◆, `quest.rarity` 글자, `typography.quest-label` |
| 상태 | 비대화형(정적). 제거 가능 태그는 Button(quiet, sm) + "태그 제거: {이름}" 레이블을 안에 둔다 |
| 토큰 | `status.*`, `text.secondary`, `text.tertiary`, `line.hairline`, `quest.rarity`, `radius.xs`, `radius.circle`, `space.8` |
| 키보드 | 없음(정적). 제거 버튼만 Tab |
| ARIA | 정적 텍스트. 상태가 실시간으로 바뀌면 상위 영역에 `aria-live="polite"` |
| reduced-motion | 해당 없음 |
| Do | 레이블은 상태 그 자체("동기화됨", "만료 7일 전") |
| Don't | 채운 색 배경 칩, 점만 있고 텍스트 없는 상태, 칩을 버튼처럼 클릭 가능하게 |

## 7. Tabs

| 항목 | 스펙 |
|---|---|
| 해부 | 탭 목록(아래 `line.hairline`) · 탭(`typography.ui`, 높이 40) · 선택 표시(`borderWidth.selected` 밑줄, `action.primary`) · 패널 |
| 변형 | **instrument**(기본) · **quest**(`typography.quest-menu`, 선택 표시 `quest.rarity`) |
| 상태 | default(`text.secondary`) · hover(`text.primary`) · selected(`text.primary` + 밑줄) · focus-visible · disabled |
| 토큰 | `line.hairline`, `text.primary/secondary`, `action.primary`, `quest.rarity`, `borderWidth.selected`, `focus.ring`, `duration.fast` |
| 키보드 | Tab = 목록 진입(선택 탭) → 다시 Tab = 패널. ←/→ 이동(순환), Home/End. 패널이 가벼우면 자동 활성화, 무거우면 Enter·Space 수동 활성화 |
| ARIA | `role="tablist"` / `tab`(`aria-selected`, `aria-controls`, roving `tabindex`) / `tabpanel`(`aria-labelledby`, `tabindex="0"`) |
| reduced-motion | 밑줄 이동 0ms(기본 `duration.fast` transform) |
| Do | 탭 ≤ 6개, 동등한 수준의 보기 전환에만 |
| Don't | 페이지 내비게이션을 Tabs로(→ Link + `aria-current`), 탭 안의 탭 |

## 8. Panel (Card/Panel)

| 항목 | 스펙 |
|---|---|
| 해부 | 헤더(Tick 라벨 `│ 01` + 제목 `typography.h4`) · 본문 · 선택 푸터(행동). 구획은 상단 `line.hairline`(instrument) 또는 전체 `line.hairline` 테두리 + `bg.surface`(quest) |
| 변형 | **section**(instrument 기본: 상단 선만, 배경 없음) · **framed**(입력 묶음·설정: 테두리 + `bg.surface`) · **quest-sheet**(캐릭터 시트·퀘스트 저널: `bg.subtle`, `radius.none`, 제목 `typography.quest-heading`) |
| 상태 | 정적. 전체가 링크인 카드는 제목 링크 1개 + 가상 요소로 클릭 영역 확장, 호버 시 `bg.hover` |
| 토큰 | `line.hairline`, `bg.surface`, `bg.subtle`, `bg.hover`, `text.*`, `typography.tick/h4/quest-heading`, `space.24`(내부), `radius.none` |
| 키보드 | 패널 자체는 포커스 없음. 내부 요소 순서대로 |
| ARIA | `<section aria-labelledby="제목 id">`. 카드 목록은 `<ul>` |
| reduced-motion | 해당 없음 |
| Do | 위계는 제목 크기와 여백으로 |
| Don't | 그림자 카드, 카드 안에 카드, 카드 전체 링크 안에 다른 버튼(중첩 대화형 요소) |

## 9. Data table

| 항목 | 스펙 |
|---|---|
| 해부 | `<caption>`(제목 + 건수 Tick) · 헤더 행(`bg.subtle`, `typography.caption` 600, sticky) · 행(`line.hairline` 하단 선) · 숫자 열 오른쪽 정렬 `typography.data` · 선택 열(Checkbox) · 행 동작 열(quiet Button sm) |
| 변형 | 밀도 **comfortable**(행 48) / **compact**(행 40, 기본) · 선택 가능 · 정렬 가능 · 확장 행(상세 펼침) |
| 상태 | 행 hover(`bg.hover`) · selected(`bg.selected`) · loading(행 자리 Tick 3점 + `aria-busy` on `<table>`) · empty("연결된 소스가 없습니다" + 다음 행동 버튼) · error(`status.danger` 아이콘 + 메시지 + 재시도) |
| 토큰 | `bg.subtle`, `bg.hover`, `bg.selected`, `line.hairline`, `line.control`, `text.primary/secondary/tertiary`, `typography.ui/data/caption`, `control.height-md/lg`, `layer.sticky` |
| 키보드 | Tab은 표 안의 대화형 요소(정렬 버튼·체크박스·행 동작)만 순서대로. 넓은 표는 스크롤 영역(`tabindex="0"`)에서 ←/→ 스크롤 |
| ARIA | 네이티브 `<table>`, `<th scope="col/row">`, 정렬 헤더 안에 `<button>` + `aria-sort`(현재 정렬 열에만), 스크롤 컨테이너 `role="region"` + `aria-label` |
| reduced-motion | 확장 행 펼침 0ms(기본 `duration.base` opacity) |
| Do | 시간·출처 열은 Tick 형식(`│ 12-12 09:12`), 날짜 형식 통일(ISO 기반) |
| Don't | 레이아웃용 표, 줄무늬 배경(선으로 충분), 행 전체 클릭만으로 이동(키보드 경로 없음) |

## 10. Dialog · Sheet

| 항목 | Dialog | Sheet |
|---|---|---|
| 용도 | 확인·짧은 입력(연결 해제 확인, 이름 변경) | 맥락 유지하며 상세 보기(Provenance 상세, 소스 설정) |
| 해부 | 뒤 배경 `bg.backdrop` · 상자(`bg.surface`, `line.hairline`, `shadow.overlay`, `radius.sm`, 폭 `layout.dialog-sm/md`) · 제목 `typography.h4` · 본문 · 행동(오른쪽 정렬: 보조 → 주) · 닫기(quiet 아이콘 버튼 "닫기") | 오른쪽(expanded·medium, 폭 `layout.sheet`) 또는 아래(compact, 최대 높이 90vh), 나머지 동일 |
| 변형 | default · **alert**(파괴적 확인: 주 버튼 danger, 대상 이름을 본문에 명시) | modal(기본) · non-modal(Provenance 보조 패널: 뒤 배경 없음, 포커스 트랩 없음) |
| 상태 | 열림·닫힘·제출 중(주 버튼 loading, 닫기 유지) | 동일 |
| 토큰 | `bg.backdrop`, `bg.surface`, `line.hairline`, `shadow.overlay`, `radius.sm`, `layout.dialog-*`, `layout.sheet`, `layer.overlay`, `duration.base`(진입), `duration.fast`(퇴장), `easing.standard/exit` |
| 키보드 | 열림 시 포커스 → 첫 입력 또는 제목(`tabindex="-1"`); 파괴적 alert는 **취소** 버튼. Tab 순환(트랩), Esc 닫기, 닫히면 연 요소로 포커스 복귀 | modal: Dialog와 동일. non-modal: F6 또는 링크로 왕복, Esc 닫기 |
| ARIA | 네이티브 `<dialog>` + `showModal()`, `aria-labelledby`, `aria-describedby`. alert는 `role="alertdialog"` | modal: 동일. non-modal: `<aside aria-label>` |
| reduced-motion | 진입 = opacity만 `duration.fast`(기본은 opacity + 8px 위로 이동) | 슬라이드 제거, opacity만 |
| Do | 제목은 질문 또는 행동("Google Calendar 연결을 해제할까요?") | 원래 화면의 선택 상태 유지 |
| Don't | 다이얼로그 위 다이얼로그, 바깥 클릭만으로 닫히는 입력 다이얼로그(작성 내용 유실) | 중요한 확인을 Sheet로 |

## 11. Toast

| 항목 | 스펙 |
|---|---|
| 해부 | 상태 아이콘 + 메시지(`typography.ui`) + 선택 행동 1개(quiet Button sm) + 닫기. 상자 `bg.surface`, `line.hairline`, `shadow.overlay`, 폭 최대 `layout.dialog-sm`, 위치: 오른쪽 아래(expanded) / 아래 가운데(compact), 여백 `space.24` |
| 변형 | info(아이콘 `text.secondary`) · success · warning · danger(아이콘만 상태색, 글자는 언제나 `text.primary`) |
| 수명 | 정보성: `duration.toast` 6000ms 후 자동 닫힘, 호버·포커스 중 정지. **행동 포함 또는 danger: 자동 닫힘 없음**(2.2.1). 동시 최대 3개, 오래된 것부터 닫힘 |
| 토큰 | `bg.surface`, `line.hairline`, `shadow.overlay`, `status.*`, `text.primary`, `layer.toast`, `duration.base/fast/toast`, `space.24` |
| 키보드 | 포커스를 빼앗지 않는다. 행동이 있으면 F6(랜드마크 순환) 또는 단축키 안내로 접근. Esc = 포커스가 Toast에 있을 때 닫기 |
| ARIA | 컨테이너는 페이지 로드 시부터 존재: info·success `role="status"`(polite), danger `role="alert"`. 컨테이너 `aria-label="알림"` |
| reduced-motion | 슬라이드 제거, opacity `duration.fast`만 |
| Do | 결과를 구체적으로("Notion 동기화 완료 · 128건") |
| Don't | 오류의 유일한 전달 수단으로 Toast(폼 오류는 필드 옆에), 되돌릴 수 없는 행동의 확인을 Toast로 |

## 12. Provenance Tick (출처 눈금)

비서 답변의 모든 사실 옆에 출처를 표시하는 시그니처 장치(CONCEPT §4, 원칙 6).

| 항목 | 스펙 |
|---|---|
| 해부 | **마커**: 문장 끝 `[1]`(`typography.tick`, `link.default`, 위첨자 아님 — 기준선 유지) · **항목**(Provenance 패널): 1px 세로 눈금 `│` + `SRC · {소스} · {시각}`(`typography.tick`, `text.tertiary`) + 원문 발췌(`typography.ui`, `text.secondary`, 최대 3줄) + "원문 열기"(Link standalone, 외부) |
| 변형 | **verified**(출처 있음, 기본) · **stale**(동기화 이후 원문 변경 가능: Status chip warning "원문 변경 가능 · {시각}") · **unverified**(출처 없음: 마커 대신 Status chip neutral "미확인", 문장 `text.secondary`) · **quest-unlock**(Quest 스킬 트리: 마커 = 해금 근거 퀘스트 링크, 근거 없으면 `quest.locked` + "잠김") |
| 상태 | default · hover(마커 `link.hover`, 대응 항목 `bg.hover`) · focus-visible · active(선택된 출처: 항목 `bg.selected`, 왼쪽 눈금 `borderWidth.selected` `action.primary`) |
| 토큰 | `typography.tick/ui`, `link.default/hover`, `text.secondary/tertiary`, `bg.hover`, `bg.selected`, `action.primary`, `status.warning`, `quest.locked`, `borderWidth.selected` |
| 키보드 | Tab으로 마커 → Enter: 대응 항목으로 포커스 이동(패널이 닫혀 있으면 Sheet로 열림) → 항목의 "답변으로 돌아가기"(Enter) 또는 Esc로 마커 복귀 |
| ARIA | 마커 = `<a href="#src-1" aria-label="출처 1: Google Calendar, 12월 12일 09:12">[1]</a>`, 항목 = `<li id="src-1" tabindex="-1">`, 패널 = `<aside aria-label="근거">` + `<ol>` |
| 데이터 규칙 | 표시 값은 Ontology provenance(`source`, `source_id`, `fetched_at`)에서만 생성. 시각은 사용자 시간대, `YYYY-MM-DD HH:mm` |
| reduced-motion | 항목 강조 깜박임 없음(기본도 깜박임 없음 — 배경색만 전환 `duration.fast`) |
| Do | 문장마다 독립 마커, 같은 출처는 같은 번호 재사용 |
| Don't | 출처 없는 문장을 verified처럼 표시, 마커를 아이콘만으로 표시, 툴팁에만 출처 노출 |

## 13. Access Receipt (접근 영수증)

3rd-party 연결 전·후에 **요청 권한·저장 데이터·보관·암호화·해제 방법**을 한 장에 보여준다(보안 UX 필수, CONCEPT §6B).

| 항목 | 스펙 |
|---|---|
| 해부 | 헤더: 소스 이름(`typography.h4`) + 상태 chip + 데이터 위치 chip · 본문 `<dl>` 행(라벨 `text.tertiary` `typography.caption` / 값 `text.primary` `typography.ui`, 기술 값은 `typography.data`), 행 사이 `line.hairline` 실선 · 푸터: 행동 |
| 필수 행(순서 고정) | ① 요청 권한 — 쉬운 말 + 원문 scope(`calendar.readonly` 등, mono) ② 접근 방식 — "읽기 전용" / "쓰기 포함(확인 후에만)" ③ 저장하는 데이터 ④ 저장하지 않는 데이터 ⑤ 보관 기간 ⑥ 암호화 — 저장 시·전송 시 ⑦ 데이터 위치 — 로컬/클라우드 ⑧ 해제 방법 + 해제 시 삭제 범위·소요 시간 ⑨ (연결 후) 마지막 동기화 Tick |
| 변형 | **request**(연결 전, OAuth 이동 **전에** 표시: 주 버튼 "권한 확인 후 연결", 보조 "취소") · **connected**(연결 상태: 동기화 Tick, danger 버튼 "연결 해제") · **scope-change**(권한 추가 요청: 추가된 행에 tag "추가", 제거된 행에 "제거") |
| 상태 | default · loading(행 값 자리 Tick 3점) · error(값을 불러오지 못하면 **연결 버튼 비활성** + 이유 — 모르는 권한으로 연결 금지) |
| 토큰 | `bg.surface`, `line.hairline`, `text.primary/tertiary`, `typography.h4/ui/caption/data`, `status.*`, `action.primary`, `status.danger`, `space.12`(행 내부), `space.24`(구역) |
| 키보드 | 순서대로 Tab: (링크) → 주 버튼 → 보조. 연결 해제 → alert Dialog(대상 소스·삭제 범위 재명시, 초기 포커스 "취소") |
| ARIA | `<section aria-labelledby>` + `<dl>`(`<dt>`/`<dd>`), scope 원문은 `<code>`. 상태 chip 변경은 `aria-live="polite"` |
| 데이터 규칙 | 행 값은 연결 설정의 실제 scope 목록·보관 정책에서 생성한다(수기 문구 금지 — 실제 권한과 표시가 어긋날 수 없게). 문구 사전은 PM 승인 |
| reduced-motion | 해당 없음(모션 없음) |
| Do | 영수증을 인쇄·복사 가능한 텍스트로 |
| Don't | 권한 설명을 접힌 영역에 숨김, 3rd-party 로고를 주 행동처럼 강조, "모든 권한 허용" 같은 묶음 동의 |

---

## 14. QuickViewToggle — "빠른 보기 · 게임 없이" (Quest 전용)

CONCEPT §10.3 PM 조건 충족: **상단 고정 · 한 번의 클릭 · 콘텐츠 동일**.

| 항목 | 스펙 |
|---|---|
| 해부 | Quest 상단 바(sticky, `layer.sticky`) 오른쪽 영역의 Link: 레이블 "빠른 보기 · 게임 없이"(`typography.ui` 600, `text.primary`), 테두리 `line.control`, 높이 `control.height-md`. 짝: Instrument 쪽 "게임 화면으로"(Link standalone) |
| 위치 규칙 | 모든 공개 페이지·모든 브레이크포인트에서 **스크롤 없이 보이는 상단 고정**. 햄버거 메뉴 안에 숨기지 않는다. 포커스 순서: "본문 바로가기" → 로고 다음, **Tab 3회 이내**(SPEC-001 AC-002). 시각 순서 = DOM 순서를 유지한다(REVIEW-HP-103a F-08) |
| 동작 | **한 번의 활성화**로 같은 페이지의 Instrument 표현으로 이동(같은 콘텐츠·같은 섹션 앵커 유지). URL이 달라 공유 가능(경로 설계는 architect/dev). 선택은 로컬에 저장되어 다음 방문도 빠른 보기로 시작. 쿠키·추적 없이 로컬 저장소만 |
| 콘텐츠 동일 | 두 표현은 같은 원문에서 렌더(THEMES §5). 빠른 보기에서 빠지는 것은 연출(이미지 장식·모션·게임 용어)뿐 — 역할·연락·사례·근거 텍스트는 1:1 |
| 변형 | quest(Quest 상단 바) · instrument(빠른 보기 화면의 역방향 링크) |
| 상태 | default · hover(`bg.hover`) · focus-visible(`focus.ring` 골드) · current(빠른 보기 화면에서는 역방향 링크만 표시) |
| 토큰 | `text.primary`, `line.control`, `bg.hover`, `focus.ring`, `control.height-md`, `layer.sticky`, `duration.slow` |
| 키보드 | Tab, Enter |
| ARIA | **Link**(`<a href>`) — 보기 상태가 아닌 문서 이동이므로 토글 버튼이 아님. 접근 가능한 이름 = 보이는 레이블 |
| reduced-motion | 전환 연출 없음(기본도 Quest 루프 정지 후 즉시 이동, 최대 `duration.slow` 페이드) |
| Do | 채용 담당자가 첫 화면 3초 안에 찾을 수 있는 대비·위치 |
| Don't | 아이콘만, 작은 회색 텍스트, 하단 배치, 모달로 "정말 게임 없이 보시겠어요?" 확인 |

## 15. QuestHUD (Quest 전용)

첫 화면 하단 고정 바. 역할·연락은 **HTML 텍스트**로 노출(이미지·캔버스 안 텍스트 금지) — CONCEPT §10.3 PM 조건.

| 항목 | 스펙 |
|---|---|
| 해부 | 좌: 이름 + 역할 텍스트("Dokyeong · Product Strategist · Dental AI Software", `typography.ui`, `text.primary`) · 중: 메인 퀘스트 진행 막대(라벨 `typography.quest-label` + 값 `typography.data` "3 / 7" + 막대: 트랙 `line.hairline`, 채움 `quest.rarity`, 높이 4, Tick 눈금) · 우: 연락 Link(이메일 텍스트 그대로 보이게) + **모션 끄기/켜기** 버튼(quiet, sm) |
| 데이터 규칙 | 진행 값은 실제 로드맵 데이터(ROADMAP·BACKLOG 완료 항목)에서만 — 가짜 수치 금지. 연락처는 Owner 승인 값 |
| 변형 | expanded(1행) · compact(2행: 이름·역할 / 진행·연락·모션; 높이 증가분만큼 `scroll-padding-bottom`) |
| 상태 | 정적 + 모션 버튼 pressed/unpressed · 진행 막대 최초 채움 연출(1회) |
| 토큰 | `bg.surface`(불투명 — 이미지 위라도 대비 확보), `line.hairline`(상단 선), `text.primary/secondary`, `quest.rarity`, `link.default`, `typography.ui/data/quest-label`, `duration.quest-fill`, `easing.standard`, `layer.sticky` |
| 키보드 | Tab: 연락 Link → 모션 버튼. 진행 막대는 포커스 없음(읽기 전용) |
| ARIA | `<footer>`(또는 `role="contentinfo"`가 이미 있으면 `<aside aria-label="플레이어 정보">`), 진행 = `role="progressbar"` + `aria-valuemin/max/now` + `aria-valuetext="메인 퀘스트 7단계 중 3단계: Portfolio MVP"`, 모션 버튼 = `aria-pressed` + 레이블 "배경 모션 끄기" |
| 모션 | 진행 막대 채움 `duration.quest-fill` 1200ms 1회. 모션 버튼은 페이지의 모든 루프(QUEST.md §6)를 정지·재개하고 선택을 로컬 저장(WCAG 2.2.2) |
| reduced-motion | 막대는 최종 값으로 즉시, 모션 버튼 초기 상태 = 꺼짐(pressed) |
| Do | HUD만 읽어도 "누구·무엇·연락"이 완결 |
| Don't | 레벨·HP 같은 가짜 능력치, HUD가 본문 포커스 요소를 가림(2.4.11), 반투명 배경으로 대비 저하 |
