# ADR-0010 공개 홈 3D·미디어: Phase 1은 사전 렌더 정적 이미지, 라이브 WebGL은 예산 조건부 후속 옵션

- 상태: **Accepted** — §1 결정 1~5(Owner 결정 D-011 "두 세계" + CONCEPT §10.3 Architect 조건 반영 필수, D-012 이미지 원천) / **Proposed** — §3 성능 예산 수치(개정 1: 2026-12-14 HP-108 실측 반영), §4 파이프라인 세부, §5 라이브 WebGL(채택 시 이 ADR 개정 필요)
- 일자: 2026-12-12
- 결정자: Owner (Architect 초안, PM·Design 리뷰)
- 관련 Duet: D-011(시네마틱 비즈니스 RPG 공개 홈 / Instrument 앱), D-012(3D 해달·3D 동물 에이전트·「별이 빛나는 밤」 오마주 자체 생성), D-014(캐릭터 세부 — 가역, 미결이지만 이 ADR을 막지 않음)
- 관련: [CONCEPT §10](../design/CONCEPT.md), ADR-[0007 §3](0007-runtime-platform.md), BACKLOG HP-103·HP-107·HP-108·HP-109, BASELINE SEC-05·SEC-40·SEC-41

## 1. 결론

| # | 결정 | 상태 |
|---|---|---|
| 1 | **게임 엔진 미사용**. 공개 홈은 HTML/CSS 중심 + 점진적 향상(콘텐츠는 서버 생성 HTML 텍스트) | Accepted (CONCEPT §10.3) |
| 2 | **Phase 1의 3D 캐릭터·키 아트는 사전 렌더 정적 이미지**: 3D 캐릭터는 three.js로 **오프라인 렌더**(headless Chromium, 저장소 내 스크립트), 키 아트는 코드 기반 자체 생성. 웹에는 AVIF/WebP 정적 파일만 배포 | Accepted (D-012 + §10.3 "WebGL·3D 라이브러리 도입은 ADR 필요" → 런타임 미도입) |
| 3 | **외부 CDN·제3자 런타임 금지**. 폰트·이미지·스크립트 모두 동일 출처 self-host | Accepted (§10.3, SEC-05) |
| 4 | 이미지는 **AVIF 우선 + WebP 대체**, 반응형 크기(`<picture>` + `srcset`/`sizes`), 키 아트 우선 로드, 나머지 지연 로드. 영상은 무음 + 포스터 필수 | Accepted (§10.3) |
| 5 | 목표: **LCP ≤ 2.5초, Lighthouse ≥ 90** — Phase 1에서 측정으로 확인 | Accepted (§10.3, ROADMAP Phase 1 종료 기준) |
| 6 | 라이브 WebGL은 **후속 선택지**로만 유지(§5 조건·예산 충족 + 이 ADR 개정) | Proposed |

## 2. 선택지 비교

| 기준 | **A. 사전 렌더 정적 이미지(채택)** | B. 라이브 WebGL(three.js self-host, 지연 로드) | C. 게임 엔진(Unity WebGL·Godot 등) |
|---|---|---|---|
| 보안·CSP | `img-src 'self'`만. 추가 스크립트 없음 | 스크립트 청크 추가. 압축 디코더(Draco·Basis) 사용 시 `'wasm-unsafe-eval'` 필요 | 대형 런타임·WASM, CSP 완화 필요 가능성 큼 |
| LCP·번들 | 키 아트 이미지 1장이 LCP — 최적화 용이 | LCP와 분리해도 JS·GPU 비용, 저사양 기기 부담 | 수~수십 MB, 목표 불가 |
| 접근성 | 정적 이미지 + 대체 텍스트, reduced-motion 자연 충족 | 대체 포스터·reduced-motion 분기 필요 | 어려움 |
| 공급망 | 런타임 0, 렌더 도구는 개발 의존성 | three.js 0.187.0(MIT, 단일 패키지) 런타임 의존성 | 대형 벤더 런타임 |
| 표현력 | 미세 모션은 CSS(호흡·반짝임) | 인터랙티브 회전·조명 | 최상 |
| 되돌리기 | B로 확장 시 같은 3D 장면 소스 재사용 | — | — |

## 3. 성능·미디어 예산 (Proposed — **개정 1, 2026-12-14**: HP-108 실측 반영, Design 안 검토 결과)

> 근거: [PERF-HP-108-2026-12-14](../design/reviews/PERF-HP-108-2026-12-14.md)(Design 실측 — preview 빌드, slow4g에서 LCP 5.2~6.0초 실패, 주원인 웹폰트 384.9 KB/15개, 폰트 차단 시 1.8~3.0초). Design 예산안 §6을 아래와 같이 채택·보완했다. **Design과 이견 없음**(보완 항목은 "Architect 보완"으로 표기).

### 3.1 예산
| 항목 | 목표 | 측정 조건(게이트 정의) | 상태 |
|---|---|---|---|
| LCP | **≤ 2.5초**(유지) | **저장소 게이트**: `slow4g` 적용형 스로틀링(RTT 562.5 ms·하향 1,474.56 kbps·상향 675 kbps·CPU 4×), 390×844·DPR 1.75·터치, 캐시 없음, **5회 중앙값**. 데스크톱 1440(DPR 1·2)은 기록만(게이트 아님). 배포 후 실사용자 p75·Lighthouse는 참고 기록 | 채택(Design §6) |
| CLS | ≤ 0.1(유지) | 위 조건, **production 빌드 기준**. production 빌드가 가능해지기 전(HP-103b 이전)에는 preview 띠 요소를 레이아웃 이동 집계에서 제외한 값으로 판정(Architect 보완 — preview 전용 요소로 게이트가 영구 실패하는 것 방지) | 채택 + 보완 |
| INP | ≤ 200 ms | 상호작용 시나리오(메뉴 열기·빠른 보기 전환) 정의 후 측정 — HP-103b 완료 전까지 미판정 | 유지 |
| Lighthouse Performance·Accessibility | ≥ 90 / ≥ 90 | **게이트 아님** — 배포 후 참고 기록(§3.2 결정) | 개정 |
| **첫 화면 폰트(신설)** | **≤ 150 KiB, 파일 ≤ 6개**(전송량 정의는 아래 표 밑 "전송량 측정 정의") | LCP와 같은 조건에서 첫 화면 렌더까지 요청된 `woff2` 합 | 채택(Design §6) |
| 폰트 로딩 규칙(신설, Architect 보완) | 자체 호스팅만(CSP `font-src 'self'` 유지), 첫 화면 서브셋만 `preload`, 장식 서체는 `font-display: optional` 또는 메트릭 보정 `@font-face`(`size-adjust` 등)로 교체 시 레이아웃 이동 억제 | 코드 리뷰 + CLS 게이트 | 신설 |
| 키 아트(LCP 이미지) | **안 A 채택**: 최대 제공 폭 **1920w**(2560w 제거), **AVIF ≤ 300 KB, WebP ≤ 400 KB**(최대 제공 폭 파일 기준) | 산출물 파일 크기 검사(빌드 시) | 채택(Design 권고안) — 조건: Design의 1440·DPR 2 비교 캡처(1920w vs 2560w)에서 화질 저하가 수용 가능할 것. 불가 판정 시 안 B(2560w 유지, DPR별 예산: DPR 1·모바일 ≤ 250, DPR ≥ 2 데스크톱 ≤ 450 KB)로 전환 |
| 캐릭터 초상 | 각 ≤ 150 KB(WebP), 첫 화면 밖은 지연 로드. 첫 화면 해달은 eager(REVIEW-HP-103a F-10) | 파일 크기 검사 | 유지 |
| 반응형 폭 | **실제 세트로 갱신**: 키 아트 와이드 640 / 960 / 1440 / 1920, 세로 720 / 1080, 초상 600 / 1200 | HP-018 v1.1 산출물(PROVENANCE §7) | 채택(Design §6) |
| 초기 JS | **"첫 방문 전송 JS" ≤ 150 KiB**(2026-12-14 HP-035 측정 142.5 KiB) | LCP와 같은 측정에서 `script` 전송량 합. postbuild 보고(참조 스크립트 gzip 합)는 참고값으로 표기 | 채택(Design §6) |
| 키 아트 로딩 | `fetchpriority="high"`, 명시적 `width`/`height`, **미디어별 `<link rel="preload" as="image" imagesrcset imagesizes media>` 각 1개** | 빌드 산출물 HTML 검사 | 유지(프리로드 누락 → HP-035 P3) |

**전송량 측정 정의(2026-12-14 확정, HP-035 확인 요청 ②)**: 단위는 **KiB(1,024 바이트)**. 값은 CDP `Network.loadingFinished.encodedDataLength`의 합 = **압축 후 본문 + HTTP 응답 헤더 포함**(실제 회선 전송량에 가깝고 보수적). 대상은 LCP와 같은 측정에서 첫 화면 렌더까지 요청된 해당 유형(JS = `script`, 폰트 = `woff2`) 응답. 이미지 파일 예산(키 아트·초상)은 **파일 크기**(헤더 없음) 기준으로 별도 — 두 정의를 섞지 않는다. 로컬 측정은 gzip, 실제 엣지는 brotli라 배포 후 값은 더 작을 것으로 예상(보수적).

판정 원칙: 예산 값은 이 표가 단일 원천이며, 게이트 스크립트는 수치를 **하나의 설정 파일**(`apps/web/perf-budget.json` — Dev가 생성)에서 읽는다. 이 표를 바꾸면 그 파일도 같은 MR에서 바꾼다.

### 3.2 성능 게이트 도구 — **Playwright 기반 측정 유지, Lighthouse 미도입**
| 기준 | **A. Playwright 측정 스크립트(채택)** | B. Lighthouse(devDependency) |
|---|---|---|
| 의존성·공급망(SEC-09) | 추가 0 — e2e에 이미 쓰는 Playwright·Chromium 재사용 | 새 패키지와 큰 전이 트리(사유·유지보수 기록, 3일 규칙, 라이선스 검사 대상 증가) |
| 측정 정의 | 적용형 스로틀링 — 실제 네트워크 대기·대역을 재현, 보수적 | 기본은 시뮬레이션(Lantern) — 빠르지만 추정치, 적용형과 수치 차이(**확인 필요**) |
| CI 시간(D-022) | 게이트 조건 1개 × 5회 ≈ 수십 초(slow4g에서 회당 약 6초 + 기동) — 기존 `e2e:web` job에 포함 | 회당 수십 초 + 별도 job 기동 — 월 400분 예산에 부담 |
| 얻는 것 | 예산 항목(LCP·CLS·전송량·폰트·JS)을 직접 측정 | 점수·진단 보고서(편리) |

결정: **A**. 게이트는 `e2e:web` job 안에서 **게이트 조건 1개(390·DPR 1.75·slow4g, 5회)**만 실행한다(웹 경로 변경 MR·main). 데스크톱·DPR 3 등 전체 매트릭스는 로컬·수동 실행(`check-local.sh` 영역 또는 수동 job). Lighthouse 점수는 배포 후 Owner가 PageSpeed Insights 등 외부 도구로 참고 기록(저장소 의존성 없음, `npx` 런타임 해석 금지 — SEC-09). 측정 도구는 Design 도구(`docs/design/system/tools/lcp/`)를 Dev가 `apps/web/perf/`(또는 `scripts/perf/`)로 옮겨 테스트를 붙인다(HP-035).

**재검토 트리거**: (1) 게이트 측정의 회차 편차가 커서(중앙값 ±15% 초과) 판정이 흔들릴 때, (2) 배포 후 Lighthouse·실사용자 지표가 게이트와 반대 판정을 반복할 때.

**LCP 여유가 작은 현재 상태(2026-12-14 HP-035: 중앙값 2.35초, 여유 약 150 ms) 처리 — 결정: 지금 예산·조건을 바꾸지 않고 첫 GitLab 실측 후 판단.** 이유: 편차의 크기를 아직 모르고, 미리 예산을 완화하는 것은 근거 없는 후퇴다. 지금 할 일: 결과 JSON에 **5회 개별값·runner CPU 모델·코어 수·측정 시각**을 기록(재검토 근거). 첫 10회 MR·main 파이프라인에서 (a) 편차가 ±15% 이내면 현행 유지, (b) 넘으면 **예산 완화가 아니라 CPU 보정**(측정 시작 전 고정 CPU 벤치마크를 돌려 `cpuSlowdown`을 보정해 기준 기기 성능에 맞춤)으로 대응하고 이 절을 개정한다. 게이트 실패를 재시도로 통과시키는 규칙(자동 재실행)은 두지 않는다(CLAUDE.md §4 취지).

## 4. 에셋 파이프라인 (Proposed)

| 단계 | 규칙 |
|---|---|
| 렌더 소스 | `tools/render/quest/`(pnpm workspace 멤버). three.js·렌더 스크립트는 **이 패키지의 devDependencies에만** 존재, `apps/web` 프로덕션 번들에 three.js 0건(빌드 산출물 검사) |
| 렌더 실행 | headless Chromium은 기존 `@playwright/test`의 브라우저를 재사용(별도 puppeteer 등 추가 금지). 시드 고정, 외부 텍스처·참조 이미지 입력 0건 |
| 마스터 | 무손실 PNG를 `docs/design/assets/quest/`에 보관(Design 소유). 저장소 비대화 시(합계 50 MB 초과) Git LFS 검토 |
| 웹 파생본 | AVIF/WebP 인코딩은 오프라인 단계에서 수행해 `apps/web/public/` 하위에 커밋(웹 빌드가 네이티브 인코더에 의존하지 않도록). Next.js 이미지 최적화 서버 기능은 정적 export에서 쓰지 않음(`images.unoptimized` 또는 자체 `<picture>` 컴포넌트) |
| 메타데이터 | 배포 이미지에서 EXIF·GPS 등 불필요 메타데이터 제거. 출처 정보는 PROVENANCE.md(HP-109)가 원천 |
| 인코더 의존성 | 네이티브 바이너리·설치 스크립트가 필요한 패키지는 pnpm 설치 스크립트 차단 정책(ADR-0011)과 충돌 여부 확인 후 PR에 사유 기록 |

## 5. 라이브 WebGL 도입 조건 (후속 — 채택 시 이 ADR 개정)
1. Phase 1 정적 버전의 LCP·Lighthouse 실측치가 목표를 여유 있게 충족(예산 여유가 있을 때만)
2. three.js는 **self-host 번들**(npm 패키지, 동일 출처), LCP 이후 `requestIdleCallback`/상호작용 시 **동적 import**
3. 다음 중 하나라도 해당하면 로드하지 않고 정적 이미지 유지: `prefers-reduced-motion: reduce`, `Save-Data`, WebGL2 미지원, 저사양 신호(`deviceMemory` 등 — 가용 브라우저 한정)
4. 3D 청크 예산 ≤ 200 KB(gzip, three.js 트리 셰이킹 후 — 실측 필요), 모델(glTF/GLB) 캐릭터당 ≤ 1 MB
5. CSP는 `script-src 'self'` 유지, `'unsafe-eval'` 금지. 압축 디코더(WASM) 사용 시 `'wasm-unsafe-eval'` 추가는 별도 승인
6. 포스터 이미지가 항상 먼저 표시되고, WebGL 실패 시 포스터 유지(오류 표시 없음)

## 6. 출처 표기·생성 에셋 라벨링 (SEC-41)
- 에이전트 캐릭터 화면 라벨: "AI 에이전트 캐릭터"(D-012). Owner 해달 캐릭터는 "Owner를 상징하는 가상 캐릭터" 취지 표기(문구는 Design).
- 키 아트 표기: "반 고흐 「별이 빛나는 밤」(1889) 오마주 — 자체 생성 이미지". 원작 퍼블릭 도메인 판단은 단정하지 않음(사진 복제본 권리는 법역별 상이 — 확인 필요). 원작 복제 사진·미술관 이미지 미사용.
- 실존 인물·기존 상업 캐릭터·실존 기업 로고와 닮지 않게(CONCEPT §10.2).

## 7. 확인 필요 사항
- Next.js 16.x 정적 export에서 `<picture>` + AVIF/WebP 대체 패턴과 프리로드 힌트 생성 방식
- three.js 0.187.0 최소 트리 셰이킹 크기 실측
- 오프라인 렌더 결과의 GPU/드라이버별 픽셀 차이 허용치(HP-107 AC2)
- 생성·렌더 이미지의 IPTC DigitalSourceType·C2PA 등 기계 판독 출처 메타데이터 적용 여부(선택)

## 출처 (2026-12-12 조회)
- three 0.187.0(MIT, 2026-10-30 게시): registry.npmjs.org

## 이력
| 일자 | 내용 |
|---|---|
| 2026-12-14 | §3 개정 1(Architect, HP-108·HP-035): LCP 게이트 조건 = slow4g 적용형·390 DPR 1.75·5회 중앙값, 첫 화면 폰트 예산 신설(≤ 150 KB·≤ 6개) + 로딩 규칙, 키 아트 안 A(1920w·AVIF ≤ 300 KB, Design 화질 확인 조건부), 반응형 폭 실제 세트, 초기 JS = 첫 방문 전송 JS, CLS는 production 기준(그 전에는 preview 띠 제외), Lighthouse는 참고, 게이트 도구 = Playwright(§3.2). 상태 변경 없음(Proposed) |
| 2026-12-14 | HP-035 확인 반영(Architect): 전송량 정의(KiB, CDP encodedDataLength = 압축 본문 + 헤더, 이미지 예산은 파일 크기), LCP 여유 150 ms는 첫 GitLab 실측 후 판단·CPU 보정 원칙 |
