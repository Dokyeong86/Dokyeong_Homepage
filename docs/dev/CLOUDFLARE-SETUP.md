# Cloudflare 계정·도메인 설정 체크리스트 (D-003)

- 작성: PO 세션(PM), 2026-12-14. 대상: Owner(모든 단계는 Owner 계정으로 직접 — 계정·결제·DNS·토큰은 에이전트 금지).
- 관련: ADR-0001(호스팅), ADR-0007(보안 헤더·미리보기), **ADR-0014(CI/CD: GitHub Actions — ADR-0013 대체, D-036)**, AP-007·D-031(PlanetScale), D-034 Architect 의견 C1~C5(PoC), GitHub 쪽 설정은 [BRANCH_PROTECTION.md](BRANCH_PROTECTION.md).
- 2026-12-15 HP-036(Dev): GitLab CI 변수 → **GitHub Environment 시크릿**으로 바꿨다. GitLab 이전은 D-036으로 취소됐다.
- 값(이메일·토큰·계정 ID)은 저장소·채팅에 쓰지 않는다. 도메인 이름 자체는 공개 정보라 기록해도 된다.
- Cloudflare 화면 이름·요금·무료 범위는 자주 바뀐다 — 각 항목의 **확인 필요**는 진행 시점 대시보드·공식 문서로 확인한다.

## 0. 결론 — 단계별 순서

| 단계 | 시점 | 비용 |
|---|---|---|
| A. 계정 보안 | 지금 | 0 |
| B. 도메인 구매·DNS 기본 보안 | 지금 | 도메인 연 1회(Registrar는 원가 판매 — TLD별 금액 확인 필요) |
| C. 공개 홈 배포 준비(Workers·Access·CI 토큰) | A·B 이후 | 0(Workers Free·Zero Trust Free 범위 — 확인 필요) |
| D. Phase 2 데이터 PoC(PlanetScale·Hyperdrive) | D-034 결정 + HP-029 브리프 후 | 약 US$10/월 + 사용량(D-031) — **유료 리소스라 생성 전에 PO에 알림** |
| E. 나중(필요 시) | Phase 2 이후 | Workers Paid(US$5/월 — Containers 등 필요 시, 확인 필요) |

## A. 계정 보안 (지금)

- [ ] Cloudflare 계정 2단계 인증: **보안 키(WebAuthn) 우선**, TOTP 보조. 복구 코드는 오프라인 보관.
- [ ] 계정 이메일은 Owner 개인 메일 유지(봇 계정 불필요 — 에이전트는 Cloudflare에 로그인하지 않는다).
- [ ] Members: Owner 1명만. 다른 사용자 초대 없음.
- [ ] Notifications: 청구(Billing) 알림, 사용량 알림(Workers 요청 수 등 제공되는 항목), 보안 알림(로그인·API 토큰 생성) 켜기 — 알림 종류는 확인 필요.
- [ ] (선택) 결제 수단: 도메인 구매에 필요. 등록 후 **유료 구독은 추가하지 않는다**(단계 D·E에서 PO와 확인).

## B. 도메인 구매·DNS (지금)

| 항목 | 할 일 | 메모 |
|---|---|---|
| TLD 선택 | `.com` / `.dev` / `.io` 등 Cloudflare Registrar 지원 TLD 중 선택 | **`.kr`·`.co.kr`은 Cloudflare Registrar 미지원으로 알려짐(확인 필요)** — 필요하면 국내 등록기관에서 사고 네임서버만 Cloudflare로 |
| 구매 | Domain Registration → Register Domains | 자동 갱신 **켜기**, 등록 기간 1년 이상 |
| WHOIS | Registrar 기본 개인정보 비공개(redaction) 확인 | 개인 주소 노출 방지 |
| 도메인 잠금 | Registrar lock(이전 잠금) 켜짐 확인 | 무단 이전 방지 |
| DNSSEC | DNS → Settings → DNSSEC **Enable**(Cloudflare Registrar는 원클릭) | 위조 응답 방지 |
| 메일 위조 방지 | 메일을 안 쓰면 레코드 3개: SPF `v=spf1 -all`, DMARC `_dmarc` `v=DMARC1; p=reject`, Null MX(`MX 0 .`) | 내 도메인 사칭 메일 차단. 연락용 주소가 필요하면 Email Routing으로 대체(그때 SPF·DMARC 다시 설정) |
| CAA | 기본값 유지(Cloudflare가 Universal SSL 발급 CA를 자동 관리) | 직접 CAA를 추가하면 Cloudflare 인증서 발급이 막힐 수 있음 — 추가 전 PO와 확인 |

### B-1. 존(Zone) 보안 설정

| 위치 | 설정 | 근거 |
|---|---|---|
| SSL/TLS → Edge Certificates | Always Use HTTPS **On**, Minimum TLS **1.2**, TLS 1.3 **On**, Automatic HTTPS Rewrites On | SEC-05 |
| SSL/TLS → Edge Certificates → HSTS | **지금은 켜지 않는다** — 앱이 `_headers`로 `Strict-Transport-Security: max-age=63072000; includeSubDomains`를 보낸다. `preload`·존 HSTS는 운영 안정화 후 별도 결정 | HSTS 오설정은 되돌리기 어려움 |
| Security → Bots | Bot Fight Mode **끔**(또는 미리보기 경로 제외) | 켜면 CI의 미리보기 보호 검사(G4)가 `cf-mitigated` 403으로 실패(REVIEW-HP-020 m1) |
| Speed / Caching | 기본값. Rocket Loader·Auto Minify(있다면) **끔** | 스크립트 변형 시 CSP 해시 불일치로 페이지가 깨짐 |
| Scrape Shield → Email Address Obfuscation | **끔** | 인라인 스크립트를 주입해 CSP와 충돌 |

> 위 기능 이름·위치는 대시보드 개편으로 다를 수 있다(확인 필요). "HTML·스크립트를 바꾸거나 주입하는 기능은 모두 끈다"가 원칙(해시 기반 CSP, ADR-0007 §3.2).

## C. 공개 홈 배포 준비 (A·B 이후)

GitHub 쪽(Environment·Actions 설정)은 [BRANCH_PROTECTION.md](BRANCH_PROTECTION.md) §2·§3. 요지:

- [ ] Workers & Pages에서 workers.dev 서브도메인 확정(계정당 1개).
- [ ] Worker 2개를 1회 생성: 미리보기 `dokyeong-web-preview`, 운영 `dokyeong-web`(per-Worker 토큰은 이미 있는 Worker에만 줄 수 있음 — 확인 필요).
- [ ] Zero Trust(Free) 가입 → Access 애플리케이션 `dokyeong-preview`, 허용 = Owner 이메일만(값은 Access 정책에만). 가입 시 결제 수단 요구 여부 확인 필요.
- [ ] API 토큰 2개(`gh-actions-production`, `gh-actions-preview`): Workers Editor + **해당 Worker만**, DNS·Zero Trust·계정 설정 권한 없음, 만료 90일 → **GitHub Environment 시크릿**에만 입력: `production` → `CF_API_TOKEN_PRODUCTION`, `preview` → `CF_API_TOKEN_PREVIEW`. 저장소 수준 시크릿에는 넣지 않는다(HP-036 A-4).
- [ ] GitHub 변수(값은 비밀 아님, 저장소 또는 Environment 변수): `CLOUDFLARE_ACCOUNT_ID`, `CF_WORKERS_SUBDOMAIN`(workers.dev 서브도메인), 선택 `PRODUCTION_URL`(커스텀 도메인 연결 후).
- [ ] 운영 Worker `dokyeong-web` → Settings → Domains & Routes → **Custom Domain**에 구매한 도메인(apex 또는 `www`) 연결 — Owner가 대시보드에서(CI 토큰에 Zone 권한을 주지 않음). apex·www 중 정규 주소 하나 + 나머지는 리다이렉트 규칙.
- [ ] 연결 후 PO에 도메인 이름을 알림 → Dev가 `DK_SITE_URL`(canonical·OG URL, 현재 `https://dokyeong.invalid`)·`wrangler.toml`·문서를 갱신(HP-005).

### C-1. 미리보기 보호 점검 실패 시 Owner 조치 (§preview)

`ci.yml`의 `deploy-preview`는 `wrangler versions upload` **후에** alias URL(`pr-<번호>-dokyeong-web-preview.<subdomain>.workers.dev`)을 다시 검사한다(G4, `scripts/ci/check-access-protected.sh … post-upload`). 이 검사가 실패하면 버전은 이미 올라가 있어 alias가 Access 없이 열릴 수 있다. job 로그에 `OWNER ACTION REQUIRED`가 나오면 다음 순서로 처리한다. 화면 이름은 **확인 필요**.

1. **노출 차단**: Workers → `dokyeong-web-preview` → Settings에서 **Preview URLs를 끈다**. 시크릿 창에서 alias가 응답하지 않는지 확인한다.
2. **원인 확인**: Zero Trust → Access → Applications → `dokyeong-preview`의 도메인이 `*-dokyeong-web-preview.<subdomain>.workers.dev`를 포함하는지, 정책이 Owner만 Allow인지 본다. 로그의 상태에 따라 판단한다.
   - `HTTP 200` = Access 미적용
   - `403 with cf-mitigated` = 봇 챌린지·WAF(§B-1 Bot Fight Mode)
   - `request failed` = DNS·전파(2~3분 뒤 재실행)
3. **복구 확인**: 고친 뒤 Preview URLs를 다시 켜고 alias가 Access 로그인 화면을 보이는지 확인한다.
4. **재실행**: PR의 `ci` 실행에서 `deploy-preview` job을 다시 실행한다(승인 필요).
5. **기록**: 노출 가능 시간(업로드 시각 ~ 1단계 완료)을 PO에 알린다. 산출물은 noindex + PREVIEW 띠 preview 빌드이고 시크릿이 없다(ADR-0007 G3).

## D. Phase 2 데이터 PoC (D-034 결정·HP-029 브리프 후)

D-034 Architect 의견 C1: **1회 생성은 Owner, CI는 배포만.**

- [ ] (유료 — 생성 전 PO에 알림) PlanetScale Postgres를 **Cloudflare 계정에서 생성·청구**(D-031): 리전 서울(`gcp-asia-northeast3`, beta 표기 — 확인 필요), 클러스터 `main` 1개로 PoC 시작(`vault`는 PoC D1 통과 후).
- [ ] Hyperdrive 구성 생성: 캐시 **끔**, TLS `verify-full`(D1 게이트).
- [ ] Secrets Store: KEK 저장소 생성(D-018, ADR-0004 rev 3) — Phase 3 토큰 금고 시점. PoC 단계에서는 불필요.
- [ ] PoC Worker 이름 예약 `dokyeong-poc-db`, `dokyeong-poc-graph` + 관리 경로 Access.
- [ ] PoC 전용 per-Worker 토큰 → GitHub Environment `poc`의 시크릿 `CF_API_TOKEN_POC`(배포 브랜치 `main`만). `poc.yml`은 토큰이 없으면 아무것도 하지 않고 실패한다.

## E. 나중에 결정 (지금 하지 않음)

| 항목 | 시점 | 메모 |
|---|---|---|
| Workers Paid(US$5/월) | Containers·큰 CPU 한도가 필요할 때(Phase 2 이후) | Durable Objects(SQLite)·Hyperdrive의 Free 제공 범위는 확인 필요 |
| R2(사용자 파일, 암호화) | Phase 3 | D-029 국내 상주 규칙과 함께 |
| Turnstile·WAF 규칙 | 로그인 기능(Phase 2) | — |
| 존 HSTS preload | 운영 안정화 후 | 되돌리기 어려움 |

## 완료 후 PO에 알려 줄 것 (값 없이)

1. 구매한 도메인 이름과 정규 주소(apex 또는 www)
2. workers.dev 서브도메인
3. A·B·B-1 체크 완료 여부, 확인 필요 항목 중 실제와 다른 점
