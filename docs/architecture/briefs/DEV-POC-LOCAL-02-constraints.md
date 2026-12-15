# DEV-POC-LOCAL-02 §4 기술 제약 (Architect 보강)

> Architect agent, 2026-12-14. 대상: [`docs/pm/briefs/DEV-POC-LOCAL-02.md`](../../pm/briefs/DEV-POC-LOCAL-02.md) §4. Architect는 `docs/pm/**`를 수정하지 않으므로 이 문서가 §4 본문이다(PO가 브리프에 링크).
> 근거: ADR-0011 §2.1·§4.2, ADR-0003 §3.3·§10, AP-003 부록 A, AP-007 §4·§8, AP-008 §7, D-034·D-035 Architect 의견, BASELINE SEC-25·SEC-44. 사실은 2026-12-14 조회, 미확인은 **확인 필요**.
> 이 이름·값은 그대로 쓴다. 따를 수 없으면 구현하지 말고 사유를 인계 문서에 남긴 뒤 Architect 확인을 받는다.

## L0 — R3 빌드 체계 (첫 `*-wasm`)

| ID | 제약 |
|---|---|
| L0-1 | `crates/ontology-wasm`: `crate-type = ["cdylib", "rlib"]`, 정상 의존성 = `ontology-core` + `wasm-bindgen = "=0.2.130"`(**정확 버전 `=`**) + `serde_json`(정규 직렬화 — AP-003 부록 A §2). `serde-wasm-bindgen`·`js-sys`·`web-sys` 등 추가 금지(경계는 문자열·바이트) |
| L0-2 | 노출 API는 거친 단위 3개로 시작: `plan_events(owner_id, events_json) -> plan_json`(이벤트 배열 → 이벤트별 `{row, canonical_bytes, ops}`), `resolve_canonical(edges_json, rejections_json) -> json`, `golden_check() -> string`(빌드 확인용). 오류는 `{"error":{"code","message"}}` JSON 반환 — **panic 경로 금지**(wasm32 panic = abort) |
| L0-3 | **CLI 일치 검증**: `wasm-bindgen-cli`는 `cargo install --locked --version 0.2.130 wasm-bindgen-cli`로 설치. 빌드 스크립트 첫 줄에서 `wasm-bindgen --version`의 버전과 `Cargo.lock`의 `wasm-bindgen` 버전(`cargo metadata --format-version 1 --locked`로 추출)을 비교해 **다르면 즉시 실패**. CI에서는 `.cargo-home` 캐시에 CLI를 두고 버전 확인 후 재사용 |
| L0-4 | **`--target` 결정 기준**: 1순위 `--target web` + Worker에서 `.wasm`을 모듈로 import(wrangler의 CompiledWasm 규칙)한 뒤 **`initSync({ module })`** 로 동기 초기화 — 최상위 `await`·네트워크 fetch 없음, 번들러 플러그인 불필요. `--target bundler`는 wrangler(esbuild)가 wasm ESM 통합을 플러그인 없이 처리할 때만 허용. 결정 실험: 두 방식으로 `wrangler deploy --dry-run` 번들 성공 여부·초기화 시간·번들 크기 비교 → 결과를 인계 문서에 기록하고 하나로 고정 |
| L0-5 | 크기 기록: `wasm-opt` 없이 release 크기, Worker 번들 전체 크기. **한도(2026-12-15 확인)**: Cloudflare 2026-09-04 변경으로 압축 후 크기 검사(Free 3 MB·Paid 10 MB)가 **폐지**되고 **비압축 64 MiB(전 플랜)**만 검사 — [changelog](https://developers.cloudflare.com/changelog/post/2026-09-04-increased-worker-size-limit/), [limits](https://developers.cloudflare.com/workers/platform/limits)(구 문구 잔존 — 판본 상충). L0 실측 453.86 KiB(gzip 145.86 KiB) = 64 MiB의 약 0.7%(구 기준으로도 3 MB의 약 5%) → **크기 여유 충분**. 실제 제약은 **시작 시간 1초**(번들이 클수록 증가 — `initSync` 포함 측정 기록)와 **메모리 128 MB/isolate**. `wasm-opt`(binaryen)는 시작 시간이 0.5초를 넘을 때만 도입 |
| L0-6 | **`workers/*` 테스트 방식 — 새 테스트 프레임워크 도입하지 않음**: 순수 TS 로직은 기존 `node:test`, Worker 통합 시험은 **이미 lockfile에 있는 `wrangler`의 프로그래매틱 로컬 실행 API**(workerd 기반, 예: `unstable_startWorker` — 이름·안정성 **확인 필요**)로 띄워 `fetch` 요청. `@cloudflare/vitest-pool-workers`(0.23.0, 2026-10-07)는 **vitest ^4를 요구**해 vitest 최신(5.1.2)과 어긋나고 새 의존성 트리가 크다 → **지금은 불허**. 위 API로 불가능한 시험이 확인되면 사유와 함께 Architect에 재요청 |
| L0-7 | **CI 배치 — 결정(2026-12-14): 제안 A, 별도 job 2개**. ① `wasm:ontology`(check stage, RUST 이미지, `saas-linux-small-amd64`, timeout 15m): CLI 일치 검사(L0-3) → `ontology-wasm` wasm32 release → `wasm-bindgen` → `workers/ontology/generated/`를 artifact(`expire_in: 1 day`)로. ② `workers`(e2e 전 build stage 또는 check stage 후속, NODE 이미지): `needs: wasm:ontology`(**optional 아님**) → `workers/*` typecheck·test. **두 job 같은 rules**: WEB · (MR·MAIN) + `changes`: `workers/**/*`, `crates/ontology-core/**/*`, `crates/ontology-wasm/**/*`, `crates/domain-core/**/*`, `Cargo.lock`, `rust-toolchain.toml`, `pnpm-lock.yaml`, `package.json`, `pnpm-workspace.yaml`, `tsconfig.base.json`, `packages/**/*`(workers가 쓰는 공용 패키지), `.gitlab-ci.yml` — 같은 조건이라 `workers`가 생기면 `wasm:ontology`도 반드시 생김(테스트 누락 없음). 캐시: cargo 캐시 `pull`(rust job과 같은 키) + **CLI 전용 캐시**(`key: wasm-bindgen-cli-0.2.130`, 경로 `.cargo-home/bin/wasm-bindgen`, 버전 확인 후 재사용 — 미스 시 `cargo install --locked`). 중복 제거: `rust` job은 `ontology-core` wasm32 빌드(AC-O-01)만 유지하고 `ontology-wasm`은 빌드하지 않음. `REQUIRED_JOBS`·`check-ci-policy.ts`에 두 job 추가 + 규칙 동일성 검사. 제안 B는 ts 전용 변경에서 workers 시험이 빠져 **불채택**(CLAUDE.md §4 테스트 skip 금지). **CI 시간(추정, 첫 실측으로 확정)**: CLI 캐시 적중 시 `wasm:ontology` 약 1~2분 + `workers` 약 1분, 캐시 미스 1회 +2~3분 — 해당 경로 변경 파이프라인에서만 실행되므로 월 영향은 작음(D-022 기록 대상) |
| L0-8 | `pnpm-workspace.yaml`에 `workers/*`. 각 Worker 패키지 이름 `@dokyeong/worker-<name>`, `private: true`. `workers/*`는 `apps/web`의 `check-web-deps` 대상이 아님(경계가 다름) — 반대로 `apps/web`이 `workers/*` 패키지를 의존하지 못하게 `check-web-deps`에 `@dokyeong/worker-*` 추가 |

## L1 — C1′-local (`wrangler dev` + 로컬 Hyperdrive → Docker PG 17)

| ID | 제약·사실 |
|---|---|
| L1-1 | 로컬 연결: `wrangler dev`(로컬 모드)는 Hyperdrive 바인딩에 **`localConnectionString`(또는 `CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_<BINDING>` 환경 변수 — 변수가 우선)으로 DB에 직접 연결**한다. 연결 문자열은 `.dev.vars`·환경 변수로만, 커밋 금지 — [Hyperdrive local development](https://developers.cloudflare.com/hyperdrive/configuration/local-development) |
| L1-2 | **로컬과 실제의 차이**: (a) **쿼리 캐시 없음**(문서 명시), (b) **Hyperdrive 연결 풀링 미재현**(직접 연결 — 문서 문구로부터의 추론, **확인 필요**), (c) 엣지 위치·네트워크 지연 없음, (d) Hyperdrive의 prepared statement 처리·연결 재사용 방식이 실제와 다를 수 있음 |
| L1-3 | **풀링 차이를 보정하는 시험 규칙**: 실제 Hyperdrive는 트랜잭션 단위로 원본 연결을 재사용한다. 로컬에서 같은 위험(세션 상태 누수)을 드러내려고 **PG 앞에 트랜잭션 모드 풀러(PgBouncer, Docker, 이미지 digest 고정)를 두는 변형 시험**을 1회 수행 — `SET LOCAL`·`app.current_user_id()`가 연결 재사용에도 범위를 넘지 않음(교차 사용자 0행, 미설정 42501)을 확인. PgBouncer는 시험 도구이며 운영 경로 아님 |
| L1-4 | 트랜잭션 형태 고정: `BEGIN` → `SELECT set_config('app.user_id', $1, true)` → (병합 시) `pg_advisory_xact_lock` → 이벤트 행 + 레지스터 연산 → (병합 시) `RefreshCanonical` → `COMMIT`. **세션 수준 `SET` 금지**, 드라이버의 자동 prepared statement 사용 여부 기록 |
| L1-5 | DB 역할: 마이그레이션 역할(소유자)과 런타임 역할(비소유·`NOBYPASSRLS`·`NOSUPERUSER`) 분리, Worker는 런타임 역할로만 접속. 시작 시 현재 역할·`rolbypassrls`·`rolsuper` 단언(REVIEW-HP-033-PGDIFF m1과 같은 방식) |
| L1-6 | TS PG 드라이버: Hyperdrive 공식 예시가 쓰는 드라이버 중 1개(`pg` 또는 `postgres`)로 통일하고 사유 기록. **`apps/web`에는 들어가면 안 됨**(`check-web-deps`가 차단) |
| L1-7 | **로컬 결과로 판정할 수 있는 범위**: ✓ 기능 정합(Worker 경유 결과 = `Graph` 접기, P1 재확인), ✓ RLS·트랜잭션 의미, ✓ 요청당 DB 왕복 수, ✓ Wasm 크기·초기화 시간. ✗ 지연 SLO(T1 판정 아님 — 로컬 지연은 참고값), ✗ Hyperdrive 풀링·캐시 동작(→ T 단계), ✗ 엣지 메모리 압박(로컬 workerd 한도 재현 여부 **확인 필요**) |

## L2 — C2-local (IdP Worker, Better Auth)

| ID | 제약 |
|---|---|
| L2-1 | 패키지: `better-auth`·`@better-auth/oauth-provider`·`@better-auth/passkey` **1.7.x 정확 버전**(3일 규칙), `workers/idp` 전용. 저장 = PG `idp` DB(로컬), 런타임 역할 분리(L1-5와 같은 규칙) |
| L2-2 | **OIDC 적합성 대조표**(각 항목 통과/불통과/해당 없음 + 근거 요청·응답 기록): ① Discovery `/.well-known/openid-configuration` — `issuer`(정확 일치), `authorization_endpoint`, `token_endpoint`, `jwks_uri`, `response_types_supported`에 `code`, `subject_types_supported`, `id_token_signing_alg_values_supported`에 **`RS256` 포함**(OIDC Core 필수), `code_challenge_methods_supported`에 `S256` ② Authorization Code + **PKCE S256만**(plain·PKCE 없음 거부) ③ `redirect_uri` **정확 일치**(부분·와일드카드 거부) ④ `state` 반환 ⑤ `id_token`: JWS 서명·헤더 `kid`, 클레임 `iss`·`sub`·`aud`(=client_id)·`exp`·`iat`·**`nonce`**(요청 값과 일치) ⑥ 토큰 엔드포인트 클라이언트 인증(기밀 클라이언트 = Gateway, `client_secret_basic` 또는 `private_key_jwt`) ⑦ 인가 코드 1회용·짧은 만료(재사용 거부) ⑧ JWKS 회전(새 `kid` 추가 → 구 키로 서명된 토큰 검증 유지 기간) ⑨ UserInfo 엔드포인트 ⑩ 오류 응답 형식(`error`, `error_description`) ⑪ implicit·hybrid 흐름 비활성 |
| L2-3 | 검증 수단: 직접 작성한 시험(표준 OIDC 클라이언트 라이브러리 1개를 **테스트 dev 의존성으로만**, 예: `openid-client` — `apps/web` 금지 목록과 무관한 `workers/idp` 시험 범위). OpenID 공식 적합성 도구(conformance suite)는 무거워 이번 범위 밖 — 공개 전 재검토 |
| L2-4 | **게이트**: ①·②·③·⑤(`nonce`·`aud`·서명)·⑦ 중 하나라도 불통과면 **우회 구현 금지**, 중단·보고(AP-007 §4 → IdP 예외 재상정) |
| L2-5 | **Passkey 로컬 한계**: 브라우저는 `localhost`를 보안 컨텍스트로 취급해 RP ID `localhost`로 등록·인증 가능. Playwright(Chromium)의 **가상 인증기**(CDP WebAuthn)로 등록·로그인 흐름 자동 시험 가능. 불가: 실도메인 RP ID(`auth.<도메인>` — D-003 이후), 플랫폼 인증기·동기화 패스키, 교차 기기 흐름 → T 단계 이후 |

## T1 — G1b (Owner PC PG 17 + `cloudflared` Tunnel + Hyperdrive 사설 DB)

### 보안 구성
| ID | 제약 |
|---|---|
| T1-1 | **연결 방식 = Workers VPC 서비스**(Hyperdrive 사설 DB 권장 방식, 2026-04-29): Tunnel + VPC Service(TCP)를 만들고 그 ID를 Hyperdrive에 지정 — Access 애플리케이션·서비스 토큰 불필요. Workers VPC의 Free 플랜 제공 여부 **확인 필요** → 불가하면 **Tunnel + Access 서비스 토큰** 방식(구 방식): Access 애플리케이션으로 Tunnel 호스트명을 보호, 서비스 토큰은 Hyperdrive 구성에만 — [Hyperdrive VPC](https://developers.cloudflare.com/hyperdrive/configuration/connect-to-private-database-vpc/), [Tunnel 방식](https://developers.cloudflare.com/hyperdrive/configuration/connect-to-private-database) |
| T1-2 | **PC 노출 범위**: 인바운드 포트 0(공유기 포트포워딩·방화벽 허용 규칙 추가 금지), `cloudflared`는 아웃바운드 연결만. PG `listen_addresses = 'localhost'`(Docker면 `-p 127.0.0.1:5432:5432`로만 바인딩). Tunnel은 `localhost:5432` 한 곳만 공개(다른 서비스 금지) |
| T1-3 | **PG 인증·역할**: `pg_hba.conf`는 `host <poc_db> <runtime_role> 127.0.0.1/32 scram-sha-256`(+ `::1/128`)만, `trust` 금지. 런타임 역할 = 비소유·`NOBYPASSRLS`·`NOSUPERUSER`·`CONNECTION LIMIT` 지정, PoC 전용 DB·역할(다른 로컬 DB 접근 불가). 비밀번호는 Hyperdrive 구성에만 입력 |
| T1-4 | **TLS**: Workers VPC/Tunnel 구간은 Cloudflare가 암호화. PG 자체 TLS는 PC 내부 홉(localhost)이라 필수 아님 — 단 Workers VPC 사용 시 "TLS는 VPC Service 쪽에서 관리"(mTLS 불가) 제약 준수 |
| T1-5 | **데이터**: 합성 데이터만(측정 Worker가 `generate_series`로 생성 — D-034 C4). 측정 종료 후 DB 삭제 |
| T1-6 | **수명**: Tunnel은 측정 시간 동안만 실행(서비스 상시 등록 금지), 끝나면 Tunnel·VPC Service·Hyperdrive 구성·PoC Worker 삭제, Tunnel 토큰 폐기 |
| T1-7 | **자격 증명 위치**: Tunnel 토큰 = Owner PC에만, Cloudflare 배포 토큰 = GitLab CI 변수(`poc` 환경 범위, D-034 C2), Dev 세션에는 어떤 것도 두지 않음(ADR-0005 §4.1) |

### Owner 체크리스트(T1 시작 전)
1. Cloudflare 계정(D-003), Workers VPC 사용 가능 여부 확인(불가 시 Access 방식)
2. PC: PostgreSQL 17(또는 Docker, `127.0.0.1` 바인딩), PoC DB·런타임 역할 생성(스크립트는 Dev가 제공), `pg_hba` scram 설정
3. `cloudflared` 설치(공식 배포본), Tunnel 생성 → `localhost:5432`만 연결, 인바운드 포트 없음 확인
4. VPC Service(또는 Access 앱 + 서비스 토큰) → Hyperdrive 구성 생성(캐시 끔)
5. GitLab CI 변수(PoC 토큰, `poc` 범위) 등록 → 측정 job 수동 실행
6. PC 절전 해제·유선 연결 권장, 측정 중 다른 대용량 전송 중지
7. 종료: T1-6 정리 항목 수행, 완료 회신

### 측정값 해석
- 판정 지표·조건은 AP-008 G1b(10⁵ 노드 2·3홉 종단 간 p95 ≤ 300 ms, 왕복 수·왕복당 지연·콜드/웜·동시 1/10)와 같다. 측정 코드는 DO(`locationHint: "apac-ne"`) 안, 실행 colo 기록(D-034 C3).
- 원본이 가정용 회선·개인 PC이므로 **통과만 유효, 실패는 판정 보류**(관리형 서울 DB는 일반적으로 이보다 유리하다고 보나 **확인 필요**). 실패 시 원인 분해(왕복당 지연·PC 처리 시간)를 기록하고 유료 DB 판단(D-031 재평가)으로 넘긴다.

## 변경 이력
| 일자 | 내용 |
|---|---|
| 2026-12-14 | 신규(§4 보강), L0-7 CI 배치 결정 |
| 2026-12-15 | L0-5 크기 한도 확인(비압축 64 MiB, 압축 검사 폐지), `--target web` 고정 수용(bundler는 실행 시 `__wbindgen_start` 오류 — HP-029 L0) |
