# Quest 에셋 출처·라이선스 기록부 (HP-107, HP-109)

> 2026-12-12 생성. 모든 에셋은 이 저장소의 소스(`src/`)로 **재현 가능**하다(시드 고정). 외부 이미지·사진·원작 복제본은 사용하지 않았다.

## 1. 요약

| 파일 | 내용 | 크기 | 생성 방법 | 라이선스·권리 | 표기 |
|---|---|---|---|---|---|
| `otter.webp` | Owner 아바타 — 3D 해달 (Product Strategist, 블루 스카프, 지표 태블릿) | 42.5 KB | three.js 0.187.0 기본 도형 모델링 → 헤드리스 Chromium(SwiftShader) 렌더 | 프로젝트 자체 제작 | "Owner 아바타" |
| `owl.webp` | Scribe — PM Agent (부엉이, 금테 안경, 두루마리) | 44.6 KB | 동일 | 자체 제작 | "AI 에이전트 캐릭터" |
| `beaver.webp` | Builder — Architect Agent (비버, 안전모, 설계도) | 36.1 KB | 동일 | 자체 제작 | "AI 에이전트 캐릭터" |
| `redpanda.webp` | Smith — Dev Agent (레서판다, 고글, 망치) | 48.2 KB | 동일 | 자체 제작 | "AI 에이전트 캐릭터" |
| `rabbit.webp` | Painter — Design Agent (토끼, 베레모, 붓·팔레트) | 34.8 KB | 동일 | 자체 제작 | "AI 에이전트 캐릭터" |
| `og-default.jpg` | 공유용 OG 이미지 1200×630 — 키 아트 + 해달 + 타이틀 합성 | 162.3 KB | `src/og.html` HTML 합성 → Playwright 스크린샷(q 86). 서체: Barlow Condensed(@fontsource 5.3.1, OFL-1.1), Pretendard(OFL-1.1) 로컬 파일 | 자체 제작 | 키 아트 오마주 표기는 페이지 본문에 |
| `starry.webp` | 키 아트 — 「별이 빛나는 밤」 오마주: 업무 지구 스카이라인, 사이프러스 자리에 첨탑 빌딩 | 724.3 KB (2400×1350) | Canvas 2D 흐름장(flow field) 붓 터치 약 10만 획, 시드 1889 | 자체 제작. 참조 원작: 빈센트 반 고흐, 「별이 빛나는 밤」(1889) — 작가 사망(1890) 후 보호기간 경과로 퍼블릭 도메인으로 판단 — **확인 필요**(국가별 보호기간·원작 소장처 이용 조건). 원작 **사진 복제본은 사용하지 않음**(복제 사진 권리는 국가별로 다를 수 있어 회피) | "반 고흐 「별이 빛나는 밤」(1889) 생성형 오마주" |

## 2. SHA-256

| 해시 | 파일 |
|---|---|
| 92ec7600e6255b068b94fffcc60d6e81cc9ead444647f47a69ad775cf9114368 | beaver.webp |
| c046a5022319991cf50c68d0ab265e630e3fd69c5eb43ce525e8d6580a900a27 | otter.webp |
| cbd892fb0b45668c7bb3da69f141dd7e9a4ef94f4427f50a7bb86992423533bf | owl.webp |
| 92bb881650d3edd73f896dd9340ca4b15aa822a92374e74b3c90190920d8c483 | rabbit.webp |
| 9c8ac2848d620a888b6bcf06bfdae81e0edcd6fd48941cd47a06c63f3323072d | redpanda.webp |
| d7051f2674f777a002d9591443983ff3d75b848ee422d11c5ec803d41f3d6fee | starry.webp |
| 1944f9b2cc94f7e38fba3cef266300007f5ca367ba05f3c6d524a636b38761b3 | og-default.jpg |

## 3. 재현 방법

```
# 임시 폴더에서 (저장소 밖)
npm i three@0.187.0 --ignore-scripts
cp <repo>/docs/design/assets/quest/src/* .
python3 -m http.server 8765 --bind 127.0.0.1 &     # ES module import를 위해 로컬 서버 필요
node shoot.cjs otter owl beaver redpanda rabbit      # out/*.png (1024×1280, 투명 배경)
node conv.cjs                                        # 여백 트림 → 800×1000 WebP (q 0.88)
node paint.cjs                                       # out/starry.webp (2400×1350, q 0.86)
npm i @fontsource/barlow-condensed@5.3.1 && cp <PretendardVariable.woff2> .   # OG 합성용 서체
node og.cjs                                          # out/og.jpg (1200×630)
```

| 소스 | 역할 |
|---|---|
| `src/chars.js` | 캐릭터 5종 모델(구·캡슐·원뿔·토러스·라운드 박스 조합), 재질(MeshPhysical: roughness 0.62, clearcoat 0.25, sheen 0.5 — 소프트 비닐 토이 질감) |
| `src/render.html` | 공통 조명(키: 따뜻한 달빛 #FFE2A0 좌상단, 림: #7088FF 우후방, 반구광), 카메라(FOV 26°, 정면 약간 위), ACES 톤매핑 |
| `src/starry.html` | 흐름장 페인팅: 소용돌이 3개, 달·별 후광 회전장, 스카이라인·첨탑, 시드 1889 |
| `src/shoot.cjs`, `conv.cjs`, `paint.cjs`, `sheet.*` | Playwright 렌더·변환·미리보기 시트 |

## 4. 원칙 준수 점검

| 원칙 (CONCEPT §10.2) | 결과 |
|---|---|
| 실제 인물은 Owner 본인만 | Owner도 해달 아바타로 대체(Owner 결정 D-012) → 실존 인물 이미지 0건 |
| 기존 게임·브랜드 캐릭터 모방 금지 | 기본 도형 조합의 자체 디자인. Rust 공식 마스코트(게)와 혼동을 피해 Dev 캐릭터는 레서판다 |
| 가상 캐릭터 표기 | 랜딩 파티 카드에 "AI 에이전트 캐릭터" 라벨 |
| 실존 기업 로고·간판 노출 금지 | 스카이라인은 일반 건물 실루엣, 로고 없음 |
| 성능 | 캐릭터 장당 35–48 KB. 키 아트는 Phase 1에서 AVIF·반응형(예: 960/1440/2400w)으로 재인코딩 필요 — 목표 용량은 LCP 측정 후 확정 |

## 5. 후속 (확인 필요)
- 캐릭터 모션(대기·손 흔들기)은 정적 렌더 시퀀스 또는 라이브 WebGL 중 선택 — ADR-0010 판단 대상.
- 키 아트 AVIF 인코딩 품질·용량은 실측 후 결정.

## 6. 키 아트 반응형 세트 (HP-108 용량 목표 대응, 2026-12-12)

| 파일 | 폭 | 크기 | 품질 | 용도 | SHA-256 |
|---|---|---|---|---|---|
| `starry-960.webp` | 960px | 118.4 KB | 0.78 | 모바일 | c6d683a8990c931c988461228a17b07ee53d90cd9389b8d652c0829a11f5325d |
| `starry-1440.webp` | 1440px | 229.3 KB | 0.76 | 일반 데스크톱(기본 LCP 후보) | 779c3f135a12edf3d54b47dddd720369cf0dda82685eddbfdfaf474bfa41eee7 |
| `starry-1920.webp` | 1920px | 291.6 KB | 0.74 | 대형 데스크톱 | ebd5800d5f206b12c825029f90e42f995ad563c8fb05f12a4c63b0ec1eed3323 |
| `starry-2400.webp` | 2400px | 441.2 KB | 0.72 | 고해상도 대형 화면 전용 — 목표 400 KB 초과 | 12cd4e30cda48f187ae6362313de20fd1d04a64654bc276085e43d68d536d323 |

재현: `node reenc.cjs` (원본 `starry.webp`에서 리샘플·재인코딩). AVIF 인코딩은 빌드 파이프라인(Phase 1)에서 추가 예정 — Chromium canvas는 AVIF 인코딩 미지원.

## 7. 에셋 v1.1 — 웹 반응형 세트 (HP-018, 2026-12-13)

| 항목 | 내용 |
|---|---|
| 키 아트 와이드 | 2560×1440 원본을 네이티브로 다시 그림(크기 비례 붓 터치 수·달/별/소용돌이 크기, 시드 1889) → 640/960/1440/1920/2560w |
| 키 아트 모바일 세로 | 1080×1920 네이티브 구도(크롭 아님) → 720/1080w |
| 캐릭터 | 2048×2560 2배 렌더 → 투명 여백 트림 → 4:5 패딩 → 600/1200w |
| 인코딩 | sharp 0.34.5(libvips 8.17.3): AVIF q50 effort 6, WebP q74 effort 6 |
| 용량 판단 | 데스크톱 LCP 후보 `keyart-wide-1920.avif` 277.9 KB, 모바일 `keyart-portrait-1080.avif` 222.3 KB → 목표 400 KB 이내. `keyart-wide-2560.avif` 409.4 KB는 고해상도 대형 화면 전용(목표 소폭 초과). 붓 터치 질감이 고주파라 AVIF 절감 폭이 사진보다 작음(WebP 대비 약 12–16%) |
| 재현 | `src/`에서 `npm ci && npm run build` (단일 명령, `src/package-lock.json` 고정). Pretendard 파일은 OG 합성용으로 별도 복사 필요(스크립트가 안내) |

| 파일 | 크기(KB) |
|---|---|
| `web/keyart-wide-640.avif` | 49.6 |
| `web/keyart-wide-640.webp` | 58.5 |
| `web/keyart-wide-960.avif` | 107.5 |
| `web/keyart-wide-960.webp` | 117.5 |
| `web/keyart-wide-1440.avif` | 191.1 |
| `web/keyart-wide-1440.webp` | 218.0 |
| `web/keyart-wide-1920.avif` | 277.9 |
| `web/keyart-wide-1920.webp` | 328.1 |
| `web/keyart-wide-2560.avif` | 409.4 |
| `web/keyart-wide-2560.webp` | 485.4 |
| `web/keyart-portrait-720.avif` | 129.9 |
| `web/keyart-portrait-720.webp` | 150.9 |
| `web/keyart-portrait-1080.avif` | 222.3 |
| `web/keyart-portrait-1080.webp` | 264.7 |
| `web/char-otter-600.avif` | 13.3 |
| `web/char-otter-600.webp` | 24.6 |
| `web/char-otter-1200.avif` | 23.7 |
| `web/char-otter-1200.webp` | 56.3 |
| `web/char-owl-600.avif` | 13.5 |
| `web/char-owl-600.webp` | 24.8 |
| `web/char-owl-1200.avif` | 24.0 |
| `web/char-owl-1200.webp` | 56.2 |
| `web/char-beaver-600.avif` | 10.6 |
| `web/char-beaver-600.webp` | 21.0 |
| `web/char-beaver-1200.avif` | 19.7 |
| `web/char-beaver-1200.webp` | 46.1 |
| `web/char-redpanda-600.avif` | 16.4 |
| `web/char-redpanda-600.webp` | 29.6 |
| `web/char-redpanda-1200.avif` | 28.7 |
| `web/char-redpanda-1200.webp` | 66.8 |
| `web/char-rabbit-600.avif` | 12.1 |
| `web/char-rabbit-600.webp` | 22.8 |
| `web/char-rabbit-1200.avif` | 22.8 |
| `web/char-rabbit-1200.webp` | 49.3 |
