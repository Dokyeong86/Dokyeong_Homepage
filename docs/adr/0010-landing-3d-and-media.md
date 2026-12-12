# ADR-0010 공개 홈 3D·미디어: Phase 1은 사전 렌더 정적 이미지, 라이브 WebGL은 예산 조건부 후속 옵션

- 상태: **Accepted** — §1 결정 1~5(Owner 결정 D-011 "두 세계" + CONCEPT §10.3 Architect 조건 반영 필수, D-012 이미지 원천) / **Proposed** — §3 성능 예산 수치, §4 파이프라인 세부, §5 라이브 WebGL(채택 시 이 ADR 개정 필요)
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

## 3. 성능·미디어 예산 (Proposed — Phase 1 측정 후 확정)

| 항목 | 초기 목표 | 측정 조건 |
|---|---|---|
| LCP | ≤ 2.5초 | Lighthouse 모바일 기본 스로틀링 + 실사용자 p75(측정 수단 확정 후) |
| CLS / INP | ≤ 0.1 / ≤ 200 ms | 동일 |
| Lighthouse Performance·Accessibility | ≥ 90 / ≥ 90 | 모바일 |
| 키 아트(LCP 이미지) | AVIF ≤ 250 KB, WebP ≤ 400 KB(최대 제공 폭 기준) | HP-107 AC3과 정합 |
| 캐릭터 초상 | 각 ≤ 150 KB(WebP), 지연 로드 | HP-107 AC3 |
| 반응형 폭 | 640 / 960 / 1280 / 1920 / 2560 px (키 아트), 256 / 512 / 1024 px (초상) | |
| 랜딩 초기 JS | ≤ 150 KB(gzip) — Next.js 기본 런타임 포함 실측 후 조정 | |
| 키 아트 로딩 | `fetchpriority="high"`, 명시적 `width`/`height`, 프리로드 | |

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
