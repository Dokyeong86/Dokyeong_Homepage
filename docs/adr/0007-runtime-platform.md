# ADR-0007 실행 플랫폼: Cloudflare 엣지 + Workers/Durable Objects(TS 껍데기 + Rust Wasm) + Containers(무거운 작업), AWS 이전 경로

- 상태: **Accepted** — §1·§2·§4(Owner 결정 D-001c·D-001e·D-001f, AP-002 §2; **개정 2026-12-13: D-024 R3 — Rust 도메인은 Wasm으로 Workers/DO 안에서, Containers는 무거운 작업만**), §3.1 Phase 1 정적 export(AP-002 §3.2, D-001f "균형 원칙 전체 동의") / **Proposed** — §3.2 CSP 적용 방식(2026-12-13 개정: 경로별 규칙 + 기본 거부, REVIEW-HP-103a), §3.4 콘텐츠 빌드 모드 가드(신설), §2.3 이미지·서명 도구, §5 미확인 제약 해소 방법
- 일자: 2026-12-12
- 결정자: Owner (Architect 초안, PM 리뷰)
- 관련 Duet: D-000(Cloudflare), D-001c(Cloudflare 우선·AWS 이전 대비), D-001e·D-001f(균형 원칙), D-003(계정·도메인 — 미결, 배포 실행만 차단)
- 관련: ADR-[0001](0001-hosting-and-source-control.md), [0002](0002-application-stack.md), [0003](0003-data-storage.md), [0004](0004-auth-and-token-security.md), [0006](0006-server-boundary-no-rsc.md), [0010](0010-landing-3d-and-media.md), [OVERVIEW](../architecture/OVERVIEW.md), BASELINE SEC-05·SEC-16·SEC-19

## 1. 결론

```
[사용자] ─▶ Cloudflare Edge: DNS · WAF · Bot/Turnstile · Rate limit · Access(관리자·preview)
              ├─▶ web: Next.js 정적 산출물 (Workers 정적 자산)                       ← Phase 1
              ├─▶ auth.<도메인>: IdP Worker (OIDC, ADR-0004 §4)                     ← Phase 2
              └─▶ gateway: TypeScript Worker (세션 확인·내부 토큰·BFF·rate limit)    ← Phase 2
                     │ service binding / Workers RPC
                     ▼
              서비스 Worker·Durable Object = TypeScript 껍데기(바인딩·I/O) + Rust 도메인(Wasm)   ← D-024 R3
                     ├─▶ Hyperdrive ─▶ 관리형 PostgreSQL 서울 (ADR-0003 §10)
                     ├─▶ Queue 포트 (Cloudflare Queues → 이전 시 SQS/Kafka)
                     ├─▶ vault Worker (KEK = Secrets Store + WebCrypto, ADR-0004 §1 개정 3)
                     └─▶ (무거운 작업만) Rust 네이티브 컨테이너 — 데이터는 outbound Worker → 서비스 RPC 경유
```

| 계층 | 결정 | 상태 |
|---|---|---|
| 엣지 | Cloudflare(ADR-0001) | Accepted |
| 웹 | Phase 1: Next.js 정적 export → Workers 정적 자산 | Accepted |
| Gateway | TypeScript Worker, 도메인 로직·DB 자격 증명 없음 | Accepted (D-001f) |
| Rust 서비스 | **개정(D-024 R3)**: 1순위 **Workers/Durable Objects = TypeScript 껍데기 + Rust 도메인 crate의 wasm32 빌드**(어댑터 crate `crates/*-wasm`가 wasm-bindgen 경계). 2순위 **Cloudflare Containers**(네이티브) — 대용량 파싱·네이티브 라이브러리·장시간 작업만, DB 직접 연결 금지(데이터는 outbound Worker → 서비스 RPC). 전체 Rust Workers(workers-rs 0.9.0)는 성숙도 미흡으로 계속 보류 | Accepted (D-024, 2026-12-13) |
| 데이터 접근 | Worker의 **Hyperdrive 바인딩**만(서비스별 구성). 상세 ADR-0003 §10 | Accepted (D-024) |
| 이식성 | 포트 & 어댑터. 같은 OCI 이미지가 AWS ECS/EKS에서 동작 | Accepted (AP-002 §2.3) |

## 2. 실행 규칙

### 2.1 Cloudflare Containers 제약과 대응
| 제약(2026-12-12 확인) | 대응 |
|---|---|
| **내장 오토스케일링 미제공** — 공식 FAQ: 현재 없음, 향후 추가 예정. 권장 우회: 무상태 라우팅은 `getRandom`, 수명 제어는 인스턴스 ID 지정 ([FAQ](https://developers.cloudflare.com/containers/faq/)) | 고정 인스턴스 수로 운영(포트폴리오~초기 트래픽). SLO 미달 시 AWS 이전 트리거 1 |
| 컨테이너 진입은 Worker(Container 클래스) 경유 | Gateway Worker가 유일한 진입점. 컨테이너에 공개 엔드포인트 없음 |
| 2026-04 GA ([changelog](https://developers.cloudflare.com/changelog/post/2026-04-13-containers-sandbox-ga/)) | Phase 0~2 PoC에서 콜드 스타트·지연 측정 |

### 2.2 배포 단위 (AP-002 §3.2 — 균형 원칙)
- 서비스 crate는 경계대로 분리하되, 초기에는 여러 서비스를 **한 컨테이너 이미지**에 함께 올릴 수 있다(예: Phase 2 identity + audit). 분리는 코드 변경이 아니라 배포 설정 변경.
- **token-vault는 항상 단독 배포 단위**(개정: 전용 vault Worker — ADR-0004 §1 개정 3).
- 같은 컨테이너 안 서비스 간 호출도 포트(trait) 경계를 거치며, 분리 배포 시 Connect 클라이언트 어댑터로 교체된다.

### 2.3 이미지 규칙 (Proposed)
| 항목 | 규칙 |
|---|---|
| 베이스 | distroless(static 또는 cc) 등 최소 이미지, 셸 없음, non-root UID, 읽기 전용 루트 FS |
| 빌드 | CI에서만 빌드(`cargo build --locked --release`), 재현 가능한 빌드 인자 기록 |
| 공급망 | SBOM(CycloneDX 또는 SPDX) 생성, 이미지 취약점 스캔, 이미지 서명(Sigstore 계열 — 도구 확정 Phase 2) |
| 레지스트리 | Cloudflare Containers가 사용하는 레지스트리 — 지원 레지스트리·서명 검증 지원 여부 확인 필요 |

### 2.4 환경
dev / prod 2개로 시작, **staging은 Phase 3(외부 연동) 전 추가**(AP-002 §3.2). preview 배포는 Cloudflare Access로 보호(SEC-12). 인프라 선언은 Wrangler 설정 + Terraform(DB·KMS 제공자 리소스, Phase 2) — Terraform은 Proposed.

## 3. Phase 1 웹 실행 방식

### 3.1 결정: 정적 export → Cloudflare Workers 정적 자산 (Accepted, AP-002 §3.2)

| 기준 | **A. 정적 export(`output: 'export'`) + Workers 정적 자산 (채택)** | B. OpenNext 어댑터(`@opennextjs/cloudflare` 1.21.0) — Workers에서 SSR | C. Next.js standalone(Node) 컨테이너 |
|---|---|---|---|
| 보안(런타임 공격 표면) | **최소** — 서버 코드 실행 없음, RSC/Server Function 표면 없음 | RSC·Route Handler 서버 표면 존재(ADR-0006 §4) | B와 동일 + 컨테이너 OS 표면 |
| 공급망 규모(프로덕션 런타임) | 런타임 의존성 0(빌드 타임만) | 어댑터 + 런타임 의존성(v2 분석 §2: 438 패키지 — 재측정 필요) | Node 런타임 + 의존성 |
| 운영 복잡도 | **최저** — 파일 업로드, 캐시는 엣지 | 중 — Worker 한도·호환성(Node API) 관리 | 높음 — 오토스케일링 부재(§2.1) |
| 성능(LCP) | 엣지 캐시 정적 HTML — 최상 | 엣지 실행, 캐시 설계 필요 | 오리진 왕복 |
| 기능 제약 | 서버 기능(동적 라우트 SSR, Route Handler, 이미지 최적화, ISR) 불가 | 대부분 지원 | 전부 지원 |
| 되돌리기 난이도 | **쉬움** — A→B는 `next.config` 출력 방식 변경 + 배포 설정 | B→A는 서버 기능 사용분 제거 필요 — 중간 | 중간 |

Phase 1 포트폴리오는 서버 기능이 필요 없고(콘텐츠는 빌드 타임 YAML, Contact 폼은 Phase 1 후반 Gateway 경유 — HP-105), 이미지는 빌드 타임 생성(ADR-0010)이므로 A의 제약이 문제되지 않는다.

콘텐츠 형식(2026-12-13 개정, REVIEW-HP-103a A2): **YAML + 일반 텍스트 본문**(`body: string[]`). MDX는 콘텐츠를 빌드 타임에 JS로 컴파일·실행하므로(콘텐츠 = 코드) 실행 표면과 컴파일러 공급망이 생긴다. MDX 도입은 이 ADR 개정으로만 하며, 그때 허용 컴포넌트 목록(SPEC-001 AC-105)과 컴파일러 의존성 검토를 함께 기록한다. YAML 파서는 `yaml`(기본 스키마 — 사용자 정의 태그·코드 실행 없음), 검증은 의존성 없는 빌드 타임 검증기(입력이 저장소 내 1st-party 콘텐츠이므로 SEC-06 외부 입력 검증 라이브러리 요구 대상 아님).

### 3.2 CSP 적용 방식 (Proposed — HP-006 입력)
정적 HTML에는 요청별 nonce를 넣을 수 없고, Next.js App Router 정적 산출물에는 인라인 `<script>`(RSC 페이로드 등)가 포함된다. 따라서:

| 순위 | 방식 | 내용 |
|---|---|---|
| 1(권고) | **빌드 타임 해시 CSP + `_headers`** | 빌드 후 스크립트가 `out/**/*.html`의 인라인 스크립트 SHA-256 해시를 계산해 경로별 `Content-Security-Policy`를 `_headers`로 생성. `script-src 'self' 'sha256-…'`, `'unsafe-inline'`·`'unsafe-eval'` 금지. CI 테스트가 "모든 인라인 스크립트가 해시에 포함됨"을 검증 |
| 2(대체) | **Worker 헤더 주입** | `_headers` 규칙 수·길이 한도(확인 필요)를 넘거나 경로 패턴이 맞지 않으면, 정적 자산 앞에 Worker를 두고 빌드 산출 매니페스트(경로→해시)로 헤더 주입 |
| 금지 | `<meta http-equiv="Content-Security-Policy">` 단독 | `frame-ancestors` 등 일부 지시어가 meta에서 무효 → 헤더 필수 |

이력: 스캐폴드(REVIEW-RUN03 D4)는 단일 `/*` 규칙에 전 페이지 해시 합집합을 넣었다. 19페이지에서 2,000자 한도를 넘어 HP-103a(`67139c1`)가 아래 경로별 설계로 대체했다(REVIEW-HP-103a A1).

**1순위의 `_headers` 설계 (2026-12-13 개정 — REVIEW-HP-103a, Proposed)**

| # | 규칙 | 상태 |
|---|---|---|
| R1 | HTML 파일마다 정규 경로(`index.html` → `/`, `a/b.html` → `/a/b`; `trailingSlash: false` + Workers `html_handling` 기본값 `auto-trailing-slash`) 규칙 1개, 값은 **그 페이지의 인라인 스크립트·스타일 해시만** 담은 CSP | 구현됨 |
| R2 | **기본 거부**: `/*` 규칙에 정적 보안 헤더(HSTS·nosniff·X-Frame-Options·Referrer-Policy·Permissions-Policy·COOP)와 **`404.html`의 CSP**를 둔다. 미매칭 경로의 404 응답, 대소문자 변형, 비 HTML 문서(SVG 등)도 헤더 CSP를 받는다 | **미구현 — HP-005 웹 배포 전 필수(REVIEW-HP-103a M1)** |
| R3 | 각 경로 규칙은 `/*` **뒤에** 오고, 첫 줄 `! Content-Security-Policy`로 `/*`의 CSP를 해제한 뒤 자기 CSP를 설정한다. 같은 헤더를 여러 규칙이 설정하면 값이 결합되어(쉼표) 두 정책이 모두 강제(교집합)되므로, 어떤 경로든 **CSP 헤더 값은 정확히 1개**여야 한다(단위 테스트) | R2와 함께 |
| R4 | 같은 정책을 `<meta http-equiv="Content-Security-Policy">`로도 주입(`<head>` 첫 요소, `charset` 다음). meta에서 무효인 `frame-ancestors`와 `upgrade-insecure-requests`만 제외. 헤더와 meta가 같은 HTML에서 같은 단계로 계산되므로 교집합 = 헤더 정책. **보조 수단**이며 헤더를 대체하지 않는다(SEC-05 meta 단독 금지 — 404 포함) | 구현됨 |
| R5 | 한도: 규칙 ≤ 100, 줄 ≤ 2,000자(UTF-8 바이트로 보수 계산), 초과 시 빌드 실패(fail-closed, REVIEW-RUN03 M2) | 구현됨 |
| R6 | 2순위(Worker 헤더 주입) 전환 트리거: (a) R3의 "해제 + 재설정" 동작이 실환경에서 단일 값이 되지 않음, (b) 규칙 수가 80을 넘음 — 현재 고정 경로 약 12개 + 퀘스트당 2개(`/quests/x`, `/cv/work/x`) + 글당 1개로 **퀘스트 약 40건**에서 도달, (c) 페이지 하나의 CSP 줄이 1,800자를 넘음(현재 최장 1,178자) | 감시 |
| R7 | 배포 존(zone)에서 HTML을 변형·스크립트를 주입하는 Cloudflare 기능(Email Address Obfuscation, Rocket Loader, Web Analytics 자동 주입, Zaraz 등)은 끈다 — 해시 CSP가 주입 스크립트를 차단하거나, 허용하려면 정책 완화가 필요 | HP-005 체크 |

Cloudflare Workers 정적 자산 `_headers` 한도: 규칙 100개, 한 줄 2,000자(헤더 이름·공백 포함; 출처 developers.cloudflare.com/workers/static-assets/headers, 조회 2026-12-13. Pages 한도 문서는 "헤더당 2,000자"로 표기). 초과 시 동작(배포 거부/해당 줄 무시)은 확인 필요 — 그래서 R5로 fail-closed. 규칙은 파일 순서로 적용되고 `!` 해제는 앞선 규칙이 붙인 값만 제거한다(같은 문서, 검색 요약 기준 — 원문 직접 조회 불가). `_headers` 규칙은 Worker 코드가 생성한 응답에는 적용되지 않는다 — 2순위로 전환하면 헤더 전부를 Worker가 설정해야 한다.

기본 정책(초안): `default-src 'self'; script-src 'self' <hashes>; style-src 'self'; img-src 'self'; font-src 'self'; media-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; upgrade-insecure-requests`. 인라인 스타일이 불가피하면 `style-src`에 한해 해시 또는 예외 기록(스크립트보다 위험 낮음). 랜딩 미디어 규칙은 ADR-0010·SEC-40.

### 3.4 콘텐츠 빌드 모드 가드 (Proposed — REVIEW-HP-103a M2)
웹 빌드는 `DK_CONTENT_MODE=preview`일 때만 preview(자리표시·draft 허용, 전 페이지 noindex + PREVIEW 띠), 그 외(미설정 포함)는 production이며 자리표시·미승인 퀘스트가 있으면 실패한다(fail-closed). 빌드 내부 검사(postbuild)도 같은 변수로 모드를 정하므로, 잘못된 모드를 잡는 장치는 **빌드 밖**에 있어야 한다.

| # | 규칙 |
|---|---|
| G1 | production 배포 job은 빌드 전 `DK_CONTENT_MODE`가 미설정 또는 `production`인지 확인하고 아니면 실패한다. 배포 job에서 `build:preview` 호출 금지 |
| G2 | 배포 직전 **모드와 무관한** 산출물 검사: `out/`에 `data-preview-band`·`{{TBD`·색인 대상 경로의 `noindex` 0건, `robots.txt`에 `Disallow: /` 없음. 하나라도 있으면 배포 중단 |
| G3 | preview 빌드의 `_headers` `/*`에 `X-Robots-Tag: noindex, nofollow`(심층 방어) |
| G4 | preview 배포를 만들 경우 Cloudflare Access 뒤에만 둔다(§2.4, SEC-12) |
| G5 | CI의 preview 빌드(GitHub Actions `ci.yml`의 `web-build-preview` job — D-036, ADR-0014)는 실콘텐츠 반영(HP-103b)에서 검사 경로에서 제거한다. CI가 production 빌드로 통과하기 전에는 웹 배포를 활성화하지 않는다 |

CI job 매핑: [ADR-0014](0014-cicd-github-actions-cloudflare.md)·[HP-036 제약](../architecture/briefs/HP-036-constraints.md) §3·§5·§6(2026-12-15, D-036). 이전 GitLab판 매핑(ADR-0013 §5.2)은 대체된 기록.

### 3.3 Phase 2 이후
로그인 후 화면의 BFF 실행 방식은 ADR-0006 §5(B1 OpenNext vs B2 Gateway BFF)에서 PoC로 결정한다.

## 4. AWS 이전 경로 (Accepted, AP-002 §2.3)

| 계층 | 플랫폼 비의존(변경 없음) | Cloudflare 어댑터(현재) | AWS 어댑터(이전 시) |
|---|---|---|---|
| 도메인 | `crates/domain-*`, `crates/ontology-core` | — | — |
| 서비스 실행 | 도메인 crate(Rust) — Wasm(Workers/DO) 또는 네이티브(`services/*` OCI 이미지) | Workers/DO(TS 껍데기) + Containers | 네이티브 바이너리로 ECS 또는 EKS(같은 도메인 crate, TS 껍데기는 Rust/axum 어댑터로 대체) |
| 진입 | — | Gateway Worker | Cloudflare 엣지 유지 + ALB/API Gateway, 또는 Worker 유지 |
| 큐 | `Queue` 포트 | Cloudflare Queues | SQS 또는 Kafka(MSK) |
| DB | 저장소 포트(PostgreSQL 스키마) | Hyperdrive + 관리형 PG 서울(ADR-0003 §10) | RDS/Aurora PostgreSQL(sqlx 어댑터) |
| 키 | `KeyProvider` 포트 | Secrets Store + WebCrypto(ADR-0004 §1 개정 3) | AWS KMS(DEK 재래핑) |
| 서비스 간 인증 | 서비스 토큰(SEC-16) | 동일 | + 서비스 메시/서비스 연결 mTLS(SEC-17) |

**이전 트리거**(하나 이상 충족 시 Architect가 이전 ADR 작성):
1. 오토스케일링이 필요한 트래픽 — 고정 인스턴스로 SLO 미달
2. 기업 고객·규제 요구로 특정 클라우드·리전·인증 필요
3. 비용 역전(동일 부하 기준 AWS가 유리)
4. Cloudflare에 없는 기능 필요(사설 네트워크 메시, 워크로드 ID 페더레이션 등 — ADR-0004 §3.2 리스크 포함)

## 5. 확인 필요 사항
| 항목 | 영향 | 해소 방법 |
|---|---|---|
| Containers 배치 지역과 서울 리전 DB 간 지연, 콜드 스타트 | 응답 지연 SLO | Phase 2 PoC 측정 |
| Containers egress IP 고정 여부, 외부 DB 사설 연결 수단 | DB 접근 제어(ADR-0003 §7) | 2026-12-13 문서 조사: 둘 다 미확인(outbound Worker는 HTTP 기준) → PoC P1, D-024([AP-004](../architecture/proposals/AP-004-data-identity-providers.md) §4). 실패 시 이전 트리거 4로 DB 사용 서비스 AWS 배치 |
| Containers에서 Cloudflare Queues 등 바인딩 접근 방식(Worker 경유 vs HTTP API) | `Queue` 어댑터 설계 | Phase 3 설계 전 확인 |
| Workers 정적 자산 `_headers` 규칙 수·줄 길이 한도 | §3.2 1순위 방식 가능 여부 | 문서 확인 완료(100개·2,000자, 2026-12-13). 초과 시 동작만 확인 필요 — 생성기가 fail-closed |
| `_headers` 실환경 동작 3건: (1) 같은 규칙의 `!` 해제 + 재설정이 단일 값이 되는지, (2) `not_found_handling = "404-page"` 응답의 규칙 매칭 기준(요청 경로 vs `404.html`), (3) `/x.html`·`/x/`·`/quests/`(동명 `.html`과 디렉터리 공존)의 리다이렉트 | §3.2 R2·R3 성립 여부, R6(a) 트리거 | HP-006(재정의)·HP-005 배포 PoC에서 `wrangler dev` 또는 preview 배포로 확인 후 이 표에 결과 기록 |
| Worker 크기 한도(공식 문서 간 수치 상이 — AP-002 §2.1) | Gateway 영향 적음 | HP-005에서 확인 |
| 기능별 요금제(Free/Paid) | 비용 | D-003 |

## 출처 (2026-12-12 조회)
- Cloudflare Containers FAQ: https://developers.cloudflare.com/containers/faq/ (본 세션에서 원문 직접 조회는 네트워크 정책으로 불가, 검색 결과의 FAQ 요약으로 "현재 내장 오토스케일링 없음, 향후 추가 예정" 확인. AP-001 작성 시 원문 확인)
- Containers 확장·라우팅: https://developers.cloudflare.com/containers/scaling-and-routing
- Containers GA: https://developers.cloudflare.com/changelog/post/2026-04-13-containers-sandbox-ga/
- 버전: `@opennextjs/cloudflare` 1.21.0, `worker`(workers-rs) 0.9.0 — registry.npmjs.org, crates.io API
- (2026-12-13 조회, 웹 검색 요약 기준 — 원문 직접 조회는 네트워크 정책으로 불가) Workers 정적 자산 headers(규칙 순서·`!` 해제): https://developers.cloudflare.com/workers/static-assets/headers/ · Pages headers: https://developers.cloudflare.com/pages/configuration/headers/ · HTML handling: https://developers.cloudflare.com/workers/static-assets/routing/advanced/html-handling · 404 처리: https://developers.cloudflare.com/workers/static-assets/routing/static-site-generation/

## 개정 이력
| 일자 | 내용 |
|---|---|
| 2026-12-13 | REVIEW-RUN03 반영: §3.2 `_headers` 한도·fail-closed(Architect) |
| 2026-12-13 | D-021 반영(Architect): §3.4 G5 문구에 GitLab job 이름 병기, G1~G5의 GitLab 구현 위치는 ADR-0013 §5.2. 상태 변경 없음 |
| 2026-12-13 | REVIEW-HP-103a 반영(Architect): §3.1 콘텐츠 형식 YAML(MDX는 개정으로만), §3.2 단일 `/*` 합집합 → 경로별 규칙 R1~R7(기본 거부 R2·R3는 HP-005 웹 배포 전 필수), §3.4 빌드 모드 가드 신설, §5 `_headers` 실환경 확인 항목. 상태 변경 없음(§3.2·§3.4 Proposed — Owner 승인 필요) |
| 2026-12-13 | AP-004 반영(Architect): §5 Containers egress·사설 DB 연결 조사 결과(미확인) 기록, D-024·PoC P1 연결. 상태 변경 없음 |
| 2026-12-13 | **개정(Architect, Owner 결정 D-024 R3)**: 제목·§1 도식·계층 표(Rust 서비스 = Workers/DO TS 껍데기 + Rust Wasm 1순위, Containers 2순위, 데이터 접근 = Hyperdrive), §2.2 vault 배포 단위, §4 이전 대응표(서비스 실행·DB·키). §2.1 Containers 제약은 2순위 실행 형태에 계속 적용 |
| 2026-12-15 | D-036 반영(Architect): §3.4 G5·CI job 매핑을 GitHub Actions(ADR-0014)로. 상태 변경 없음 |
