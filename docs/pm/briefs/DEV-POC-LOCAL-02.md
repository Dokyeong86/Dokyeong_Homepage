# DEV-POC-LOCAL-02 — Phase 2 데이터 PoC 무료 경로 (D-035, HP-029)

> 2026-12-14 PO 세션 작성. 근거: Owner 결정 D-035 "로컬 Docker PostgreSQL 또는 Owner PC PostgreSQL + Cloudflare Tunnel로 Dev agent가 진행". 유료 DB(PlanetScale·Supabase Pro)는 쓰지 않는다.
> 실행 위치: 클라우드 Dev 세션(L 단계). T 단계는 Owner 작업(Cloudflare 계정·Tunnel)이 선행돼야 한다.
> 기술 제약(§4)은 Architect 보강 완료 — L0~L2 진행 가능.
> 먼저 읽을 것: AP-007 §8(PoC 정의), AP-003 + 부록 A, ADR-0011 §2.1(R3 배치), ADR-0003 §3.3·§10, `docs/architecture/briefs/D-034-architect-opinion.md`·`D-035-architect-opinion.md`, `docs/dev/POC-G1A.md`.

## 1. 결론 — 두 단계

| 단계 | DB | Cloudflare 계정 | 무엇을 검증하나 | 무엇은 못 하나 |
|---|---|---|---|---|
| **L (지금)** | Dev 컨테이너의 Docker PostgreSQL 17 | 불필요 — `wrangler dev`(로컬 workerd) + Hyperdrive **로컬 연결 문자열** | C1′ 기능(TS 껍데기 + `ontology-wasm` → PG 단일 트랜잭션·advisory lock·`SET LOCAL`·RLS), C2 기능(IdP Worker OIDC 적합성), R3 빌드 체계(첫 `*-wasm`) | 실제 엣지·Hyperdrive 풀링·네트워크 지연(G1b), Passkey 실도메인 |
| **T (D-003 이후)** | Owner PC PostgreSQL 17 + `cloudflared` Tunnel → Hyperdrive(사설 DB 연결) | 필요 | Worker(서울 근처 DO) → Hyperdrive → Tunnel → PC PG 경로의 지연·연결 동작(G1b 10⁵ 노드), 실제 Hyperdrive 풀링과 `SET LOCAL` 호환 | 관리형 DB 특성(PITR·SLA) — 유료 전환 결정 때(D-031 재평가) |

- **C3**(Containers)는 Workers Paid가 필요해 이번 범위에서 제외.
- T 단계 측정값은 가정용 회선·PC 상태에 좌우된다 → **통과만 유효, 실패는 판정 보류**(D-035 Architect 조건 ④와 같은 원칙).

## 2. 공통 규칙

DEV-LOCAL-01 공통 규칙을 그대로 따른다(기준 브랜치 = PO 브랜치, `dev/<HP-ID>-<slug>`, 금지 사항, push 전 검사, 의존성 기록, 3일 규칙, "확인 필요" 표기). 추가:

| 항목 | 규칙 |
|---|---|
| 데이터 | **합성 데이터만**. 실사용자·Owner 개인 데이터 금지 |
| 자격 증명 | 로컬 PG 비밀번호·연결 문자열은 커밋 금지(`.dev.vars`·환경 변수, `.gitignore` 확인). Cloudflare 토큰은 이 세션에 두지 않는다(ADR-0005 §4.1) |
| 산출물 | `workers/<name>/generated/` 커밋 금지(ADR-0011 §2.1) |
| 결과 문서 | `docs/dev/POC-PHASE2-L.md`(L 단계), T 단계는 `docs/dev/POC-PHASE2-T.md` |

## 3. 작업

### L0. R3 빌드 체계 (첫 `*-wasm` crate)
- `crates/ontology-wasm`(cdylib+rlib, `wasm-bindgen` **0.2.130** 고정, I/O·시계·난수 없음 — ADR-0011 §2.1)
- `pnpm-workspace.yaml`에 `workers/*`, `wasm-bindgen-cli` 버전 = crate 버전 정확히 일치(설치·검증 방법 기록)
- CI: `rust` job에 `ontology-wasm` wasm32 빌드, `ts` job에 생성물 빌드 후 `workers/*` typecheck·test. `--target`(`web`/`bundler`)은 wrangler 번들링으로 확정해 기록
- 완료 기준: 로컬·CI 정의에서 wasm 생성 → Worker 번들 성공, check-ci-policy 갱신

### L1. C1′-local — Ontology Worker → PG (AP-007 §8 C1′)
- `workers/ontology`(TS 껍데기): Hyperdrive 바인딩(로컬 연결 문자열 → Docker PG17), 요청 = 합성 이벤트, Wasm `plan()` → 부록 A 레지스터 연산을 **한 트랜잭션**에서 적용, 사용자별 `pg_advisory_xact_lock`, `SET LOCAL app.user_id` + `app.current_user_id()` RLS(비소유 런타임 역할)
- 검증: AP-003 P1(순서 무관 결정성) 재확인 — Worker 경유 결과 = `Graph` 접기 결과(ontology-pgdiff 덤프 재사용), 범위 미설정 시 42501, 타 사용자 0행
- 기록: 요청당 DB 왕복 수, 로컬 지연(참고값), Wasm 번들 크기·초기화 시간

### L2. C2-local — IdP Worker OIDC 적합성 (AP-007 §8 C2, D-007)
- `workers/idp`: Better Auth + `@better-auth/oauth-provider`(+ passkey는 로컬 한계 기록), 저장 = PG `idp` DB(로컬)
- 검증: OIDC Discovery 문서, Code + PKCE, `id_token`의 `nonce`·`aud`·`iss`·서명, JWKS 회전 — 가능한 범위에서 OpenID 적합성 항목 대조표 작성
- **게이트**: Better Auth의 OIDC 범위가 표준 요건을 못 채우면 **직접 구현하지 않고 중단·보고**(AP-007 §4 C2 실패 규칙 → IdP 컨테이너 예외 재상정)
- 새 의존성(Better Auth 등)은 사유·대안·유지보수·3일 규칙 + `check-web-deps` 금지 목록과 충돌하지 않는지 확인(`apps/web`에 들어가면 안 됨 — IdP Worker 전용)

### T1. G1b — Owner PC PG + Tunnel (D-003 이후, Owner 작업 선행)
- Owner 작업(체크리스트는 Architect가 §4에 작성): PC에 PostgreSQL 17, `cloudflared` Tunnel, Hyperdrive 사설 DB 구성(Access 서비스 토큰 등), 측정 Worker 배포는 CI 경유(D-034 하이브리드)
- Dev: 측정 Worker·DO(`locationHint: apac-ne`) 코드, 합성 데이터는 Worker가 DB 안에서 `generate_series`로 생성(C4), 결과 JSON
- 판정: AP-008 G1b 기준(10⁵ 노드 2·3홉 종단 간 p95 ≤ 300 ms, 왕복 수·콜드/웜·동시 1/10) — 통과만 유효

## 4. 기술 제약 (Architect 보강 완료 2026-12-14)

**원문: [`docs/architecture/briefs/DEV-POC-LOCAL-02-constraints.md`](../../architecture/briefs/DEV-POC-LOCAL-02-constraints.md)** — Dev는 이 문서를 기준으로 L0~L2 진행. 요지:

| 단계 | 제약 |
|---|---|
| L0 | `wasm-bindgen = "=0.2.130"`, 정상 의존성 = `ontology-core`·`wasm-bindgen`·`serde_json`만, 거친 API 3개·panic 경로 금지 / CLI `cargo install --locked`, 빌드 첫 줄에서 `Cargo.lock` 버전과 불일치 시 실패 / `--target web` + `.wasm` import + `initSync` 1순위(bundler는 플러그인 없이 될 때만, dry-run 비교 기록 후 고정) / `workers/*` 테스트는 `node:test` + wrangler 내장 로컬 실행 API(vitest-pool-workers 불허) / `check-web-deps`에 `@dokyeong/worker-*` 추가 |
| L1 | 로컬 Hyperdrive = `localConnectionString`(또는 환경 변수) 직접 연결 — 쿼리 캐시 없음(문서), 풀링 미재현(추론, 확인 필요) / 보정: PgBouncer 트랜잭션 모드 변형 1회로 `SET LOCAL` 범위 누수 0·미설정 42501 확인 / 판정 가능: 기능 정합·RLS·왕복 수·Wasm 크기, 불가: 지연 SLO·풀링·캐시 |
| L2 | OIDC 대조 11항목(Discovery RS256, PKCE S256만, redirect 정확 일치, `id_token` nonce·aud·kid, 코드 1회용, JWKS 회전 등) / **①②③⑤⑦ 중 하나라도 불통과 → 중단·보고** / Passkey는 localhost + Playwright 가상 인증기, 실도메인은 T 이후 |
| T1 | Workers VPC 서비스 우선(Free 제공 확인 필요, 불가 시 Tunnel + Access 서비스 토큰) / 인바운드 포트 0, PG localhost 바인딩, `pg_hba` scram·PoC 전용 역할(trust 금지) / Tunnel은 측정 중에만, 종료 후 전부 삭제 / Owner 체크리스트 7단계(원문) / 통과만 유효 |

## 5. 순서·인계

1. HP-034 minor(m1·m2) 마무리 → **L0 → L1** → HP-035(공개 홈 성능) → **L2** → (D-003 이후) T1
2. 인계: 단계마다 `docs/dev/handoffs/DEV-HANDOFF-<date>-HP-029-<단계>.md` + send_message로 PO 세션에 보고
