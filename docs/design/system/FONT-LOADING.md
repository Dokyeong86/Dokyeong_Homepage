# 첫 화면 폰트 로딩 — 결정 (HP-035 P1)

> 소유: Design agent · 날짜: 2026-12-14 · 근거: `docs/design/reviews/PERF-HP-108-2026-12-14.md`(폰트 15개 384.9 KB가 LCP 병목) · 적용: 디자인 시스템 v1.3.0
> 결론: 첫 화면 폰트는 **4개 파일, 합계 약 107 KB**(예산 ≤ 150 KB·≤ 6개)로 한다. 서체·굵기 체계는 바꾸지 않는다(토큰 변경 0). 대신 **파일을 사이트에서 실제 쓰는 글자로 줄인다.** Pretendard는 한글 동적 서브셋 11개를 "사이트 글리프 서브셋" 1개로 바꾸고 굵기 축을 400–700으로 자른다. 라틴 서체 3종은 기본 라틴(ASCII)과 사이트 문장부호로 줄인다.

## 1. 현재 사용 실태 (preview 빌드 `/`, 2026-12-14 측정)

| 서체 · 계산된 굵기 | 첫 화면(390·1440)에서 쓰는 곳 | 현재 파일 |
|---|---|---|
| Pretendard Variable 400·600 | 본문·메타·preview 띠·한글 라벨 | 동적 서브셋 **11개**(20.6–37.3 KB, 약 280 KB). 페이지 전체에 한글이 199자 있고, 그 글자가 흩어진 서브셋을 전부 내려받는다 |
| Barlow Condensed 700 | 타이틀 "Dokyeong" | latin-700 21.9 KB |
| Barlow Condensed 600 | "Chapter 01", 메뉴 라벨 | latin-600 21.8 KB |
| Barlow Condensed 400(계산값) | 헤더 nav "Character·Party·Quests", "Press Enter" | 400 파일이 없어 600 파일로 렌더됨 → dev 확인 항목 F-3 |
| JetBrains Mono Variable 400 | HUD "Phase 0 / 5 · Foundation"(1440에서 첫 화면, 390에서는 아래) | latin-wght 39.5 KB |

정적 export라 사이트 전체 HTML의 글자가 빌드 때 확정된다. 측정 시점에 18개 HTML 전체의 한글은 295자, 그 밖의 글자는 84자였다.

## 2. 결정: 첫 화면 폰트 목록 (4개)

| # | 파일(제안 이름) | 원본 | 줄이는 방법 | 시험 크기* | preload | `font-display` |
|---|---|---|---|---|---|---|
| F1 | `dk-sans-site.woff2` | Pretendard Variable 1.3.9 전체 | 사이트 HTML 전체의 글자 + 기본 라틴·문장부호. 굵기 축 400–700(토큰 regular·medium·semibold·bold). OpenType 기능은 `kern, liga, calt, ccmp, locl, mark, mkmk, tnum` | **53.4 KB** | 예 | `swap` + 메트릭 보정 대체 폰트(§3) |
| F2 | `dk-display-700.woff2` | Barlow Condensed latin-700 | 기본 라틴(U+0020–007E) + 사이트 문장부호 | **15.3 KB** | 예(타이틀) | `swap` |
| F3 | `dk-display-600.woff2` | Barlow Condensed latin-600 | 같음 | **15.1 KB** | 아니요 | `optional` |
| F4 | `dk-mono.woff2` | JetBrains Mono Variable latin | 기본 라틴 + 문장부호, 굵기 축 400–500(tick 500·data 400) | **23.1 KB** | 아니요 | `optional` |
| | **합계** | | | **106.9 KB / 4개** | 2개 | |

\* 시험 크기는 fonttools(pyftsubset, varLib.instancer)로 세션 임시 폴더에서 만든 값이다. 저장소에는 아무것도 추가하지 않았다. 실제 크기는 구현 도구와 옵션에 따라 달라질 수 있어 **구현 후 재측정**한다.

예산 여유는 약 43 KB다. 콘텐츠가 늘어 F1이 커지면 아래 §4의 상한으로 관리한다.

### 바꾸지 않는 것
- 서체 3종, 굵기 토큰 4단계, 타이포 스타일 14종은 그대로다. FOUNDATIONS·토큰 변경은 없다.
- Barlow 600·700 통합(파일 1개 절약)은 검토했지만 채택하지 않았다. 제목 위계(quest-title 700 / heading·menu·label 600)가 흐려지는 데 비해 절약이 15 KB뿐이다.

## 3. 대체 폰트와 레이아웃 이동

**서체별 처리 방식(ADR-0010 §3 개정 1의 "optional 또는 메트릭 보정" 지정):**

| 서체 | 방식 | 이유 |
|---|---|---|
| F1 Pretendard(본문·UI) | `swap` + **메트릭 보정 대체 폰트** + preload | 본문은 대체 폰트로라도 즉시 읽혀야 하고(`optional`이면 첫 방문 전체가 시스템 폰트로 남을 수 있음), 보정으로 CLS를 막는다 |
| F2 Barlow 700(장식, 타이틀) | `swap` + preload + **타이틀 컨테이너 높이 고정** | 타이틀은 브랜드 표현이라 `optional`로 빠지면 안 된다. preload로 일찍 도착하게 하고, 높이 고정으로 교체 시 이동을 막는다 |
| F3 Barlow 600(장식, 라벨·메뉴) | **`optional`** | 첫 방문에 늦으면 시스템 condensed/sans로 남아도 기능 손실이 없다. 교체로 인한 이동이 0이 된다. 두 번째 방문부터는 캐시로 표시된다 |
| F4 JetBrains Mono(Tick·HUD) | **`optional`** | 위와 같음. HUD 숫자는 `tabular-nums`라 대체 폰트에서도 폭이 고르다 |


- F1의 대체 폰트 스택은 `"DK Sans Site", "Pretendard Variable", <시스템 한글 산세리프>` 순서로 한다. 두 번째의 기존 동적 서브셋은 **사이트 서브셋에 없는 글자(향후 콘텐츠, 사용자 입력)만을 위한 안전망**이다.
- 메트릭 보정 `@font-face`(`size-adjust`, `ascent-override`, `descent-override`, `line-gap-override`)로 시스템 폰트를 Pretendard 메트릭에 맞춘 대체 패밀리를 정의한다. 목표는 폰트 교체 시 줄바꿈과 줄 높이가 바뀌지 않는 것이며, 수치는 dev가 측정해 정한다.
- 타이틀(F2)은 preload하고, 타이틀 컨테이너 높이가 대체 폰트에서도 같도록 한다(줄 수 고정).

## 4. 구현 수용 기준 (Design 검수 항목)

| # | 기준 | 확인 방법 |
|---|---|---|
| A1 | `/` 첫 방문에서 woff2 요청 **≤ 4개**, 합계 **≤ 150 KB** | e2e: 요청 로그 단언(390·1440) |
| A2 | 동적 서브셋(안전망)은 사이트 HTML 글자만 있는 페이지에서 **요청 0** | e2e: 위와 같음. 0이 아니면 폴백 순서나 unicode-range 설계를 다시 본다(브라우저별 폴백 로딩 동작은 **확인 필요**) |
| A3 | 사이트 HTML에 F1에 없는 글자가 생기면 빌드 실패 | 서브셋과 함께 글자 목록을 저장하고, 빌드 출력 텍스트와 대조하는 검사 |
| A4 | 모바일 CLS ≤ 0.1(production 빌드, preview 띠 제외) | `docs/design/system/tools/lcp/measure.cjs` |
| A5 | 글자 모양 회귀 없음: 한글 굵기 400·600·700, 라틴 제목, HUD 숫자 | Design이 전후 캡처를 비교(390·1440) |
| A6 | 서브셋 재생성은 단일 명령 + lockfile 고정 도구 | dev 선택. 새 의존성이면 PR에 사유·대안·유지보수 상태 기재(CLAUDE.md §4) |

## 5. 라이선스 (확인 필요)

- 세 서체 모두 OFL-1.1이다. OFL은 서브셋 같은 수정을 허용하지만, **Reserved Font Name이 있는 서체를 수정하면 그 이름을 쓸 수 없다.** Pretendard는 저장소 `apps/web/src/fonts/pretendard/LICENSE.txt` 2행에 "Reserved Font Name Pretendard"가 명시되어 있다.
- 그래서 서브셋 파일의 내부 이름(name 테이블)과 CSS 패밀리 이름을 **"DK Sans Site" 등 다른 이름**으로 바꾸는 것을 기본안으로 한다. 원 저작권 고지와 OFL 전문은 함께 배포한다.
- 웹 최적화용 서브셋에 이름 변경이 꼭 필요한지는 OFL FAQ와 원저작자 고지를 **확인 필요**로 둔다. 이름을 바꾸면 어느 해석에서도 안전하다.
- Barlow Condensed·JetBrains Mono의 Reserved Font Name 여부는 각 LICENSE 원문 머리말로 **확인 필요**. 확인 전에는 같은 방식(이름 변경)을 적용한다.

## 6. dev 확인 항목

| ID | 내용 |
|---|---|
| F-1 | 기존 `pretendardvariable-dynamic-subset.css`는 안전망으로 남기되, 첫 화면에서 요청되지 않게 한다(A2) |
| F-2 | `@fontsource` 패키지 CSS import는 서브셋 파일 `@font-face`로 대체한다. 패키지 자체를 지울지는 dev·Architect 판단 |
| F-3 | Barlow를 쓰는 요소 중 계산된 굵기가 400인 곳(헤더 nav 등)이 있다. 토큰(`quest-menu`·`quest-label` = 600)과 맞는지 확인한다. 의도한 400이면 Design에 알려 준다(400 파일은 추가하지 않는다) |
