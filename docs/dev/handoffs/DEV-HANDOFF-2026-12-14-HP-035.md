# DEV-HANDOFF 2026-12-14 — HP-035 공개 홈 성능 (P1~P6)

- 근거: ADR-0010 §3 개정 1, PERF-HP-108-2026-12-14, FONT-LOADING.md(v1.3.0, A1~A6), KEYART-1920-QUALITY-2026-12-14, BACKLOG HP-035
- 브랜치: `dev/hp-035-home-perf` (기준: PO 브랜치 b8ddea3, HP-016 포함). HP-034와 겹치는 파일은 `.gitlab-ci.yml`·`scripts/check-local.sh`뿐이며, 수정한 부분(hunk)이 서로 다르다.
- 실행 위치: 클라우드 Claude Code 세션, preview 빌드(production 빌드는 콘텐츠 자리표시 때문에 아직 불가)

## 결론

게이트 조건(slow4g · 390×844 · DPR 1.75 · 캐시 없음 · 5회 중앙값)에서 결과는 다음과 같다.

| 지표 | 이전 | 이후 | 예산 |
|---|---|---|---|
| LCP | 5.22초 | **2.35초** | 2.5초 이하 |
| CLS | 0.341 | **0.0006** | 0.1 이하 |
| 첫 화면 폰트 | 384.9 KB(15개) | **99.2 KiB(4개)** | 150 KiB·6개 이하 |

- 게이트를 `e2e:web`에 넣었고 로컬 check-local all이 통과했다(2분 42초).
- LCP 여유는 약 150 ms다. CI runner의 성능 편차에 따라 판정이 흔들릴 수 있다(아래 "위험").
- Design·Architect 확인이 필요한 결정은 2건이다: P4 해달 우선순위, 대체 폰트 스택 순서.

## 측정 (같은 측정 도구, 5회 중앙값)

| 조건 | 기준선(b8ddea3) | P3·P5만 | + P1·P2(폰트) | **최종(+P4)** | 비고 |
|---|---|---|---|---|---|
| 390 · DPR 1.75 · slow4g (**게이트**) | 5.22초 / CLS 0.341 | 5.31초 | 3.52초 / CLS 0.001 | **2.35초** / CLS 0.0006 | LCP 요소: 해달 600w |
| 390 · DPR 3 · slow4g | — | — | — | 2.36초 | 기록만 |
| 1440 · DPR 1 · slow4g | 5.52초 | 5.52초 | 3.59초 | 2.34초 | 기록만 |
| 1440 · DPR 2 · slow4g | (5.95초, PERF-HP-108) | — | — | **2.59초** | 기록만(게이트 아님). 해달 1200w가 LCP |
| 1440 · DPR 1 · desktop 회선 | (0.78초) | — | — | 0.34초 | 기록만 |

| 전송량(게이트 조건) | 기준선 | 최종 |
|---|---|---|
| 전체 | 697.0 KB(요청 27개) | 약 407 KB(요청 15개) |
| 폰트 | 384.9 KB | 99.2 KiB(`/fonts/` 4개, 안전망 요청 0) |
| JS | 136.2 KB | 142.5 KiB* |
| 키 아트 | 130.1 KB(세로 720w) | 동일 |

\* 측정 도구가 바뀐 영향이다. Design 도구는 보안 헤더 없이 gzip만 붙였다. 새 게이트는 `serve-static.ts`(생성된 `_headers` 적용 + 이번에 추가한 gzip)를 쓰고, CDP `encodedDataLength`에는 응답 헤더 크기가 포함된다. JS 코드 자체는 바뀌지 않았다.

- 표의 기준선·중간값은 Design 도구(`measure.cjs`)로, 최종값은 새 게이트(`perf/`)로 측정했다. 측정 정의는 같다.
- 최종 matrix는 `pnpm --filter @dokyeong/web perf:matrix`로 얻었다.
- 키 아트 로드 완료 시각은 게이트 조건에서 약 3.5초다. LCP(해달) 이후다.

## 항목별 구현

| # | 내용 | 파일 |
|---|---|---|
| P1 | 첫 화면 폰트 4개, 96.7 KB(Design 시험 106.9 KB): F1 `dk-sans-site`(Pretendard 1.3.9, 사이트 글자 416자 + ASCII, wght 400–700) 54.9 KB, F2 `dk-display-700` 9.3 KB, F3 `dk-display-600` 9.3 KB, F4 `dk-mono`(wght 400–500) 23.2 KB. 파일 이름에 내용 해시를 넣었다. `/fonts/*`는 1년 immutable 캐시 | `apps/web/scripts/fonts/*`, `public/fonts/*`, `src/fonts/site/*` |
| P1 라이선스 | Pretendard RFN: name 테이블 1·3·4·6·16·17·25와 fvar 인스턴스 이름을 "DK Sans Site"/"DKSansSite"로 바꿨다. 저작권(0)·상표(7)·라이선스(13·14) 문구는 원문 유지. 바꾸지 못한 이름이 남으면 생성 스크립트가 실패한다. OFL 원문 3개는 `/fonts/LICENSE-*.txt`로 배포. `/credits` 문구 갱신 | `subset.py` `rename()`, credits |
| P2 | §3 방식: F1 swap + preload + 메트릭 보정 대체(`DK Sans Site Fallback`: local 한글 폰트, size-adjust 93.94%, ascent 101.36%, descent 25.68%), F2 swap + preload, F3·F4 optional. 타이틀 높이 고정은 CLS 0.0006으로 필요하지 않아 넣지 않았다(아래 확인 필요) | `faces.css`(생성), `stack.css`, `preload.ts`, layout |
| P3 | 키 아트 AVIF preload를 미디어별로 1개씩 넣었다(세로 `(orientation: portrait) and (max-width: 1023px)`, 와이드는 그 정확한 여집합 `not all and …`). imagesrcset·imagesizes·fetchpriority=high 포함 | `Picture.tsx` `KeyArt`(React `preload`) |
| P4 | 해달 초상 `fetchpriority` low → **high**(eager 유지). 게이트 LCP 3.52초 → 2.35초 | `Picture.tsx` |
| P5 | `assets.yaml` 키 아트 와이드 widths에서 2560을 뺐다. 2560w 파일은 `docs/design/assets/quest/web`에 그대로 두고(HP-018 마스터 결정 대기), 웹 출력에서만 제외(prebuild가 목록에 있는 파일만 복사). `<img width/height>`는 원본 2560×1440 비율 그대로 | `content/assets.yaml` |
| P6 | `apps/web/perf-budget.json`(예산 단일 원천) 외 아래 항목 | 아래 |

P6 세부:

- `perf/`
  - `budget.ts`: 검증, 중앙값, CLS 분리, A1·A2 판정
  - `measure.ts`: Design 도구 이식, Playwright·Chromium 재사용, 새 의존성 0
  - `static-checks.ts`: 빌드 시 검사
  - `cli.ts`: 전체 matrix
- 게이트 `e2e/perf.spec.ts`
  - Playwright 프로젝트 `perf`로 분리했다. 기능 e2e(`--project=chrome`)가 끝난 뒤 `test:perf`로 단독 실행한다(약 37초).
  - CI `e2e:web`과 check-local web 영역에 추가했다.
- postbuild
  - FONT-LOADING A3: 사이트 글자가 F1 목록에 없으면 실패
  - 키 아트 폭 1920 이하, AVIF 300 KiB 이하, WebP 400 KiB 이하, 초상 WebP 150 KiB 이하
  - 타이틀 `<head>`: 이미지 preload 2개(서로 다른 media, AVIF, high), 폰트 preload 1~2개(`/fonts/`, crossorigin)
- CLS의 preview 띠 제외: layout-shift 항목의 source 중 하나라도 `[data-preview-band]` 안에 있으면 `clsExcluded`로 따로 보고하고 판정에서 뺀다(ADR-0010 §3.1 보완). 현재 제외되는 값은 0~0.002다.
- `serve-static.ts`가 텍스트 형식에 gzip을 적용한다(Cloudflare 엣지 압축 근사. 실제 brotli는 더 작으므로 보수적).

## FONT-LOADING 수용 기준

| # | 결과 | 근거 |
|---|---|---|
| A1 | 충족: 390·1440 모두 woff2 4개, 99.2 KiB | `e2e/perf.spec.ts` 폰트 테스트 2건, `public-home.spec.ts` 폰트 테스트 |
| A2 | 충족: 안전망 동적 서브셋 요청 0 | 같은 테스트(`/fonts/` 밖 요청은 위반) |
| A3 | 충족: postbuild에서 검사. 실제로 `/credits` 문구에 "굵"이 추가되자 빌드가 실패했고 재생성 후 통과했다 | `glyphIssues`, 단위 테스트 |
| A4 | 부분: preview 빌드 기준 CLS 0.0006(띠 제외 0~0.002). production 빌드 값은 **확인 필요**(HP-103b 이후) | 게이트 |
| A5 | **Design 확인 필요**: 전후 캡처 비교(한글 400·600·700, 라틴 제목, HUD 숫자) | — |
| A6 | 충족: `bash apps/web/scripts/fonts/build-subsets.sh` 한 번(약 14초). 같은 입력이면 byte 단위로 같은 결과(2회 해시 일치 확인) | 아래 의존성 |

## 새 의존성 (CLAUDE.md §4 — 개발 도구 전용, 런타임·CI 미사용)

| 도구 | 버전·게시일 | 라이선스 | 사유 | 대안 | 유지보수 |
|---|---|---|---|---|---|
| fonttools | 4.69.1 (2026-11-25, 3일 경과) | MIT | 서브셋·축 제한(varLib.instancer)·name 테이블 수정을 한 도구로 처리 | glyphhanger(내부적으로 fonttools 사용, Node 래퍼 추가), subset-font(npm, harfbuzz wasm — 축 제한·name 수정 불가) | 활발(월 단위 릴리스) |
| brotli | 1.2.1 (2026-10-22) | MIT | woff2 압축(fonttools가 요구) | brotlicffi | Google 유지 |

- 고정 방식: `apps/web/scripts/fonts/requirements.txt`에 PyPI 산출물 전체의 sha256을 적었다.
- 설치는 `pip --require-hashes --no-deps --only-binary=:all:`이며 임시 venv에 설치한다.
- 원본 Pretendard는 npm tarball을 쓰고 sha512로 검증한다(`vendor-pretendard.sh`와 같은 값).
- Barlow·JetBrains는 이미 lockfile에 있는 `@fontsource` 패키지 파일을 쓴다(패키지는 이제 서브셋 원본으로만 쓰여 dependencies에 그대로 두었다).
- **CI 이미지**: 반영할 것이 없다. CI는 커밋된 결과만 검사하고 Python을 쓰지 않는다.
- **Dev Container**: `python3`는 이미 있다. `python3-venv`(Debian 패키지)가 없으면 `build-subsets.sh` 4단계에서 실패하므로 Dockerfile apt 목록에 `python3-venv` 추가가 필요하다. Dev Container 빌드 확인이 D-034 이후라 이번에는 넣지 않았다.

## 확인 필요 / 결정 요청

1. **P4 — Design**: REVIEW-HP-103a F-10(해달 `low`, 키 아트 우선)을 뒤집었다. 그 결과 Chromium이 LCP로 잡는 해달이 먼저 오고, 화면 전체를 덮는 키 아트는 약 3.5초에 도착한다(이전에도 폰트 뒤라 비슷한 시점). 체감 첫 화면이 괜찮은지 Design 판단이 필요하다. 키 아트가 LCP 후보에서 빠지는 이유(Chromium 휴리스틱)는 여전히 **확인 필요**다.
2. **스택 순서 — Design/Architect**: FONT-LOADING §3 문구는 `"DK Sans Site", "Pretendard Variable", 시스템`이다. 구현은 사이에 `"DK Sans Site Fallback"`(local 폰트)을 넣었다.
   - 이유: 폰트를 받는 동안 안전망 동적 서브셋이 요청되지 않게 하려고(A2).
   - 토큰은 바꾸지 않았다. 앱의 `stack.css`가 sans·display 스택을 덮어쓰고, 테스트가 tokens.json과 동기화를 고정한다. 토큰에 반영할지는 Design 판단이다.
   - 부작용: local 한글 폰트가 있는 기기에서는 서브셋 밖 글자가 안전망 대신 local 폰트로 그려진다. 다만 A3 때문에 서브셋 밖 글자는 빌드 단계에서 막힌다.
3. **메트릭 보정 값**: Noto Sans KR 기준(한글 평균 폭 0.92em)으로 계산했다. Apple SD Gothic Neo·Malgun Gothic에서의 일치는 측정하지 못해 **확인 필요**다(A4·A5).
4. **F-3 — Design**: Barlow로 렌더되는데 계산된 굵기가 400인 요소: 헤더 nav 링크(`a` "Quests" 등), `.press-enter`, `dt`("Skills"). 400 파일이 없어 600 파일로 그려진다(이전과 같음). 코드는 바꾸지 않았다.
5. **타이틀 높이 고정(F2)**: 측정 CLS가 0.0006이라 넣지 않았다. Design이 원하면 후속으로 넣는다.
6. **Design 도구 원본**(`docs/design/system/tools/lcp/`): Design 소유라 지우지 않았다. 앞으로는 `apps/web/perf/`가 기준이다.
7. **ADR-0010 §3.1 표의 JS 현재값(136.2 KB)**: 새 게이트 기준으로는 142.5 KiB다(헤더 포함 측정). Architect가 표기를 정리할 필요가 있다.

## 위험

- **게이트 여유가 작다(약 150 ms)**: CPU 4× 스로틀은 runner CPU에 비례한다. GitLab SaaS small runner에서 중앙값이 2.5초를 넘을 수 있다. 첫 MR 파이프라인 값을 기록해야 한다. ADR-0010 §3.2 재검토 트리거(회차 편차 ±15% 초과)를 적용한다. 로컬 5회 편차는 대체로 ±2%였고, 가끔 1회가 약 1.8초로 빨랐다.
- production 빌드에서는 preview 띠 글자가 빠진다. 서브셋에는 preview 글자도 들어 있어(상위 집합) A3에는 문제가 없다.

## CI 시간 (D-022 예산용)

`e2e:web`에 게이트가 약 40초 추가된다(5회 × 약 6초 + 폰트 검사 2회 + 기동). postbuild 검사는 1초 미만이다.

## 검증

| 명령 | 결과 |
|---|---|
| `bash scripts/check-local.sh all` | 통과, 2분 42초. web: e2e 134건, perf 3건, 갤러리 30건 |
| `pnpm typecheck` / `lint` / `format:check` / `check-ci-policy` | 통과 |
| 단위 테스트 신규 | `test/perf-budget.test.ts` 9건, `test/site-fonts.test.ts` 13건, `test/headers.test.ts`(`/fonts/*` 규칙) 갱신 |
| `build-subsets.sh` 2회 | 출력 해시 동일 |
| A3 변이 | 새 글자 추가 시 빌드 실패 → 재생성 후 통과 |

## 보안 영향

- 폰트는 계속 자체 호스팅이다(CSP `font-src 'self'` 그대로). 외부 요청 0건은 e2e가 확인한다.
- 런타임 의존성은 추가하지 않았다. Python 도구는 해시 고정이며 개발자가 직접 실행할 때만 쓴다.
- 시크릿은 없다.
