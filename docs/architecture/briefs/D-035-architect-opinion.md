# D-035 무료로 시작하는 경로 — Architect 검토 의견

> Architect agent, 2026-12-14. 대상: PO 요청(PM 1차 조사·권고: **Supabase Free 서울 + Hyperdrive + Workers Free로 C1′·G1b(10⁵ 노드) 선행, PlanetScale D1 게이트는 유료 전환 결정 때**). 근거: AP-007 §2·§8, ADR-0003 §1·§10, D-029·D-030·D-031, AP-008 §7, POC-G1A.

## 0. 결론
- **PM 권고에 동의한다(조건부).** Supabase 서울은 AP-007의 2순위 후보이고 D-030(하부 클라우드 AWS인 관리형 SaaS 허용)·D-029(저장 원본 서울)·ADR-0003 §10(Hyperdrive 경유)과 충돌하지 않는다.
- **조건 4개**: (1) **PoC 전용** — 실제 사용자 데이터 금지(Free는 PITR 없음, 7일 무활동 일시 정지 → ADR-0003 §1 "HA + PITR" 미충족), (2) 연결은 **Direct(IPv6) 우선, 불가 시 Supavisor 세션 모드(5432)** — 트랜잭션 모드(6543) 금지, (3) **Supabase Data API(PostgREST) 비활성화** 또는 우리 스키마를 노출 스키마에서 제외, (4) Free 인스턴스의 측정값은 **보수적 하한**으로만 해석(통과 = 유료에서도 통과, 실패 = 판정 보류).
- PM 권고와 다른 점은 없다. 조건 (2)·(3)·(4)를 보완으로 병기한다.

## 1. ① Hyperdrive ↔ Supabase 연결
| 사실 | 출처 |
|---|---|
| Cloudflare의 Hyperdrive–Supabase 예시는 **Direct 연결 문자열 사용**을 권장(Hyperdrive가 자체 풀링) | [Hyperdrive Supabase 예시](https://developers.cloudflare.com/hyperdrive/examples/connect-to-postgres/supabase) |
| Supabase **Direct 연결은 IPv6**(IPv4는 유료 add-on), **공유 풀러(Supavisor)는 IPv4**, 세션 모드 = 5432, 트랜잭션 모드 = 6543(2025-02-28 이후) | [Supabase 연결 문서](https://github.com/supabase/supabase/blob/master/apps/docs/content/guides/database/connecting-to-postgres.mdx), [Supavisor 변경 공지](https://supabase.com/changelog/32755-supabase-connection-pooler-deprecating-session-mode-on-port-6543-on-february-28-2025), [IPv4/IPv6](https://supabase.com/docs/guides/troubleshooting/supabase--your-network-ipv4-and-ipv6-compatibility-cHe3BP) |
| Hyperdrive의 **IPv6 원본 지원 여부** | 공식 문서에서 확인 못 함 — **확인 필요**(PoC 첫 단계) |
| Supabase는 `verify-full`용 CA 인증서를 대시보드에서 제공, 풀러 호스트에도 `verify-full` 예시 | [SSL Enforcement](https://supabase.com/docs/guides/platform/ssl-enforcement) |
| Hyperdrive는 사용자 CA 업로드 + `verify-full` 지원, **CA 번들(복수 인증서)은 거부** | AP-007 P8 |

| 연결안 | 평가 | 판정 |
|---|---|---|
| **A. Direct(IPv6, 5432)** | Cloudflare 권장. 풀링이 Hyperdrive 한 겹 → 의미 단순 | **1순위** — Hyperdrive IPv6 도달이 확인되면 |
| **B. Supavisor 세션 모드(IPv4, 5432)** | 이중 풀링이지만 세션 모드는 "Hyperdrive 원본 연결 1개 = Supavisor 세션 1개"로 고정되어 사실상 통과 경로. 위험은 Free 풀러의 클라이언트 연결 상한(**확인 필요**)과 Hyperdrive 원본 연결 수의 관계 — 상한 초과 시 연결 오류 | **2순위**(A 불가 시) |
| C. Supavisor 트랜잭션 모드(6543) | 트랜잭션 풀링이 두 겹. `SET LOCAL`은 트랜잭션 범위라 동작은 하지만, Hyperdrive의 prepared statement 처리와 트랜잭션 모드 풀러의 상호작용이 불확실 | **금지** |

- **RLS `SET LOCAL`**: 우리 규칙은 "트랜잭션 안에서만, 세션 상태 비의존"(ADR-0003 §10, SEC-25)이므로 A·B 모두 호환. `app.current_user_id()`가 빈 문자열 잔존을 오류로 처리하므로 풀러 재사용에도 fail-closed(POC-G1A §5-1).
- **verify-full**: Supabase CA가 단일 인증서이면 Hyperdrive 업로드 가능, 번들이면 루트 1개만 추출(**확인 필요** — PoC 단계 2).
- **보완(조건 3)**: Supabase는 기본으로 Data API(PostgREST)를 공개 키로 노출한다. 우리 경계(ADR-0006 — 데이터 접근은 Worker 경유)를 지키려면 **Data API 비활성화** 또는 우리 테이블을 노출 스키마(`public`)가 아닌 전용 스키마에 두고 노출 목록에서 제외한다. RLS `FORCE`가 2차 방어.

## 2. ② D1 게이트 5개 — Free에서 검증 가능 여부 (Supabase 기준으로 재해석)
| AP-007 D1 게이트 | Free에서 | 비고 |
|---|---|---|
| 1. 서울 리전 상태(SLA·지원) | **부분** — 리전 선택·동작은 확인 가능, SLA는 유료 플랜 문서로만 | PlanetScale "서울 beta" 문제는 Supabase에 해당 없음(서울 일반 제공) |
| 2. 저장 데이터 암호화 | **가능(문서 확인)** — 플랜 무관 항목 | 제공자 보안 문서 확인 |
| 3. Hyperdrive `verify-full` + mTLS/IP 제한 | **`verify-full` 가능**, IP 제한·mTLS는 Supabase 네트워크 제한 기능(플랜별 — **확인 필요**) | §1 단계 2 |
| 4. PITR 복원 실측 | **불가** — Free에 PITR 없음 | 유료 전환 결정 때 |
| 5. pgvector 버전 | **가능** — `SELECT extversion FROM pg_extension WHERE extname='vector'` | 0.8 이상이면 ADR-0003 §3.3 원안 사용 가능 |
| (추가) Hyperdrive IPv6 원본 도달 | **가능** — PoC 첫 단계 | §1 |

## 3. ③ G1b를 500 MB 안에서 할 수 있는가
POC-G1A(4명·노드 1.31M·간선 6.55M, 같은 테이블) 실측 크기에서 행당 크기를 구해 10⁵ 노드 사용자 1명으로 환산(추정):

| 객체 | G1a 실측 | 행당 | 10⁵ 노드(간선 5×10⁵) |
|---|---|---|---|
| relations 테이블 | 1,454 MB / 6.55M | ≈ 222 B | ≈ 111 MB |
| PK | 399 MB | ≈ 61 B | ≈ 30 MB |
| INCLUDE 인덱스 2개(채택안) | 525 MB × 2 | ≈ 80 B × 2 | ≈ 80 MB |
| entities | 186 MB / 1.31M | ≈ 142 B | ≈ 14 MB |
| **합계** | | | **≈ 235 MB**(INCLUDE 인덱스만), 비INCLUDE 인덱스까지 두면 ≈ 265 MB |

- **10⁵ 노드: 가능**(여유 약 2배). 2×10⁵ 노드 ≈ 470 MB로 한도에 근접 → 하지 않는다. **10⁶ 노드(상위 1% 가정)는 Free에서 불가** → 유료 전환 결정 때.
- 시스템 카탈로그·WAL·통계 여유를 남기려고 적재 후 `pg_database_size` 확인, 400 MB 초과 시 중단.
- AP-003 부록 A 레지스터 스키마(C1′)는 이벤트 수천 건 규모라 크기 문제 없음.

## 4. ④ 충돌 검토
| 기준 | 판정 |
|---|---|
| D-030(관리형 SaaS 허용, 하부 AWS/GCP) | 일치 — Supabase 서울 = AWS ap-northeast-2 |
| D-031(PlanetScale PoC) | 충돌 아님 — **무료 선행 단계**로 위치. 유료 전환 시 Supabase Pro vs PlanetScale을 D1 게이트(PITR 포함)로 다시 비교. 표준 PG라 전환 비용 낮음 |
| D-029(저장 원본 서울) | 일치 |
| ADR-0003 §1(HA + PITR) | **PoC 한정이면 충돌 없음** — Free는 운영 요건 미충족이므로 실사용자 데이터 금지(조건 1) |
| ADR-0003 §10(Hyperdrive, 캐시 끔, `verify-full`, RLS) | 일치 — 단 연결안 A/B 선택(§1)과 Data API 비활성화(조건 3) 추가 |
| AP-008 G1b(종단 간 판정) | 일치 — Free 공유 인스턴스는 성능이 낮을 수 있어 **통과는 유효, 실패는 판정 보류**(조건 4) |
| D-034 의견 C3(서울 근처 DO에서 측정) | 그대로 적용 |
| Hyperdrive Free 한도(일 100,000 쿼리, 리셋 00:00 UTC) | G1b(조건당 수백 회)·C1′에 충분 — [Hyperdrive pricing](https://developers.cloudflare.com/hyperdrive/platform/pricing) |

## 5. PoC 진행 순서(제안)
1. Hyperdrive → Supabase Direct(IPv6) 연결 시도 → 실패 시 세션 모드(5432)
2. `verify-full`(Supabase CA 업로드), Data API 비활성화 확인
3. 스키마 적용(AP-003 부록 A + `app.current_user_id()`), 비소유 런타임 역할, RLS 확인(P-D5 재사용)
4. C1′(Worker + `ontology-wasm` → PG), G1b 10⁵ 노드(DO `apac-ne` 측정)
5. 결과로 유료 전환 결정(D-031 재평가: PITR·성능·연결 상한)
