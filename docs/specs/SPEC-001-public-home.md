# SPEC-001 공개 홈 (Quest + 빠른 보기) — Phase 1 제품 스펙

> 상태: **Draft v0.1** (2026-12-12, PM agent). Owner 승인 전. 백로그: HP-101(IA·콘텐츠 인벤토리), HP-102(콘텐츠 모델), HP-103(구현).
> 수용 기준 평면 목록: [`SPEC-001-AC-checklist.md`](SPEC-001-AC-checklist.md) — 본문의 `AC-xxx`와 ID가 같다.
> 선행·연관: D-004(콘텐츠, 미결), D-005(언어, 미결), D-011·D-012(디자인·이미지, 결정), D-014(캐릭터, 가역 진행) · ADR-0002, ADR-0006, ADR-0007 §3(정적 export·해시 CSP, Proposed), ADR-0010(3D 표현, 작성 중) · CONCEPT §10 · 컨셉 보드 `BizLanding.dc.html`, `Portfolio.dc.html` · `assets/quest/PROVENANCE.md` · BASELINE SEC-05/06/07.

## 0. 결론

1. 공개 홈은 **두 표현, 한 콘텐츠 원천**이다. Quest(시네마틱 비즈니스 RPG)와 Instrument(빠른 보기 `/cv`)가 같은 MDX/YAML 콘텐츠를 렌더하고, 모든 공개 페이지에서 **1클릭**으로 서로 전환된다.
2. Phase 1은 **전 라우트 정적 생성(SSG, `output: 'export'`)** 이다. 서버 런타임·폼·분석·외부 출처 요청은 없다(ADR-0007 §3.1 A안). `/login`은 Phase 1에서 "작업장 준비 중" 정적 페이지이며 Phase 2에 앱 진입점으로 교체한다.
3. 게임 문법은 **근거 규칙**으로 제약한다. 스킬은 공개된 퀘스트(사례)가 1개 이상 참조할 때만 해금되고, 존재하지 않는 스킬을 참조하면 빌드가 실패한다. 퍼센트·점수형 가짜 능력치는 쓰지 않는다.
4. 실제 콘텐츠는 D-004 대기다. 구현은 `{{TBD: …}}` 자리표시 콘텐츠로 먼저 진행하고, **production 빌드는 자리표시가 남아 있으면 실패**하게 해서 더미 데이터 공개(legacy About의 전례)를 구조적으로 막는다. → HP-103을 103a(골격·검증, 지금 착수 가능)와 103b(실콘텐츠, D-004 대기)로 나누는 것을 권고(§8).

---

## 1. 목적·성공 지표

### 1.1 목적
| 대상 | 공개 홈이 해야 하는 일 |
|---|---|
| 채용·파트너·고객사(P1) | 30초 안에 "누구이고, 무엇을 했고, 근거가 무엇이며, 어떻게 연락하는가"를 파악 |
| 가입 희망자(P2, Phase 2 이후) | 플랫폼이 무엇이고 어디까지 왔는지(메인 퀘스트 진행) 확인 |
| Owner(P0) | 코드 수정 없이 MDX/YAML만 고쳐서 콘텐츠를 갱신, 잘못된 콘텐츠는 빌드에서 걸러짐 |

### 1.2 성공 지표 (기준선 없음 — Phase 1 첫 측정값이 기준선)

| # | 지표 | 목표 | 측정 방법 | 판정 |
|---|---|---|---|---|
| M1 | Lighthouse Performance·Accessibility·Best Practices·SEO | 각 ≥ 90 (ROADMAP Phase 1 종료 기준) | 모바일 프리셋, 3회 중앙값, 대상: `/`, `/cv`, `/quests`, 퀘스트 상세 1건 | 합격/불합격 (AC-120) |
| M2 | LCP (lab) | ≤ 2.5 s **목표** | M1과 같은 조건. 필드 데이터(RUM)는 분석 도구가 없어 Phase 1에서 수집 불가 | 측정·기록. 초과 시 HP-108 대응안 + Owner 보고 (AC-121) |
| M3 | CLS / TBT (lab) | CLS ≤ 0.1, TBT ≤ 200 ms | M1과 같은 조건 | 합격/불합격 (AC-121) |
| M4 | 빠른 보기 도달성 | 모든 공개 페이지에서 1클릭, Tab 3회 이내 | Playwright가 sitemap 전 URL 순회 | 합격/불합격 (AC-001, AC-002) |
| M5 | 30초 스캔 정보 노출 | `/`와 `/cv` 첫 뷰포트에 이름·직함·한 줄 소개·연락 경로가 **HTML 텍스트**로 존재 | 뷰포트 1440×900, 390×844 스크린샷 + DOM 검사 | 합격/불합격 (AC-010, AC-070) |
| M6 | 접근성 자동 검사 | axe-core serious/critical 위반 0 | 전 공개 라우트 | 합격/불합격 (AC-140) |
| M7 | 외부 출처 요청 | 0건 | Playwright 네트워크 로그, 전 공개 라우트 | 합격/불합격 (AC-150) |
| M8 | 콘텐츠 무결성 | 미확정 자리표시·미승인 사례·미정의 스킬 참조가 production에 0건 | 빌드 검증 | 합격/불합격 (AC-100~AC-109) |
| M9 | 콘텐츠 충실도 | 공개 사이드 퀘스트 N건 이상 (N = Owner 결정, PM 권고 2) | 콘텐츠 수 | Phase 1 종료 판정 |

- 방문자 수·전환율 같은 행동 지표는 **분석 도구 미도입이 기본값**이므로 Phase 1 지표에서 제외한다(§6.5, O-5).

---

## 2. 사용자 시나리오

| ID | 사용자 | 진입 | 흐름 | 성공 조건 | 관련 AC |
|---|---|---|---|---|---|
| S1 | 채용 담당자 — 30초 스캔 | 이력서·메일의 링크로 `/` | 타이틀 화면에서 이름·직함·한 줄 소개 확인 → 우상단 "빠른 보기 · 게임 없이" 1클릭 → `/cv`에서 경력 눈금자·대표 사례 3건(문제/판단/측정)·연락 경로 확인 | 게임 연출을 이해하지 않아도 30초 안에 핵심 정보 도달. 클릭 1회 | AC-001, 010, 070 |
| S2 | 파트너·고객사 — 역량 검증 | 검색 또는 소개 링크로 `/` 또는 `/quests/[slug]` | Character → 관심 스킬(예: 기술 영업) 노드 펼침 → 근거 퀘스트 목록 → 퀘스트 상세에서 목표·선택·보상(수치·기간·출처) 확인 → Contact | 모든 역량 주장이 사례로 연결되고, 수치에는 기간·출처가 붙어 있음 | AC-040~046, 061, 063 |
| S3 | 가입 희망자 | `/`의 New Game 또는 Ready Player CTA | `/login`(Phase 1: 작업장 준비 중) → 메인 퀘스트 진행 단계 확인 → `/party`에서 제작 파티 확인 | 가입이 아직 불가함을 명확히 알고, 개인정보를 입력하지 않음 | AC-015, 095 |
| S4 | Owner — 콘텐츠 편집 | 저장소의 `content/` | 퀘스트 MDX 추가(스킬 ID 참조, `clearance` 승인 기록) → 로컬 또는 CI 빌드 → 오류 시 파일·필드·사유 메시지로 수정 → preview 확인 → PR 머지 | 코드 수정 없이 반영. 잘못된 참조·미승인 사례·자리표시는 빌드에서 차단 | AC-100~109 |
| S5 | 키보드·스크린리더·동작 줄이기 사용자 | 아무 페이지 | Tab/화살표로 메뉴·파티 탐색, 모션 일시정지 | 모든 기능을 키보드로 사용, 모션 정지 가능 | AC-012, 030, 031, 050, 143 |

---

## 3. IA·라우트

### 3.1 라우트 표

모든 Phase 1 라우트는 **SSG**(빌드 타임 HTML, `output: 'export'`)다. SSR·Route Handler·ISR은 쓰지 않는다(ADR-0007 §3.1).

| 라우트 | 내용 | 테마 | 렌더링 | 빠른 보기 대응 | 색인 |
|---|---|---|---|---|---|
| `/` | 타이틀 화면 + HUD + Character·Party·Quest 요약 + Ready Player CTA | Quest | SSG | `/cv` | index |
| `/character` | 프로필 패널 + 스킬 트리(근거 연결) + 경력 | Quest | SSG | `/cv#skills` | index |
| `/party` | 파티 선택(AI 에이전트 4종) + Owner 카드 + "Build in public" 링크(O-8) | Quest | SSG | `/cv#building` | index |
| `/quests` | 메인 퀘스트(플랫폼 Phase 진행) + 사이드 퀘스트(사례) 목록 | Quest | SSG | `/cv#work` | index |
| `/quests/[slug]` | 퀘스트 상세(목표·선택·보상·해금 스킬) | Quest | SSG (`generateStaticParams`, published만) | `/cv/work/[slug]` | index (canonical은 O-7) |
| `/cv` (이름은 O-3) | 빠른 보기 단일 페이지: 소개·경력 눈금자·스킬(근거 링크)·사례 Specimen·지금 만드는 것·최근 글·연락 | Instrument | SSG | — (역방향: `/`) | index |
| `/cv/work/[slug]` | 사례 상세 Instrument 표현(문제→판단→측정) | Instrument | SSG | — (역방향: `/quests/[slug]`) | index (O-7) |
| `/writing` | 글 목록 — published 0건이면 **라우트·내비게이션 비생성** | Instrument | SSG | `/cv` | index |
| `/writing/[slug]` | 글 본문(최대 68ch) | Instrument | SSG | `/cv` | index |
| `/contact` | 연락 경로(D-004-3). Phase 1 폼 없음(폼은 HP-105, O-6) | Instrument | SSG | `/cv` | index |
| `/credits` | 에셋 출처·라이선스·서체 라이선스(매니페스트에서 생성) | Instrument | SSG | `/cv` | index |
| `/login` | Phase 1: "작업장 준비 중"(메인 퀘스트 진행·`/cv`·`/contact` 링크, 입력 필드 없음) → **Phase 2: 앱 진입점으로 교체**(ADR-0006 §5) | Instrument | SSG → Phase 2 앱 | `/cv` | **noindex** |
| 404 (`not-found`) | "길을 잃었습니다" + `/`·`/cv` 링크 | Quest(경량, 키 아트 없음) | SSG | `/cv` | noindex |
| `/sitemap.xml`, `/robots.txt` | 색인 대상만 | — | 빌드 생성 | — | — |
| `/rss.xml` | Writing 피드 (HP-104) | — | 빌드 생성 | — | — |

- 언어(D-005 미결): Phase 1은 한국어 단일 라우트(접두사 없음). 콘텐츠에 `locale` 필드를 두고, 영문 추가 시 `/en/…` 접두사를 붙이는 구조만 준비한다. 언어 전환 UI(`KO / EN`)는 D-005 결정 전 노출하지 않는다.

### 3.2 내비게이션

| 테마 | 헤더 항목 (순서) | 푸터 |
|---|---|---|
| Quest | 로고(`/`) · Character · Party · Quests · **빠른 보기 · 게임 없이**(대응 페이지) · 로그인(`/login`) | Contact · Writing(0건이면 숨김) · Credits · 키 아트 출처 표기 |
| Instrument | 로고(`/cv`) · Work(`/cv#work`) · Writing · Contact · **게임 화면으로**(역방향 대응) | Contact · Credits · LAST DEPLOY(빌드 시각) |

- 키보드 순서: 본문 바로가기 → 로고 → **빠른 보기/게임 화면** 링크가 Tab 3회 이내가 되도록 DOM 순서를 정한다(시각 순서와 달라야 하면 design이 대안 제시). (AC-002)

---

## 4. 섹션별 기능 명세 + 수용 기준

### 4.1 공통 (전 공개 라우트)

| AC | 기준 | 검증 |
|---|---|---|
| AC-001 | 모든 공개 라우트의 헤더에 빠른 보기 전환 링크가 있다. Quest 페이지는 §3.1 "빠른 보기 대응" 열의 Instrument 페이지로, Instrument 페이지는 역방향(Quest) 또는 `/cv`로 연결된다 | Playwright: sitemap + 404 순회, 링크 존재·href 대조 |
| AC-002 | 페이지 로드 후 Tab 3회 이내에 빠른 보기(또는 게임 화면) 링크에 포커스가 도달한다 | Playwright 키보드 테스트 |
| AC-003 | 헤더는 스크롤 중에도 상단에 보이며(sticky), 포커스된 요소를 가리지 않는다(WCAG 2.4.11 — `scroll-padding-top` 등) | 수동 + Playwright: 하단 링크 포커스 시 요소 가시 영역 확인 |
| AC-004 | JS 비활성 상태에서도 핵심 텍스트(이름·직함·한 줄 소개·퀘스트 제목/요약·스킬 목록·연락 경로)가 초기 HTML에 있다 | `out/**/*.html` 검사 또는 JS 끈 Playwright |
| AC-005 | 영문 대문자 라벨(게임 UI)은 CSS `text-transform`으로 표현하고 원문은 일반 대소문자로 둔다(스크린리더 철자 낭독 방지) | 코드 리뷰 |

### 4.2 타이틀 화면 `/`

구성(컨셉 보드 `BizLanding` 기준): 키 아트(「별이 빛나는 밤」 생성형 오마주) + 스크림, Chapter 라벨, 이름(h1), 직함·소속·아바타 표기, 한 줄 소개, 타이틀 메뉴 4항목, Owner 해달 아바타, 하단 HUD.

| 메뉴 항목 | 보조 문구 | Phase 1 목적지 | Phase 2 이후 |
|---|---|---|---|
| New Game | 가입하고 내 작업장 만들기 | `/login`(준비 중) — O-4 | 가입 |
| Continue | 로그인 | `/login`(준비 중) — O-4 | 로그인 |
| Character | 포트폴리오 | `/character` | 동일 |
| Options | 게임 없이 보기 | `/cv` | 동일(모션 설정 포함 검토) |

| AC | 기준 | 검증 |
|---|---|---|
| AC-010 | 1440×900, 390×844 첫 뷰포트에 이름·직함·소속 표기(D-004 범위)·한 줄 소개·연락 경로 링크가 **이미지가 아닌 텍스트**로 보인다 | 스크린샷 + DOM |
| AC-011 | 메뉴는 `<nav aria-label="메인 메뉴">` 안의 `ul > li > a`이며 ARIA `role="menu"`를 쓰지 않는다. 4항목 모두 실제 URL을 가진 링크다 | DOM 검사 |
| AC-012 | 포커스가 메뉴 안에 있을 때 ↑/↓로 이전/다음 항목, Home/End로 처음/끝 항목에 포커스가 이동하고 끝에서 순환한다. Tab/Shift+Tab은 기본 동작을 유지한다. Enter는 포커스된 링크를 연다. 포커스가 메뉴 밖이면 화살표 키를 가로채지 않는다(페이지 스크롤 유지) | Playwright 키보드 테스트 |
| AC-013 | 포커스와 호버의 하이라이트가 같고(골드 좌측 선 + 배경), 포커스 표시는 인접 색 대비 3:1 이상이다(WCAG 2.4.7, 1.4.11) | 대비 계산 기록 |
| AC-014 | 포커스가 없는 상태(`document.activeElement === body`)에서 Enter를 누르면 메뉴 첫 항목으로 포커스가 이동한다. 입력·링크·버튼에 포커스가 있을 때는 개입하지 않는다. "Press Enter" 안내는 `pointer: coarse` 환경에서 숨긴다 | Playwright |
| AC-015 | New Game·Continue는 Phase 1에서 `/login`(준비 중)으로 연결되고, 어떤 경로로도 개인정보를 입력받지 않는다 | DOM: Phase 1 산출물에 `<form>`·`<input>` 0건(Contact 폼 도입 전) |
| AC-016 | 메뉴는 JS 없이 링크로 동작한다(화살표 키·Enter 안내는 점진적 향상) | JS 끈 Playwright |

### 4.3 HUD (타이틀 하단)

| AC | 기준 | 검증 |
|---|---|---|
| AC-020 | 메인 퀘스트 진행은 `main-quest.yaml`의 Phase 상태(done/active/locked)로만 계산하고, 텍스트("PHASE 0 / 5 · FOUNDATION")로 제공한다. 퍼센트 수치는 표시하지 않으며 막대는 단계형 장식(`aria-hidden`)이다 | 단위 테스트 + DOM |
| AC-021 | "LAST SAVE"는 빌드 시각(KST, `<time datetime>`)에서, "PARTY n"은 party 데이터 수 + 1(Owner)에서 계산한다. 수동 입력 필드는 없다 | 단위 테스트 |
| AC-022 | 키 아트 출처 표기("반 고흐 「별이 빛나는 밤」(1889) 생성형 오마주")가 첫 화면 HUD에 텍스트로 보이고 `/credits`로 연결된다 | DOM |

### 4.4 모션 (Quest 테마 전체)

| AC | 기준 | 검증 |
|---|---|---|
| AC-030 | `prefers-reduced-motion: reduce`에서 먼지 입자·아바타 호흡·커서 깜박임·진행 막대 채움 등 장식 모션이 모두 정지하고 최종 상태로 표시된다 | Playwright `reducedMotion: 'reduce'` + 계산된 animation 확인 |
| AC-031 | 5초 넘게 자동 반복되는 모션은 키보드로 조작 가능한 "모션 일시정지" 컨트롤로 멈출 수 있다(WCAG 2.2.2). 설정은 `localStorage` 키 1개로 기억할 수 있다(쿠키 미사용). 커서 깜박임은 5초 후 정지 | Playwright |
| AC-032 | 초당 3회를 넘는 깜박임·번쩍임이 없다(WCAG 2.3.1) | 코드 리뷰(애니메이션 주기) |
| AC-033 | 모션은 `transform`·`opacity`만 애니메이션하며 레이아웃 이동을 만들지 않는다 | 코드 리뷰 + CLS(AC-121) |

### 4.5 Character — 프로필·스킬 트리 `/character`

**해금 규칙(핵심)**
1. 스킬은 `content/skills.yaml`에만 정의한다(브랜치·ID·라벨·설명).
2. 퀘스트 frontmatter `skills: [id, …]`가 스킬을 참조한다.
3. 스킬 상태 = production 빌드에 포함되는(`status: published`) 퀘스트 중 **1개 이상이 참조하면 UNLOCKED**, 아니면 LOCKED. 상태를 수동으로 지정하는 필드는 스키마에 없다.
4. 정의되지 않은 스킬 ID를 참조하면(draft 퀘스트 포함) **빌드 실패**.
5. 참조 0건인 스킬은 실패가 아니라 LOCKED로 표시되고, 빌드 로그에 정보성 경고를 남긴다.

| AC | 기준 | 검증 |
|---|---|---|
| AC-040 | 스킬 상태는 해금 규칙 3에 따라 빌드 시 계산되며 스키마에 수동 상태 필드가 없다 | 단위 테스트(fixture: 0건/1건/2건 참조) |
| AC-041 | 정의되지 않은 스킬 ID를 참조한 퀘스트가 있으면 빌드가 0이 아닌 코드로 종료하고, 메시지에 파일 경로·필드(`skills[i]`)·잘못된 ID·유사 ID 후보를 포함한다 | 실패 fixture 테스트 |
| AC-042 | draft 퀘스트의 참조는 해금 계산에서 제외된다(draft만 참조하는 스킬은 LOCKED) | 단위 테스트 |
| AC-043 | UNLOCKED 노드는 상태 텍스트에 근거 수를 표시하고("UNLOCKED · 근거 2"), JS 없이 펼쳐지는 근거 퀘스트 목록(제목 + `/quests/[slug]` 링크, 예: `<details>`)을 가진다 | DOM + JS 끈 테스트 |
| AC-044 | LOCKED 노드는 상호작용 요소가 아니며 "LOCKED · 근거 대기" 텍스트로 상태를 전달한다(색만으로 구분 금지, WCAG 1.4.1) | DOM |
| AC-045 | 레벨·포인트·퍼센트·별점 같은 수치형 능력치를 표시하지 않는다. 프로필의 사실 항목(연차·지역 등)은 Owner가 공개 승인한 값만 노출한다(O-9) | 코드 리뷰 + 콘텐츠 스키마 |
| AC-046 | 스킬 트리는 브랜치 제목(heading) + 목록(`ul`) 구조이며 스크린리더에서 "브랜치 → 스킬 → 상태" 순으로 읽힌다. 프로필 패널은 `dl` 구조다 | DOM + 스크린리더 수동 확인 1회 |
| AC-047 | 각 스킬 노드는 고정 앵커(`/character#skill-{id}`)를 가진다(퀘스트 상세에서 역링크) | DOM |

### 4.6 Party `/party` (및 `/` 요약)

| AC | 기준 | 검증 |
|---|---|---|
| AC-050 | 파티 선택은 WAI-ARIA APG **Tabs** 패턴으로 구현한다: `tablist`/`tab`/`tabpanel`, ←/→ 이동, Home/End, roving `tabindex`, 선택 상태 `aria-selected`. (컨셉 보드의 `button[aria-pressed]` + `aria-live`와 다르다 — design이 다른 패턴을 제안하면 동등한 키보드·낭독 기준을 충족해야 한다) | Playwright 키보드 + DOM |
| AC-051 | JS 비활성 시 에이전트 4종의 상세(Class·역할·Abilities·Passive)가 모두 순서대로 보인다 | JS 끈 테스트 |
| AC-052 | 각 에이전트 이미지 위에 "AI 에이전트 캐릭터" 라벨이 텍스트로 보이고, 대체 텍스트는 "{이름} — 3D {동물} 캐릭터" 형식이다 | DOM |
| AC-053 | 에이전트 설명은 `party.yaml`에서 렌더하며, 내용이 `.claude/agents/*.md`의 역할·권한 한계와 모순되지 않는다 | PM 검수(대조표 PR 첨부) |
| AC-054 | 선택된 카드는 테두리 색 외에 텍스트 또는 아이콘 표시로도 구분된다(WCAG 1.4.1) | DOM |

### 4.7 Quest Journal `/quests`, `/quests/[slug]`

| AC | 기준 | 검증 |
|---|---|---|
| AC-060 | `/quests`는 메인 퀘스트 1건 + published 사이드 퀘스트 목록을 보여주며, 정렬은 `featured` 우선 → `period.end` 내림차순(진행 중은 맨 앞)이다 | 단위 테스트 |
| AC-061 | 카드·상세는 목표(Objective)·선택(Choice)·보상(Reward) 3단 구조다. 보상의 각 수치(metric)는 기간·출처와 함께 표시되고, 출처 없는 metric은 스키마 오류다 | 스키마 fixture + DOM |
| AC-062 | published 퀘스트마다 상세 페이지 1개가 생성되고, draft 퀘스트는 production 산출물(HTML·sitemap·OG 이미지·RSS) 어디에도 없다 | `out/` 검사 |
| AC-063 | 퀘스트 상세는 그 퀘스트가 참조한 스킬 목록을 `/character#skill-{id}` 링크로 보여준다(양방향 연결) | DOM |
| AC-064 | 퀘스트에 대표 이미지가 있으면 매니페스트 라벨이 함께 표시되고, 이미지가 없으면 플레이스홀더 박스를 렌더하지 않는다 | DOM |

### 4.8 빠른 보기 `/cv`, `/cv/work/[slug]` (Instrument)

컨셉 보드 `Portfolio.dc.html`(Editorial Instrument) 구조: `01 Introduction` → `02 Career — Ruler` → `skills` → `03 Selected Work — Specimen` → `04 Now Building — In Public` → Writing → Contact.

| AC | 기준 | 검증 |
|---|---|---|
| AC-070 | `/cv` 첫 뷰포트(1440×900, 390×844)에 이름·직함·한 줄 소개·연락 경로와 사례 섹션 이동 링크가 텍스트로 보인다 | 스크린샷 + DOM |
| AC-071 | `/cv`는 Quest 페이지와 같은 콘텐츠 원천(profile·skills·quests·writing)을 쓰며, 같은 문장을 컴포넌트에 하드코딩하지 않는다. 스킬은 같은 해금 규칙으로 "스킬 — 근거 n건" 목록으로 표현한다 | 코드 리뷰 + 콘텐츠 변경 시 양쪽 반영 테스트 |
| AC-072 | `/cv`·`/cv/work/[slug]`는 Quest 전용 자산(키 아트·캐릭터 이미지·Barlow Condensed·장식 모션 스크립트)을 요청하지 않는다 | Playwright 네트워크 로그 |
| AC-073 | 섹션 앵커 `#skills`, `#work`, `#building`, `#contact`가 존재하고 §3.1 대응표의 링크가 해당 위치로 이동한다 | Playwright |

### 4.9 Writing `/writing`, `/writing/[slug]`

| AC | 기준 | 검증 |
|---|---|---|
| AC-080 | published 글이 0건이면 `/writing` 라우트·내비게이션 링크·sitemap 항목이 생성되지 않으며 빌드는 성공한다 | fixture 빌드 |
| AC-081 | 글 목록은 제목·요약·게시일, 본문은 최대 68ch·Instrument 타이포이며 게시일·수정일은 `<time datetime>`이다 | DOM |

### 4.10 Contact `/contact`, Login `/login`

| AC | 기준 | 검증 |
|---|---|---|
| AC-090 | `/contact`는 `profile.contact.channels`에 정의된 경로만 표시한다. Phase 1(HP-103) 범위에 폼은 없다. 폼은 HP-105 별도 스펙(SEC-06·SEC-07, CSP 예외 ADR 필요 — O-6) | DOM |
| AC-091 | Contact 링크는 모든 공개 페이지의 같은 상대 위치(푸터)에 있다(WCAG 3.2.6) | Playwright |
| AC-095 | `/login`은 Phase 1에서 "작업장 준비 중" 정적 페이지로, 메인 퀘스트 진행 단계·`/cv`·`/contact` 링크를 보여주고 입력 필드가 없으며 `noindex`다 | DOM |

### 4.11 에셋 출처 표기

| AC | 기준 | 검증 |
|---|---|---|
| AC-110 | 페이지가 사용하는 모든 이미지 파일은 에셋 매니페스트(§5.6)에 항목이 있다. 없으면 빌드 실패 | 실패 fixture |
| AC-111 | 매니페스트의 `label`("Owner 아바타", "AI 에이전트 캐릭터", "생성형 오마주" 등)이 이미지와 함께 텍스트로 표시된다 | DOM |
| AC-112 | `/credits`는 매니페스트 전체(파일·생성 방법·라이선스·출처 문서 링크)와 서체 라이선스(OFL-1.1)를 나열한다 | DOM |
| AC-113 | `kind: licensed`는 `license`·`sourceUrl` 필수, `kind: product-screenshot`는 `clearance.status: approved` 필수. 실존 인물 사진(`person-photo`)은 Phase 1 매니페스트에 0건(D-012) | 스키마 fixture |
| AC-114 | 비장식 이미지는 비어 있지 않은 `alt`가 필수, 장식 이미지(`decorative: true`)는 `alt=""` | 스키마 + DOM |

---

## 5. 콘텐츠 모델

### 5.1 원칙
- 위치: `apps/web/content/`(경로는 architect/dev가 HP-102에서 확정). YAML(구조 데이터) + MDX(서술 본문).
- 검증: 빌드 타임 스키마 검증(라이브러리 선택은 architect — 신규 의존성은 사유·대안·유지보수 상태 기록, SEC-02). SEC-06의 "스키마 검증" 원칙을 콘텐츠에도 적용한다.
- 빌드 모드: `production`(엄격) / `preview`(draft·`{{TBD: …}}` 렌더 허용, 전 페이지 상단 "PREVIEW · 미확정 콘텐츠" 띠, 전 페이지 `noindex`).
- 자리표시 규칙: 미확정 값은 `{{TBD: 설명}}`로만 쓴다. production 빌드는 published 콘텐츠에 `TBD:`가 남아 있으면 실패한다.
- `locale` 기본값 `ko`(D-005 대기).

### 5.2 `profile.yaml`

| 필드 | 타입 | 필수 | 규칙 |
|---|---|---|---|
| `name` | string | Y | 표기 이름 |
| `nameLatin` | string | N | 영문 표기(D-005) |
| `class` | string | Y | 직함, ≤ 40자 (예: Product Strategist) |
| `faction` | `{ label, display: public \| anonymized }` | Y | 소속 표기. `anonymized`면 `label`은 업종 서술만(예: "Dental AI Software") — D-004-2 |
| `tagline` | string | Y | 한 줄 소개 ≤ 80자 |
| `summary` | string | Y | ≤ 300자 |
| `level` | `{ value, basis }` | N | 공개 승인된 사실만(예: 연차 + 산정 기준). 없으면 비노출 (O-9) |
| `base` | string | N | 지역. 없으면 비노출 (O-9) |
| `avatar` | asset id | Y | 매니페스트에 존재해야 함 |
| `career[]` | `{ start: YYYY-MM, end: YYYY-MM \| null, role, org: { name, display }, summary? }` | Y(≥1) | 기간 겹침 허용, `end: null`은 최대 1건 |
| `contact.channels[]` | `{ kind: email \| github \| linkedin \| form \| other, label, url }` | Y(≥1) | `https://` 또는 `mailto:`만 허용 |

### 5.3 `skills.yaml`

| 필드 | 타입 | 필수 | 규칙 |
|---|---|---|---|
| `branches[]` | `{ id, label, order }` | Y | `id` kebab-case, 유일 |
| `skills[]` | `{ id, branch, label, description, order }` | Y | `id` kebab-case 전역 유일, `branch`는 정의된 브랜치, `description` ≤ 120자. **상태 필드 없음** |

### 5.4 `quests/*.mdx` frontmatter

| 필드 | 타입 | 필수 | 규칙 |
|---|---|---|---|
| `slug` | string | 파생 | 파일명에서 파생, kebab-case, 유일 |
| `title` | string | Y | ≤ 60자 |
| `summary` | string | Y | 한 줄 ≤ 100자 |
| `type` | `main \| side` | Y | published `main`은 정확히 1건 |
| `status` | `draft \| published` | Y | |
| `progress` | `in-progress \| cleared` | Y | 게임 표기("진행 중", "Cleared") |
| `period` | `{ start: YYYY-MM, end: YYYY-MM \| null }` | Y | `end ≥ start` |
| `role` | string | Y | Owner의 역할 |
| `org` | `{ name, display: public \| anonymized }` | Y | `anonymized`면 `name`이 산출물 HTML·OG·RSS 어디에도 나오지 않아야 함(AC-106) |
| `skills` | skill id[] | Y(≥1) | 정의된 ID만(AC-041) |
| `objective` | string | Y | 목표·문제 ≤ 200자 |
| `choice` | string | Y | 판단·근거·검토한 대안 ≤ 300자 |
| `reward.metrics[]` | `{ label, value, unit?, period, source }` | N | 각 항목 `period`·`source` 필수 |
| `reward.outcome` | string | 조건부 | `metrics`가 비면 필수(정성 결과) |
| `cover` | asset id | N | 매니페스트에 존재해야 함 |
| `featured` | boolean | N | published 중 최대 3건 |
| `clearance` | `{ status: approved \| pending, by: owner, date: YYYY-MM-DD }` | Y | `published`는 `approved` 필수(AC-104) |
| `locale` | `ko \| en` | N | 기본 `ko` |

본문(MDX): 상세 서술. 허용 컴포넌트 목록 외 사용 금지(AC-105).

### 5.5 `writing/*.mdx`, `party.yaml`, `main-quest.yaml`

| 파일 | 필드 | 규칙 |
|---|---|---|
| `writing/*.mdx` | `title`(≤60), `summary`(≤160), `publishedAt`(YYYY-MM-DD), `updatedAt?`, `tags[]`, `status`, `locale`, `cover?`, `canonicalUrl?`(교차 게시 시 원문) | `updatedAt ≥ publishedAt` |
| `party.yaml` | `agents[]: { id, className, role, animal, asset, description, abilities[3], passive }` | `asset`은 매니페스트의 `label: AI 에이전트 캐릭터` 항목이어야 함 |
| `main-quest.yaml` | `title`, `startedAt`, `phases[]: { id: P0~P5, label, status: done \| active \| locked }` | ROADMAP의 Phase 순서와 일치, `active`는 최대 1건, `done` 뒤에만 `active` |

### 5.6 에셋 매니페스트 `assets.yaml`

| 필드 | 규칙 |
|---|---|
| `id`, `file` | 유일, 파일 존재 필수 |
| `kind` | `self-generated \| owner-provided \| product-screenshot \| licensed` (`person-photo`는 Phase 1 금지) |
| `label` | 화면 표기 문구. `self-generated` 캐릭터·키 아트는 필수 |
| `alt` / `decorative` | 둘 중 하나 필수(AC-114) |
| `license`, `sourceUrl` | `licensed` 필수 |
| `clearance` | `product-screenshot` 필수(고객사·의료 정보 노출 여부 확인) |
| `provenanceDoc` | 기록부 링크(예: `docs/design/assets/quest/PROVENANCE.md#1-요약`) |
| `sha256` | 선택. 있으면 빌드가 대조 |

### 5.7 빌드 검증 규칙 (실패 = 0이 아닌 종료 코드)

| AC | 규칙 |
|---|---|
| AC-100 | 콘텐츠 검증은 `build`와 CI에서 실행되며 위반 시 빌드 실패 |
| AC-101 | 오류 메시지에 파일 경로·필드 경로·기대값·실제값을 포함(Owner가 직접 수정 가능한 수준) |
| AC-102 | §5.7의 각 실패 규칙마다 실패 fixture 1개 이상 + 정상 fixture 1개로 단위 테스트 |
| AC-103 | 중복 slug·중복 skill/branch ID·미정의 branch·published main 퀘스트 ≠ 1건·`featured` > 3건 → 실패 |
| AC-104 | production에서 published 콘텐츠에 `TBD:` 자리표시가 있거나, `clearance.status ≠ approved`인 퀘스트가 published면 실패 |
| AC-105 | MDX 본문의 원시 HTML(`<script>`, `<iframe>`, `<style>`, 인라인 이벤트 핸들러, `style=` 속성)·외부 이미지 URL·허용 목록 외 컴포넌트 → 실패 |
| AC-106 | `display: anonymized`인 조직명이 `out/` 산출물(HTML·XML·OG 메타)에 문자열로 나타나면 실패 |
| AC-107 | 내부 링크(`/quests/…`, `/character#…`, `/cv#…`)가 존재하지 않는 대상을 가리키면 실패 |
| AC-108 | 퀘스트 metric에 `period` 또는 `source`가 없으면 실패. `metrics`와 `outcome`이 모두 비면 실패 |
| AC-109 | preview 모드 산출물은 전 페이지 `noindex` + "PREVIEW" 띠를 가진다 |

### 5.8 Owner 콘텐츠 체크리스트 (D-004 답변 시 함께 제공 요청)

- [ ] 표기 이름(국문/영문), 직함(class), 한 줄 소개(≤80자), 요약(≤300자)
- [ ] 소속 공개 수준: 회사명 공개 / 업종 서술만(익명화) — 사내 규정·NDA **확인 필요**
- [ ] 연차(`level`)·지역(`base`) 공개 여부(O-9)
- [ ] 경력: 시기·역할·조직(조직별 공개/익명화)
- [ ] 스킬 브랜치·스킬 목록(컨셉 보드 초안: Strategy / Technology / Business 각 2~3개 — PM이 경력에서 초안 작성 가능)
- [ ] 사이드 퀘스트 N건(권고 ≥ 2): 목표·선택·보상(수치·기간·출처), 참조 스킬, 공개 승인(`clearance`)
- [ ] 수치의 출처 유형(사내 리포트·공개 자료 등)과 공개 가능 여부 — 임상 성능·인허가 관련 서술은 근거 문서 필수, 불확실하면 "확인 필요"로 표기
- [ ] 사례 대표 이미지 유무(제품 화면이면 고객사·환자 정보 노출 여부 확인)
- [ ] 연락 경로(D-004-3): 이메일 노출 여부 / 외부 프로필 링크
- [ ] Writing 초기 글 유무(0건이면 라우트 비생성)
- [ ] 에이전트 설명·캐릭터 배정 확인(D-014)
- [ ] "Build in public" 공개 범위: 저장소·ADR·RUNLOG 링크 노출 여부(D-004-4, O-8)

---

## 6. 비기능 요구사항

### 6.1 성능 예산

수치는 **초기값(가정)** 이다. HP-003 스캐폴드와 HP-108 1단계 산출물의 첫 실측 후 architect·PM이 조정하고 변경 이력을 이 표에 남긴다. 크기는 전송(압축) 기준.

| 항목 | 예산(초기값) | 근거·비고 |
|---|---|---|
| 키 아트(LCP 후보) | 데스크톱 변형 ≤ 250 KB, 모바일 변형 ≤ 120 KB, AVIF + WebP 대체, 반응형 `srcset`(예: 960/1440/2400w) | 현재 `starry.webp` 2400×1350 724.3 KB → 재인코딩 필요(PROVENANCE §4) |
| 캐릭터·아바타 이미지 | 장당 ≤ 50 KB | 현재 34.8~48.2 KB |
| 퀘스트 커버 | 장당 ≤ 120 KB, 첫 뷰포트 밖 `loading="lazy"` | |
| 라우트 고유 JS | `/` ≤ 25 KB, 그 외 ≤ 10 KB | 메뉴 키보드·모션 토글·탭 정도. 프레임워크 공통 청크 크기는 실측 전 단정하지 않음 → 실측값 + 상한 10% 증가 시 경고 |
| CSS | ≤ 30 KB | |
| 웹폰트(첫 화면) | 패밀리 ≤ 3, preload ≤ 2파일, 합계 ≤ 200 KB | Pretendard는 `unicode-range` 분할 subset. `/cv`는 Barlow Condensed 미로드. 한글 subset 실제 크기는 실측 필요 |
| 영상·WebGL·Canvas 3D | 0 (Phase 1) | HP-108 1단계(정적 렌더). 2단계는 별도 ADR |
| 외부 출처 요청 | 0 | §6.4 |

| AC | 기준 |
|---|---|
| AC-120 | Lighthouse 모바일 프리셋 3회 중앙값으로 `/`, `/cv`, `/quests`, 퀘스트 상세 1건의 Performance·Accessibility·Best Practices·SEO 각 ≥ 90. 결과 JSON을 PR 근거로 첨부 |
| AC-121 | 같은 조건에서 CLS ≤ 0.1, TBT ≤ 200 ms. LCP는 측정값을 PR에 기록하고 2.5 s 초과 시 HP-108에 대응안을 기록하고 Owner에게 보고 |
| AC-122 | CI의 산출물 크기 검사가 §6.1 예산 초과 시 실패한다(JS 공통 청크는 경고) |
| AC-123 | LCP 이미지는 `fetchpriority="high"`(또는 preload), 명시적 `width`/`height`, AVIF·WebP `srcset`을 가진다. 첫 뷰포트 밖 이미지는 `loading="lazy"` |
| AC-124 | 웹폰트는 자체 호스팅 woff2, `font-display: swap`, 첫 화면 preload ≤ 2파일 |
| AC-125 | Phase 1 공개 라우트에 WebGL/Canvas 3D 런타임과 영상이 없다 |

### 6.2 SEO

| AC | 기준 |
|---|---|
| AC-130 | 모든 색인 라우트에 고유 `<title>`·`meta description`·`canonical`·OG(`og:title`, `og:description`, `og:image` 1200×630 정적 파일, `og:url`, `og:type`)·`twitter:card=summary_large_image`가 있다. 도메인은 D-003 결정 전 설정값(placeholder)으로 둔다 |
| AC-131 | `sitemap.xml`에는 색인 라우트만, `robots.txt`는 sitemap을 가리킨다. `/login`·404·preview 산출물은 `noindex` |
| AC-132 | Quest/Instrument 중복 사례 페이지(`/quests/[slug]` ↔ `/cv/work/[slug]`)는 canonical을 한쪽으로 통일한다(기본안: `/quests/[slug]`, 가역 — O-7) |
| AC-133 | `/`·`/cv`에 JSON-LD `Person`(공개 승인 필드만), 글 상세에 `Article`. JSON-LD는 실행되지 않는 데이터 블록으로 CSP 해시 대상과 충돌하지 않음을 확인 |
| AC-134 | 페이지마다 `h1`은 1개, heading 레벨을 건너뛰지 않는다 |

### 6.3 접근성 (WCAG 2.2 AA)

| AC | 기준 |
|---|---|
| AC-140 | axe-core(Playwright)로 전 공개 라우트 serious/critical 위반 0 |
| AC-141 | 키 아트 위 텍스트는 텍스트 영역 뒤 **가장 밝은 지점** 기준 본문 ≥ 4.5:1, 큰 텍스트 ≥ 3:1. 측정 위치·값을 PR에 기록(이미지 위 대비는 자동 도구로 판정 불가) |
| AC-142 | 상호작용 요소 타깃 크기 ≥ 24×24 CSS px(WCAG 2.5.8) |
| AC-143 | 첫 Tab에 "본문 바로가기"가 있고, 키보드만으로 전 기능 사용 가능, 포커스 트랩 없음 |
| AC-144 | 320 CSS px 폭(400% 확대 상당)에서 가로 스크롤 없이 이용 가능(WCAG 1.4.10). 124px 제목 등은 `clamp()`로 축소 |
| AC-145 | `prefers-color-scheme`과 무관하게 Quest는 다크 고정, Instrument는 시스템 설정을 따르며 두 모드 모두 토큰 대비 기준(CONCEPT §5.1, §10.2)을 충족 |

### 6.4 보안·프라이버시

| AC | 기준 |
|---|---|
| AC-150 | 전 공개 라우트에서 동일 출처 외 네트워크 요청 0건(폰트·이미지·스크립트 자체 호스팅). 컨셉 보드의 Google Fonts `<link>`를 승계하지 않는다 |
| AC-151 | 응답 헤더 CSP는 ADR-0007 §3.2(해시 기반, `_headers`)를 따르며 `'unsafe-inline'`·`'unsafe-eval'`이 없다 |
| AC-152 | 산출물 HTML에 인라인 `style=` 속성이 없다(`style-src 'self'`에서 차단됨 — 동적 값은 클래스·`data-*` 속성으로 표현). 불가피한 예외는 architect 승인 후 기록 |
| AC-153 | 쿠키를 설정하지 않으며, `localStorage`는 모션 설정 키 1개 외 사용하지 않는다 |
| AC-154 | `target="_blank"` 외부 링크는 `rel="noopener noreferrer"`를 가진다 |
| AC-155 | 보안 헤더(HSTS, nosniff, Referrer-Policy, Permissions-Policy, `frame-ancestors 'none'`)가 전 라우트에 적용된다(HP-006, SEC-05) |

### 6.5 분석

| AC | 기준 |
|---|---|
| AC-160 | Owner 결정(O-5) 전까지 Phase 1 산출물에 분석·추적 스크립트·픽셀·비콘이 0건이다 |

선택지(O-5)

| 안 | 내용 | 비용·리스크 | 되돌리기 |
|---|---|---|---|
| A. 없음 **(PM 권고)** | 지표는 Lighthouse lab 값만 | 방문 행동 데이터 없음 | — |
| B. Cloudflare Web Analytics | 쿠키 없는 클라이언트 비콘 | 외부 출처 스크립트 → CSP 예외·AC-150 수정 필요. 수집 항목·국외 이전 고지 요건 **확인 필요** | 쉬움 |
| C. 엣지 집계만(클라이언트 스크립트 없음) | Cloudflare 대시보드의 요청 집계 | 플랜별 제공 범위 **확인 필요**, D-003 이후 가능 | 쉬움 |

---

## 7. Out of scope / 후속

| 항목 | 후속 위치 |
|---|---|
| Contact 폼·Turnstile·알림(Turnstile은 외부 스크립트·iframe → CSP 예외 ADR 필요) | HP-105 |
| RSS·OG 이미지 자동 생성 고도화 | HP-104 |
| 라이브 WebGL 캐릭터·영상 루프 | HP-108 2단계, ADR-0010 |
| 영문판·언어 전환 UI | D-005 |
| 가입·로그인·대기자 명단(개인정보 수집 → 처리방침 SEC-15 선행) | Phase 2 (HP-E2) |
| 테마 선호 기억(재방문 시 `/cv` 자동 이동) — 정적 사이트에서 리다이렉트 깜박임·LCP 악화 우려 | Phase 1 이후 재검토 |
| `/cv` 인쇄(A4) 스타일 | 후속 P2 후보 |
| 헤드리스 CMS·웹 편집기 | 비범위(저장소 MDX 편집) |
| 방문 분석 | O-5 결정 시 |

---

## 8. Owner 결정 필요 항목

| ID | 질문 | PM 권고 | 가역성 | 막는 범위 |
|---|---|---|---|---|
| O-1 | 콘텐츠 원천·공개 범위·출시 최소 사례 수 (D-004) | 이력서 원본 → PM 구조화 초안, 사이드 퀘스트 ≥ 2건 | — | HP-103b, Phase 1 종료 |
| O-2 | 사이트 언어 (D-005) | 한국어 우선 + `locale` 구조만 준비 | 중 | 영문판 |
| O-3 | 빠른 보기 경로명: `/cv` / `/quick` / `/portfolio` | `/cv`(짧고 채용 맥락에서 의미 명확) | 쉬움(리다이렉트) | 없음 — 무응답 시 권고안 |
| O-4 | Phase 1의 New Game·Continue: (a) `/login` 준비 중 페이지 (b) 메뉴에서 숨김 (c) 대기자 명단 수집 | (a). (c)는 개인정보 수집 → 처리방침 선행 필요 | 쉬움 | HP-103a 메뉴 |
| O-5 | 분석 도구 (§6.5) | A. 없음 | 쉬움 | 없음 |
| O-6 | Contact: Phase 1은 링크만 / 폼(HP-105, Turnstile CSP 예외) | 링크만으로 오픈, 폼은 후속 | 쉬움 | HP-105 |
| O-7 | 중복 사례 페이지 canonical: `/quests/[slug]` / `/cv/work/[slug]` | `/quests/[slug]` | 쉬움 | 없음 — 무응답 시 권고안 |
| O-8 | "Build in public": `/party`에서 저장소·ADR·RUNLOG 링크 노출 (D-004-4) | 노출(현재 저장소 공개 여부 Owner 확인 필요) | 쉬움 | `/party` 일부 |
| O-9 | 프로필의 연차(Level)·지역(Base) 공개 | 승인 시에만 노출, 기본 비노출 | 쉬움 | 없음 |

**PM 제안(백로그 반영은 다음 PM 런)**: HP-103을 **103a**(라우트 골격·두 테마·콘텐츠 스키마·빌드 검증·`{{TBD}}` preview 콘텐츠 — HP-003·HP-012·HP-108 1단계 후 착수 가능, D-004 비의존) / **103b**(실콘텐츠 반영·production 공개 — D-004·D-003 대기)로 분리한다. AC-104가 미확정 콘텐츠의 production 공개를 막으므로 103a 선행의 리스크는 낮다.
