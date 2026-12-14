# REVIEW-HP-034 — `apps/web` 금지 의존성 검사·cargo-audit 보조 실행

- 리뷰어: Architect agent, 2026-12-14 · 대상: PO 브랜치 `932b069`(병합)·`6d75653`, [DEV-HANDOFF-HP-034](../../dev/handoffs/DEV-HANDOFF-2026-12-14-HP-034.md), [RUST-ADVISORIES](../../dev/RUST-ADVISORIES.md)
- 기준: ADR-0006 E2, ADR-0011 §6, ADR-0013, BASELINE SEC-08·SEC-09·SEC-42

## 1. 판정: **승인** — blocker 0, major 0, minor 2(규칙 보강·체크섬 교차 확인)

## 2. ① `check-web-deps.ts` 규칙 범위
| 질문 | 판정 |
|---|---|
| 엄격 방식(직접·dev·간접 모두 차단) | **수용** — `apps/web`은 정적 export + Gateway 호출만(ADR-0006 §3)이라 dev·간접 경로로도 DB·KMS·토큰 라이브러리가 들어올 이유가 없다. 오탐 시 규칙 수정 MR(Architect 리뷰)로 처리 |
| `jose` 제외 | **수용** — 범용 JOSE/JWT 구현이라 토큰 *발급·교환* 라이브러리가 아니며, 많은 무해한 의존성의 전이로 들어와 오탐이 크다. `jose`를 쓰는 OAuth 클라이언트(`openid-client` 등)는 이미 상위에서 차단 |
| `supabase` 분류(`db-driver`) | **수용하되 확장(m1)** — `supabase-js`·`postgrest-js`는 DB 데이터 API 클라이언트라 `db-driver`가 맞다. 다만 `@supabase/auth-js`(토큰) 등 같은 스코프의 다른 패키지도 같은 이유로 금지 대상이므로 **`@supabase/*` 스코프 전체**로 바꾼다 |
| 추가 규칙(m1) | `oauth-token`에 **`better-auth`·`@better-auth/*`**(IdP Worker 전용 — AP-007 §4), **`@cloudflare/workers-oauth-provider`** 추가. 모두 `apps/web`에 있으면 경계 위반 |

**ADR-0006 E2 개정**: 이번 리뷰에서 E2 문구를 "금지 목록의 원천 = `scripts/ci/check-web-deps.ts`의 `FORBIDDEN`, 직접·dev·간접 의존성 모두, 변경은 Architect 리뷰 MR"로 개정했다(예시 5개는 유지).

## 3. ② cargo-audit 0.23.0 바이너리(TOFU)
| 안 | 평가 |
|---|---|
| 현행: 최초 내려받은 파일의 SHA-256 고정(TOFU) | 실행 위치가 **주간 예약 job `audit:weekly`뿐**이고 이 job에는 배포 토큰·시크릿이 없으며, 판정 게이트는 cargo-deny(공식 `.sha256` 대조)다. 변조 바이너리의 영향은 "보조 보고서 왜곡 + runner 내 코드 실행(시크릿 없음)"으로 제한 |
| `cargo install --locked` | crates.io 체크섬으로 소스 검증 — 더 강함. 대신 매주 소스 빌드(수 분) → 월 compute 분 소모(D-022) |

**결정: 현행 유지 + 교차 확인 1회(m2)**. Dev가 GitHub 릴리스 API의 자산 `digest` 필드(GitHub가 업로드 시 계산한 SHA-256 — 제공 여부 **확인 필요**)와 고정값을 대조해 `RUST-ADVISORIES.md`에 기록한다. 일치하면 TOFU가 아니라 "제공자 계산값 대조"로 표기를 바꾼다. `digest`가 없거나 불일치하면 `cargo install --locked cargo-audit@0.23.0`로 전환한다. 버전 상향 때마다 같은 절차.
예외 목록을 `deny.toml` 하나로 통합한 것은 **수용**(단일 원천).

## 4. 후속
| ID | 내용 | 담당 |
|---|---|---|
| m1 | `@supabase/*` 스코프화, `better-auth`·`@better-auth/*`·`@cloudflare/workers-oauth-provider` 추가 + 단위 테스트 | dev |
| m2 | cargo-audit 자산 `digest` 교차 확인·기록(또는 `cargo install --locked` 전환) | dev |
