# SPEC-001 수용 기준 체크리스트 (dev · design · QA)

> 원문: [`SPEC-001-public-home.md`](SPEC-001-public-home.md) (Draft v0.1, 2026-12-12). ID는 원문과 동일하며, 문장이 다르면 **원문이 우선**한다.
> 담당: D = dev, Ds = design, QA = 검수(PM + 자동 테스트), PM = PM 수동 검수. 검증: A = 자동 테스트(Playwright/단위/CI), M = 수동 확인(근거를 PR에 첨부).
> 검수 시 각 항목에 충족/미충족과 근거(테스트 출력·스크린샷·코드 위치)를 적는다. 보안 항목(AC-150~155) 미충족은 무조건 반려.

## 공통
- [ ] **AC-001** [D/A] 모든 공개 라우트 헤더에 빠른 보기 전환 링크, Quest→대응 Instrument 페이지 / Instrument→역방향 또는 `/cv` (§3.1 대응표)
- [ ] **AC-002** [D·Ds/A] 로드 후 Tab 3회 이내에 빠른 보기(게임 화면) 링크 도달
- [ ] **AC-003** [D·Ds/M] sticky 헤더가 스크롤 중 보이고 포커스 요소를 가리지 않음(WCAG 2.4.11)
- [ ] **AC-004** [D/A] JS 비활성에서도 이름·직함·소개·퀘스트 제목/요약·스킬·연락 경로가 초기 HTML에 존재
- [ ] **AC-005** [D/M] 영문 대문자 라벨은 CSS `text-transform`, 원문은 일반 대소문자

## 타이틀 화면 `/`
- [ ] **AC-010** [D·Ds/A] 1440×900·390×844 첫 뷰포트에 이름·직함·소속·한 줄 소개·연락 링크가 텍스트로 보임
- [ ] **AC-011** [D/A] 메뉴 = `nav[aria-label="메인 메뉴"] > ul > li > a`, `role="menu"` 미사용, 4항목 모두 실제 URL
- [ ] **AC-012** [D/A] 메뉴 내 ↑/↓ 이동·순환, Home/End, Tab 기본 유지, Enter로 열기, 메뉴 밖에서는 화살표 미가로채기
- [ ] **AC-013** [Ds/M] 포커스=호버 하이라이트 동일, 포커스 표시 대비 ≥ 3:1(계산 기록)
- [ ] **AC-014** [D/A] body 포커스 상태에서 Enter → 첫 메뉴 항목 포커스, 다른 요소 포커스 시 미개입, `pointer: coarse`에서 "Press Enter" 숨김
- [ ] **AC-015** [D/A] New Game·Continue → `/login`(준비 중), 산출물에 `<form>`·`<input>` 0건
- [ ] **AC-016** [D/A] JS 없이 메뉴 링크 동작

## HUD
- [ ] **AC-020** [D/A] 메인 퀘스트 진행 = `main-quest.yaml` 상태로 계산, 텍스트 제공, 퍼센트 없음, 막대 `aria-hidden`
- [ ] **AC-021** [D/A] LAST SAVE = 빌드 시각(KST, `<time>`), PARTY n = 에이전트 수 + 1, 수동 입력 없음
- [ ] **AC-022** [D/A] 키 아트 오마주 출처 표기가 HUD에 텍스트로 보이고 `/credits`로 연결

## 모션
- [ ] **AC-030** [D/A] `prefers-reduced-motion: reduce`에서 장식 모션 전부 정지, 최종 상태 표시
- [ ] **AC-031** [D·Ds/A] 5초 넘는 자동 반복 모션에 키보드 조작 가능한 일시정지 컨트롤(WCAG 2.2.2), 설정은 localStorage 1키, 커서 깜박임 5초 후 정지
- [ ] **AC-032** [Ds/M] 초당 3회 넘는 번쩍임 없음(WCAG 2.3.1)
- [ ] **AC-033** [D/M] 애니메이션은 `transform`·`opacity`만

## Character `/character`
- [ ] **AC-040** [D/A] 스킬 상태 = published 퀘스트 참조 ≥ 1이면 UNLOCKED(빌드 계산), 수동 상태 필드 없음
- [ ] **AC-041** [D/A] 미정의 스킬 ID 참조 시 빌드 실패 + 파일·필드·ID·유사 후보 메시지
- [ ] **AC-042** [D/A] draft 퀘스트 참조는 해금 계산 제외
- [ ] **AC-043** [D/A] UNLOCKED 노드에 "근거 n" 표기 + JS 없이 펼쳐지는 근거 퀘스트 링크 목록
- [ ] **AC-044** [D·Ds/A] LOCKED 노드는 비상호작용, "LOCKED · 근거 대기" 텍스트(색만으로 구분 금지)
- [ ] **AC-045** [D·PM/M] 레벨·포인트·%·별점 등 수치형 능력치 없음, 프로필 사실 항목은 승인 값만
- [ ] **AC-046** [D/M] 스킬 트리 = heading + `ul`, 프로필 = `dl`, 스크린리더 낭독 순서 확인 1회
- [ ] **AC-047** [D/A] 스킬 노드 고정 앵커 `/character#skill-{id}`

## Party `/party`
- [ ] **AC-050** [D·Ds/A] APG Tabs 패턴(tablist/tab/tabpanel, ←/→, Home/End, roving tabindex, `aria-selected`) 또는 동등 기준을 충족하는 대안
- [ ] **AC-051** [D/A] JS 비활성 시 에이전트 4종 상세 전부 표시
- [ ] **AC-052** [D/A] 이미지에 "AI 에이전트 캐릭터" 텍스트 라벨, alt = "{이름} — 3D {동물} 캐릭터"
- [ ] **AC-053** [PM/M] `party.yaml` 설명이 `.claude/agents/*.md`와 모순 없음(대조표 첨부)
- [ ] **AC-054** [Ds/M] 선택 카드는 테두리 색 외 텍스트·아이콘으로도 구분

## Quest Journal `/quests`, `/quests/[slug]`
- [ ] **AC-060** [D/A] 메인 1건 + published 사이드 목록, 정렬 featured → 진행 중 → `period.end` 내림차순
- [ ] **AC-061** [D/A] 목표·선택·보상 3단, metric마다 기간·출처 표시
- [ ] **AC-062** [D/A] published마다 상세 1개, draft는 HTML·sitemap·OG·RSS 어디에도 없음
- [ ] **AC-063** [D/A] 상세에 참조 스킬 `/character#skill-{id}` 링크
- [ ] **AC-064** [D/A] 커버 이미지에 매니페스트 라벨 표시, 커버 없으면 플레이스홀더 박스 미렌더

## 빠른 보기 `/cv`
- [ ] **AC-070** [D·Ds/A] 첫 뷰포트에 이름·직함·소개·연락 경로·사례 이동 링크 텍스트
- [ ] **AC-071** [D/M] Quest와 같은 콘텐츠 원천, 하드코딩 금지, 스킬은 같은 해금 규칙("근거 n건")
- [ ] **AC-072** [D/A] `/cv*`는 키 아트·캐릭터 이미지·Barlow Condensed·장식 모션 스크립트를 요청하지 않음
- [ ] **AC-073** [D/A] 앵커 `#skills` `#work` `#building` `#contact` 존재, 대응표 링크 이동 확인

## Writing
- [ ] **AC-080** [D/A] published 0건이면 `/writing` 라우트·내비·sitemap 비생성, 빌드 성공
- [ ] **AC-081** [D·Ds/A] 목록(제목·요약·게시일), 본문 ≤ 68ch, 날짜 `<time datetime>`

## Contact · Login
- [ ] **AC-090** [D/A] `/contact`는 `profile.contact.channels`만 표시, 폼 없음(HP-105 별도)
- [ ] **AC-091** [D/A] Contact 링크가 전 페이지 푸터 같은 위치(WCAG 3.2.6)
- [ ] **AC-095** [D/A] `/login` = 준비 중 정적 페이지(진행 단계·`/cv`·`/contact` 링크), 입력 없음, `noindex`

## 콘텐츠 빌드 검증
- [ ] **AC-100** [D/A] 콘텐츠 검증이 build·CI에서 실행, 위반 시 빌드 실패
- [ ] **AC-101** [D/A] 오류 메시지에 파일·필드 경로·기대값·실제값
- [ ] **AC-102** [D/A] 실패 규칙별 실패 fixture ≥ 1 + 정상 fixture 단위 테스트
- [ ] **AC-103** [D/A] 중복 slug·skill/branch ID, 미정의 branch, published main ≠ 1, featured > 3 → 실패
- [ ] **AC-104** [D/A] production: published 콘텐츠의 `TBD:` 잔존 또는 미승인(`clearance ≠ approved`) published 퀘스트 → 실패
- [ ] **AC-105** [D/A] MDX 원시 HTML(`script`/`iframe`/`style`/이벤트 핸들러/`style=`)·외부 이미지 URL·허용 외 컴포넌트 → 실패
- [ ] **AC-106** [D/A] `anonymized` 조직명이 `out/`(HTML·XML·OG)에 나타나면 실패
- [ ] **AC-107** [D/A] 깨진 내부 링크(`/quests/…`, `/character#…`, `/cv#…`) → 실패
- [ ] **AC-108** [D/A] metric의 `period`·`source` 누락, 또는 `metrics`·`outcome` 모두 비면 실패
- [ ] **AC-109** [D/A] preview 모드 산출물은 전 페이지 `noindex` + "PREVIEW" 띠

## 에셋 출처
- [ ] **AC-110** [D/A] 사용 이미지는 모두 매니페스트에 존재, 없으면 빌드 실패
- [ ] **AC-111** [D·Ds/A] 매니페스트 `label`이 이미지와 함께 텍스트로 표시
- [ ] **AC-112** [D/A] `/credits`에 매니페스트 전체 + 서체 라이선스(OFL-1.1)
- [ ] **AC-113** [D/A] `licensed`→license·sourceUrl 필수, `product-screenshot`→clearance approved 필수, `person-photo` 0건
- [ ] **AC-114** [D/A] 비장식 이미지 alt 필수(비어 있지 않음), 장식은 `alt=""`

## 성능
- [ ] **AC-120** [QA/A] Lighthouse 모바일 3회 중앙값 `/`·`/cv`·`/quests`·상세 1건, 4개 카테고리 각 ≥ 90, JSON 첨부
- [ ] **AC-121** [QA/A] CLS ≤ 0.1, TBT ≤ 200 ms, LCP 측정값 기록(> 2.5 s면 HP-108 대응안 + Owner 보고)
- [ ] **AC-122** [D/A] CI 산출물 크기 검사가 §6.1 예산 초과 시 실패(JS 공통 청크는 경고)
- [ ] **AC-123** [D/A] LCP 이미지 `fetchpriority="high"`·`width`/`height`·AVIF/WebP `srcset`, 뷰포트 밖 `loading="lazy"`
- [ ] **AC-124** [D/A] 폰트 자체 호스팅 woff2, `font-display: swap`, preload ≤ 2
- [ ] **AC-125** [D/A] WebGL/Canvas 3D 런타임·영상 0건

## SEO
- [ ] **AC-130** [D/A] 색인 라우트마다 고유 title·description·canonical·OG(1200×630)·twitter card
- [ ] **AC-131** [D/A] sitemap은 색인 라우트만, robots가 sitemap 지시, `/login`·404·preview `noindex`
- [ ] **AC-132** [D/A] 중복 사례 페이지 canonical 단일화(기본 `/quests/[slug]`, O-7)
- [ ] **AC-133** [D/A] `/`·`/cv` JSON-LD Person(승인 필드만), 글 Article, CSP 충돌 없음 확인
- [ ] **AC-134** [D/A] 페이지당 h1 1개, heading 레벨 건너뛰기 없음

## 접근성 (WCAG 2.2 AA)
- [ ] **AC-140** [QA/A] axe-core 전 공개 라우트 serious/critical 0
- [ ] **AC-141** [Ds/M] 키 아트 위 텍스트 대비(최밝은 지점 기준) 본문 ≥ 4.5:1, 큰 텍스트 ≥ 3:1, 측정 기록
- [ ] **AC-142** [Ds·D/A] 타깃 크기 ≥ 24×24 px(WCAG 2.5.8)
- [ ] **AC-143** [D/A] 첫 Tab "본문 바로가기", 키보드 전 기능, 포커스 트랩 없음
- [ ] **AC-144** [D·Ds/A] 320 px 폭에서 가로 스크롤 없음(WCAG 1.4.10), 대형 제목 `clamp()`
- [ ] **AC-145** [Ds/M] Quest 다크 고정, Instrument 시스템 설정 추종, 두 모드 토큰 대비 충족

## 보안·프라이버시 (미충족 시 반려)
- [ ] **AC-150** [D/A] 전 공개 라우트 외부 출처 요청 0건, Google Fonts 등 컨셉 보드 외부 링크 미승계
- [ ] **AC-151** [D/A] CSP는 ADR-0007 §3.2 해시 방식, `'unsafe-inline'`·`'unsafe-eval'` 없음
- [ ] **AC-152** [D/A] 산출물에 인라인 `style=` 속성 0건(예외는 architect 승인·기록)
- [ ] **AC-153** [D/A] 쿠키 0, localStorage는 모션 설정 1키만
- [ ] **AC-154** [D/A] `target="_blank"` 외부 링크에 `rel="noopener noreferrer"`
- [ ] **AC-155** [D/A] HSTS·nosniff·Referrer-Policy·Permissions-Policy·`frame-ancestors 'none'` 전 라우트(HP-006, SEC-05)

## 분석
- [ ] **AC-160** [D/A] O-5 결정 전 분석·추적 스크립트·픽셀·비콘 0건

---
합계 85개 (AC-001~AC-160, 그룹 간 번호 공백 있음).
