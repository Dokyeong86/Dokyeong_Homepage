# REVIEW-HP-103a — 공개 홈 골격 아키텍처·보안 게이트

- 리뷰어: Architect agent, 2026-12-13 (CLAUDE.md §3 step 4)
- 대상: `67139c1` feat(web): public home skeleton (HP-103a), 70 files
- 기준: ADR-[0006](../../adr/0006-server-boundary-no-rsc.md)·[0007](../../adr/0007-runtime-platform.md) §3·[0010](../../adr/0010-landing-3d-and-media.md)·[0011](../../adr/0011-monorepo-and-toolchain.md), [BASELINE v0.2](../../security/BASELINE.md) SEC-02·05·06·09·12·40~42, [RUN-03 제약](../briefs/RUN-03-constraints.md), [REVIEW-RUN03](REVIEW-RUN03-scaffold.md) D4·M2·m5, Dev 기록 [`docs/dev/HP-103a.md`](../../dev/HP-103a.md) §4 편차 D-1~D-9

## 1. 판정: **조건부 승인 (머지 가능)**

blocker 0건. major 2건(M1·M2)은 **웹 배포가 아직 연결되지 않았으므로**(deploy.yml에 웹 단계 없음, `CLOUDFLARE_DEPLOY_ENABLED` 비활성) 머지를 막지 않고, **HP-005 웹 배포 활성화의 선행 조건**으로 건다(RUN-03 C3-14 신설). minor는 HP-103b 또는 HP-006(재정의) 범위로 처리한다.

경로별 해시 CSP는 REVIEW-RUN03 D4(단일 `/*` 합집합)를 대체하는 올바른 방향이다. HP-006의 "설계" 부분을 이 커밋이 흡수했고, HP-006에는 **배포 환경 검증 + 기본 거부(M1)** 만 남는다(§5).

## 2. 검증에 쓴 근거 (2026-12-13)

| 확인 | 방법 | 결과 |
|---|---|---|
| 생성 `_headers` | `out/_headers`(preview 빌드 산출물) 규칙·줄 길이 확인 | 규칙 20개(`/*` + HTML 19개 경로, `/404`·`/_not-found` 포함), 최장 줄 1,178자. `/*`에 CSP 없음 |
| 규칙 적용 순서·해제(detach) | Cloudflare 문서 검색 결과(Workers [headers](https://developers.cloudflare.com/workers/static-assets/headers/), Pages [headers](https://developers.cloudflare.com/pages/configuration/headers/)) — 원문 직접 조회는 네트워크 정책으로 불가, 검색 요약 기준 | 같은 헤더를 여러 규칙이 설정하면 값이 결합된다. `! 헤더명`은 **파일 순서상 앞선 규칙이 붙인 값만** 제거(더 넓은 규칙 뒤에 둬야 함). 문서 예시는 `/*` CSP를 하위 규칙에서 해제. **해제와 재설정을 같은 규칙에서 할 때 단일 값이 되는지는 확인 필요** |
| HTML 경로 처리 | Workers [HTML handling](https://developers.cloudflare.com/workers/static-assets/routing/advanced/html-handling) 검색 요약 | 기본값 `auto-trailing-slash`: `/party` → `party.html` 200. `/party.html`·`/party/`는 정규 경로로 리다이렉트되는 것으로 파악(**확인 필요** — 특히 `quests.html`과 `quests/` 디렉터리가 공존하는 `/quests/`) |
| 404 응답의 헤더 | Workers [static-site-generation](https://developers.cloudflare.com/workers/static-assets/routing/static-site-generation/) 검색 요약 | `not_found_handling = "404-page"`는 가장 가까운 `404.html`을 404로 응답. `_headers` 매칭이 **요청 경로** 기준인지 `404.html` 기준인지는 문서에서 확인 못 함 — **확인 필요**. 요청 경로 기준이면 현재 미매칭 경로는 `/*`만 적용 → CSP는 meta 단독 |
| 신규 의존성 트리 | `pnpm-lock.yaml` | `yaml` 2.9.1·`@fontsource/*` 5.3.1 전이 의존성 0, `@axe-core/playwright` 4.14.1 → `axe-core` 4.14.1만(dev). 설치 스크립트 0(Dev 기록) |
| 이미지 메타데이터 | `out/assets/quest/*`에서 `Exif`·`GPS`·`<x:xmpmeta` 바이트 검색 | 0건(현재 산출물 기준, 자동 게이트는 없음 — m3) |
| 배포 경로 | `.github/workflows/deploy.yml` | `pnpm build`(L52)는 모드 미지정 → production. 웹 산출물 업로드 단계는 아직 없음 |

## 3. 지적 사항

심각도: blocker = 머지 불가 · major = 명시 시점 전 필수 · minor = 후속 백로그 · nit = 선택

| ID | 심각도 | 위치 | 지적 | 필요한 변경 | 근거 |
|---|---|---|---|---|---|
| M1 | **major (HP-005 웹 배포 전)** | `apps/web/scripts/headers.ts:152-160` | `/*`에 CSP가 없어 **어떤 경로 규칙에도 매칭되지 않는 응답**(미매칭 경로의 404, 대소문자 변형, `/icon.svg` 같은 비 HTML 문서)은 헤더 CSP 없이 나간다. HTML이면 meta CSP만 남는다 → SEC-05 "meta 단독 금지" 위반, `frame-ancestors` 부재(X-Frame-Options DENY로 완화). SVG를 직접 열면 CSP 없이 문서로 렌더된다. 기본 거부(default-deny)가 없다 | `/*`에 **404.html의 정책**(헤더 CSP, 404 해시 포함)을 두고, 각 경로 규칙은 `! Content-Security-Policy` 다음 줄에 자기 CSP를 설정. 단위 테스트: 모든 경로에서 CSP 정확히 1개, 미매칭 경로 = 404 정책. 실배포(또는 `wrangler dev`) 검증으로 "같은 규칙의 해제+재설정 = 단일 헤더"를 확인하고 ADR-0007 §5에 기록. 동작하지 않으면 HTML 응답에 한해 2순위(Worker 헤더 주입)로 전환 | SEC-05, ADR-0007 §3.2 (본 리뷰로 개정) |
| M2 | **major (HP-005 활성화 전)** | `.github/workflows/deploy.yml:51-52`, `apps/web/src/content/load.ts:24-28` | 모드는 환경 변수 하나(`DK_CONTENT_MODE=preview`)로 결정되고, postbuild 검사도 **같은 변수로 모드를 정하므로** preview로 잘못 빌드되면 검사는 preview 규칙으로 통과한다. 배포 단계에 독립 가드가 없어 실수 한 번(워크플로 env, `build:preview` 호출)으로 자리표시·draft·noindex 사이트가 공개된다 | 배포 job에 (a) 빌드 전 `DK_CONTENT_MODE`가 미설정 또는 `production`이 아니면 실패, (b) 빌드 후 **모드와 무관한 산출물 검사**: `out/`에 `data-preview-band`·`{{TBD`·`noindex`(색인 대상 경로) 0건, `robots.txt`에 `Disallow: /` 없음 — 하나라도 있으면 배포 중단. (c) preview 빌드의 `_headers` `/*`에 `X-Robots-Tag: noindex, nofollow` 추가(심층 방어). (d) preview 배포를 만들 경우 Cloudflare Access 뒤(SEC-12) | SEC-12, AC-104·109, ADR-0007 §3.4(신설), RUN-03 C3-14(신설) |
| m1 | minor (HP-103b 머지 조건) | `.github/workflows/ci.yml:47-50` | CI가 preview로 빌드·E2E하므로 **production 렌더 경로**(published만 `generateStaticParams`, 띠 없음, draft 경로 부재 검사)는 단위 테스트로만 덮인다 | 현 상태는 HP-103b까지 수용(§4 A6). HP-103b PR은 이 env를 **제거**해야 하며, CI가 production 빌드로 통과하기 전에는 HP-005를 활성화하지 않는다 | AC-062·109, 안정성 |
| m2 | minor | `apps/web/scripts/serve-static.ts:47-57` | 테스트 서버가 Cloudflare `html_handling`과 다르다: `/party.html`을 200으로 응답하며 헤더는 `/party.html` 경로로 매칭(CSP 헤더 없음), `/party/`는 404. E2E가 정규 경로만 방문하므로 비정규 경로·미매칭 경로의 헤더 동작이 검증되지 않는다 | `.html`·후행 `/` 요청을 정규 경로로 307 리다이렉트하도록 모사하고, E2E에 "비정규 경로 → 리다이렉트", "미매칭 경로 404 → 헤더 CSP 존재"(M1 후) 추가 | SEC-05, ADR-0007 §3.2 |
| m3 | minor | `apps/web/scripts/output-checks.ts:241-253` | 산출물 검사가 SEC-05·40의 정적 확인 일부를 E2E(방문한 경로만)에 맡긴다 | 빌드 검사 추가: (a) `on[a-z]+=` 이벤트 속성·`javascript:` URL 0건(CSP가 막아 기능이 조용히 깨지는 것을 빌드에서 차단), (b) `script[src]`·`link[href]`(stylesheet·preload·icon)·`img/source` 절대 URL 0건(canonical·OG 메타 제외), (c) `out/assets/**` 이미지에 EXIF·XMP·GPS 마커 0건(SEC-40) | SEC-05·40 |
| m4 | minor | `.github/workflows/ci.yml`(dependency-review) | 신규 의존성 라이선스가 OFL-1.1(폰트)·MPL-2.0(axe-core, dev)·ISC(yaml). REVIEW-RUN03 m5의 `allow-licenses` 전환 시 누락되면 CI가 막히거나, 반대로 거부 목록 방식에서는 무엇이든 통과한다 | m5 처리 시 허용 목록에 `OFL-1.1`, `ISC`, `MPL-2.0`(devDependency 한정 사유 주석) 포함 | SEC-02, REVIEW-RUN03 m5 |
| n1 | nit | `apps/web/scripts/headers.ts:152-160` | `/_next/static/*`에 장기 캐시 헤더 없음. `/_not-found` 규칙은 Next 내부 경로라 규칙 1개를 소모 | `/_next/static/*` → `Cache-Control: public, max-age=31536000, immutable`(규칙 +1). `_not-found.html`은 postbuild에서 제거하거나 규칙 생략 검토 | 성능, 규칙 한도 |
| n2 | nit | `.github/workflows/deploy.yml:51-52` | 루트 `pnpm build`가 웹 production 빌드 실패로 gateway 배포까지 막는다(Dev §5-1) | HP-005에서 웹·gateway 빌드·배포 단계 분리 | 안정성 |

## 4. 수용한 편차 (Dev 기록 §4 · 문서 반영 완료)

| # | 편차 | 판정 | 근거 | 반영 |
|---|---|---|---|---|
| A1 | D-1 경로별 CSP 규칙 + 같은 정책의 `<meta http-equiv>` 주입 | **조건부 수용(M1 필수)** — REVIEW-RUN03 D4 대체 | 20페이지 합집합은 2,000자 한도 초과 → 분리 불가피. 경로마다 자기 해시만 허용하므로 D4보다 엄격. **meta 중복은 안전**: 헤더와 meta가 모두 강제되어 실효 정책은 교집합인데, meta는 헤더에서 헤더 전용 지시어(`frame-ancestors`·`upgrade-insecure-requests`)만 뺀 같은 정책이라 교집합 = 헤더 정책. 같은 HTML로 같은 단계에서 계산되어 불일치 위험 없음. **유지 결정**: `_headers`가 적용되지 않는 환경(로컬·다른 호스팅·규칙 누락)의 안전망. 단 meta는 보조이며 M1 후에도 모든 HTML 응답에 헤더 CSP 필수 | ADR-0007 §3.2 개정 |
| A2 | D-2 MDX 대신 YAML, 본문 `body: string[]` 일반 텍스트 | 수용 | MDX는 콘텐츠를 **빌드 타임에 JS로 컴파일·실행**(콘텐츠 = 코드)하고 컴파일러 트리가 크다. YAML + 일반 텍스트는 실행 표면 0, 출력은 React 이스케이프. `yaml` 기본 스키마는 사용자 정의 태그·코드 실행 없음. MDX 도입은 ADR 개정(허용 컴포넌트 목록 = AC-105, 컴파일러 의존성 검토)으로만. ROADMAP·HP-102의 "MDX" 표기는 PM이 정정 필요 | ADR-0007 §3.1 주석 |
| A3 | 의존성 없는 수제 검증기(`validate.ts`) | 수용 | 입력이 저장소 내 1st-party 빌드 타임 콘텐츠(SEC-06의 "외부 입력" 아님). 오류 메시지(파일·경로·기대·실제)가 AC-101 요구에 맞음. Phase 2 BFF에서 Zod(ADR-0011 §4.1) 도입 시 이전 여부 재검토 | — |
| A4 | `yaml` 2.9.1, `@fontsource/barlow-condensed` 5.3.1, `@fontsource-variable/jetbrains-mono` 5.3.1, `@axe-core/playwright` 4.14.1(dev) | 수용 | 모두 1.x 이상, 전이 의존성 0(axe만 `axe-core` 1개), 설치 스크립트 0, `minimumReleaseAge` 충족. 폰트는 CSS·woff2 파일만(런타임 JS 0, self-host로 SEC-40 충족). MPL-2.0은 dev 전용·무수정 사용 | ADR-0011 §4.1 |
| A5 | D-5 `next/link` 대신 `<a>`, `@next/next/no-html-link-for-pages` 끔 | 수용 | 정적 export의 문서 간 이동, RSC `.txt` 프리페치 요청 제거, JS 꺼도 동일 동작. 규칙 해제는 `apps/web/**` 블록에 한정(`eslint.config.js:51-54`)하고 사유 주석 있음. AC-107 내부 링크 검사가 깨진 링크를 대신 잡는다. 클라이언트 전환이 필요해지면 규칙 재활성 + Link 교체 | ADR-0011 §4.1 |
| A6 | CI build를 preview 모드로 | 조건부 수용(m1) | 실콘텐츠(D-004) 전 production 빌드는 의도적으로 실패. 정보성 `content:check` 단계로 production 상태 노출, 필수 체크 이름 불변 | RUN-03 C3-14 |
| A7 | `SITE_URL` 기본값 `https://dokyeong.invalid`(RFC 2606) | 수용 | 도메인 미결(D-003). 해석되지 않는 도메인이라 외부 요청 위험 없음. HP-005에서 `DK_SITE_URL` 필수화 검토 | — |

Pretendard(Dev §5-2): 신규 패키지(`@fontsource-variable/pretendard`, 2026-12-06 생성)는 보류에 동의. 도입 시 권고는 공식 릴리스의 서브셋 woff2를 **SHA-256 체크섬 검증 후 저장소에 벤더링**(OFL-1.1, 출처 기록)하는 방식 — 97.7 MB 패키지 전체 의존은 불필요. Design·Owner 결정.

## 5. 백로그 반영 요청 (PM)

1. **HP-006 재정의**: "경로별 분리"는 HP-103a로 완료. 남은 범위 = M1(기본 거부 `/*` + 해제 규칙) + m2 + Cloudflare 실환경 검증 3건(해제+재설정 단일 값, 404 응답의 헤더 매칭 기준, `.html`·후행 `/` 리다이렉트). HP-005와 같은 배포 PoC에서 수행.
2. HP-005 선행 조건에 M2·m1·n2 추가(RUN-03 C3-14).
3. HP-103b 수용 기준에 "CI build의 `DK_CONTENT_MODE: preview` 제거 + production 빌드 통과" 추가.
4. m3·m4는 Phase 1 종료 전 minor 백로그.
5. ROADMAP·HP-102의 "MDX 콘텐츠" 표기 정정(A2).

## 6. 체크리스트 요약 (architect.md)

| 항목 | 결과 |
|---|---|
| 1. 서비스 경계 | 적합 — 정적 export만, 서버 코드·DB 접근·`"use server"` 0건, 클라이언트 컴포넌트에는 표시용 데이터만 전달 |
| 2. 계약 호환성 | 해당 없음(Phase 1 정적) |
| 3. 보안 통제 | SEC-05 경로별 해시 CSP·정적 헤더 충족, 미매칭 경로 기본 거부 미흡(M1). SEC-40 외부 출처 0(E2E), 정적 검사 보강(m3). SEC-41 라벨링 AC-111 검사. SEC-42 유지. 배포 모드 가드 부재(M2) |
| 4. 관측성 | 정적 사이트, 분석·로그 없음 — Phase 1 범위에서 해당 없음 |
| 5. 신규 의존성 성숙도 | 4건 모두 1.x 이상·유지보수 활발·전이 의존성 최소(A4) |
