# ADR-0003 데이터 저장소: PostgreSQL 중심, 서비스별 소유, 이벤트 기반 Ontology

- 상태: **Accepted** — §1~§4 원칙·모델(Owner 결정 D-001a·D-001e·D-001f) / **Proposed** — §5 관리형 제공자·리전·KMS 제공자(D-006 미결), §3·§4 중 `Proposed` 표기 세부
- 일자: 2026-12-12 (개정 2 — v2 D1/Durable Objects 안 대체)
- 결정자: Owner (Architect 초안, PM 리뷰)
- 관련 Duet: D-001a(v3: PostgreSQL + pgvector), D-001b(마이크로서비스), D-001d(L1), D-001e·D-001f(AP-002 §3.1 데이터 소유·Ontology 모델 고정), **D-006(제공자 — 미결)**
- 관련: ADR-[0002](0002-application-stack.md), [0004](0004-auth-and-token-security.md), [0007](0007-runtime-platform.md), [0009](0009-local-compute-l1-hybrid.md), BASELINE SEC-18·SEC-20·SEC-25

## 1. 결론

| 항목 | 결정 | 상태 |
|---|---|---|
| 기본 저장소 | **관리형 PostgreSQL**(HA + PITR), 서울 리전 우선 | 엔진 Accepted(D-001a) / 제공자 Proposed(D-006) |
| 데이터 소유 | **서비스별 DB(또는 스키마) + 서비스별 DB 계정**. 타 서비스 DB 직접 접근 금지, 계약(ADR-0008)·이벤트로만 교환 | Accepted (AP-002 §3.1) |
| 클러스터 배치 | 초기에는 1개 클러스터 안에서 서비스별 DB·계정 분리. **token-vault만 별도 클러스터** | Accepted (AP-001 §2.2, AP-002 승계) |
| Ontology 모델 | **전역 고유 ID + 이벤트 기반 변경 기록(append-only) + Provenance 필수** | Accepted (AP-002 §3.1) |
| 벡터 검색 | **pgvector**(search 서비스 소유 DB) | Accepted (D-001a) |
| 테넌트 격리 | 모든 사용자 데이터 행에 `user_id`, 애플리케이션 계층 강제 + PostgreSQL RLS 이중 방어 | 원칙 Accepted(CLAUDE.md §4) / RLS 방식 Proposed |
| 그래프 DB | 도입하지 않음. PostgreSQL 기반 그래프 질의가 성능 목표 미달 시 별도 ADR | Accepted (AP-002 §3.3 트리거) |

## 2. 서비스별 데이터 소유 (초안 맵)

| 서비스 | 소유 데이터 | 저장 위치 | 도입 Phase |
|---|---|---|---|
| identity | 사용자 내부 ID, 프로필, 동의 이력, 세션(서버 측), IdP 주체 매핑 | `identity` DB | 2 |
| audit | 감사 이벤트(append-only) | `audit` DB | 2 |
| connector | 연결 메타데이터(제공자, scope, 상태), OAuth 진행 상태 | `connector` DB | 3 |
| token-vault | 래핑된 DEK, 토큰 암호문, 키 버전 | **별도 클러스터** `vault` DB | 3 |
| sync-worker | 소스별 동기화 커서, 작업 상태, Outbox | `sync` DB | 3 |
| ontology | 이벤트 로그, Entity/Relation 프로젝션, Provenance | `ontology` DB | 4 |
| search | 임베딩(pgvector), 검색 메타데이터 | `search` DB | 4 |
| assistant | 대화 기록, 브리핑 산출물 | `assistant` DB | 4 |
| (공통) | 원본 첨부·내보내기 파일 | 객체 저장소(R2, S3 호환 API — 소유 서비스별 버킷/접두어 분리) | 3 |

규칙
- 각 서비스는 런타임 계정(DML만)과 마이그레이션 계정(DDL)을 분리한다. 런타임 계정은 자기 DB 외 접근 권한이 없다(SEC-18).
- 서비스 간 데이터 전파는 **Transactional Outbox → Queue**(at-least-once) + 소비자 멱등 처리. Queue는 `Queue` 포트 뒤에 두고 현재 Cloudflare Queues, 이전 시 SQS/Kafka(ADR-0007).
- 캐시(Redis 등)는 도입하지 않고 시작한다. 측정된 지연·부하 목표 미달 시 트리거 기반 도입(AP-002 §3.3 원칙). Cloudflare KV는 비민감 설정·feature flag만(시크릿·PII 금지).

## 3. Ontology 데이터 모델

### 3.1 고정 원칙 (Accepted, AP-002 §3.1)
| 원칙 | 내용 |
|---|---|
| 전역 고유 ID | 모든 Entity·Relation·Event·Provenance는 조정 없이 생성 가능한 전역 ID를 갖는다. 서버·데스크톱·브라우저 어디서 생성해도 충돌하지 않아야 한다 |
| 이벤트 기반 변경 기록 | 모든 변경은 append-only 이벤트로 기록하고, Entity/Relation 테이블은 이벤트에서 재생성 가능한 **프로젝션**이다 |
| Provenance 필수 | 모든 사실(속성·관계)은 출처를 가진다. 출처 없는 사실은 저장하지 않는다(Instrument의 "Provenance visible" 원칙과 대응) |

### 3.2 세부 설계 (Proposed — Phase 4 착수 전 확정)
| 요소 | 초안 |
|---|---|
| ID 형식 | UUIDv7(RFC 9562) — 시간 정렬, 인덱스 지역성. 생성 시각이 ID에 노출되는 점은 허용 |
| 이벤트 테이블 | `events(event_id, user_id, origin_device_id, hlc, seq, type, subject_id, payload, schema_version, provenance_id)` — `(user_id, seq)` 유일. `payload`는 평문 JSONB 또는 E2EE 모드에서 암호문 `bytea`(§4) |
| 프로젝션 | `entities(user_id, id, type, properties jsonb, version)`, `relations(user_id, id, src_id, dst_id, type, properties, valid_from, valid_to)` — 모든 인덱스는 `user_id`로 시작 |
| Provenance | `provenance(user_id, id, source_system, source_ref, fetched_at, connector_version, transform_version, content_hash, confidence)` |
| 어휘 | schema.org 정렬 타입, JSON-LD 내보내기(v3 §2) |
| 그래프 질의 | 재귀 CTE + 적절한 인덱스. 성능 목표는 Phase 4 측정 후 정의 |
| 스키마 진화 | 이벤트에 `schema_version`, 변환기(upcaster)는 `ontology-core`에 둔다(서버·데스크톱 공용) |

### 3.3 테넌트 격리 구현 (Proposed)
- **컴파일 타임**: 저장소(repository) 포트의 모든 사용자 데이터 메서드는 `UserScope`(검증된 `user_id` newtype) 인자를 필수로 받는다. `UserScope`는 인증 계층에서만 생성 가능.
- **DB 계층(이중 방어)**: 사용자 데이터 테이블에 RLS `FORCE` + 정책 `user_id = app.current_user_id()`(USING·WITH CHECK), 트랜잭션마다 `SET LOCAL app.user_id`. **범위 미설정·빈 문자열은 명시적 오류(SQLSTATE 42501, fail-closed loud)** — 0행 반환으로 조용히 넘어가지 않는다(2026-12-13 개정, POC-G1A §5-1, 근거는 아래).
```sql
-- 스키마 app은 마이그레이션 역할 소유, 런타임 역할은 EXECUTE만
CREATE FUNCTION app.current_user_id() RETURNS uuid
  LANGUAGE plpgsql STABLE SET search_path = pg_catalog AS $$
DECLARE v text := current_setting('app.user_id', true);   -- missing_ok: 미정의 시 NULL
BEGIN
  IF v IS NULL OR v = '' THEN   -- 풀링된 연결에서 SET LOCAL 후 COMMIT하면 '' 잔존(POC-G1A §5-1)
    RAISE EXCEPTION 'tenant scope not set' USING ERRCODE = '42501';
  END IF;
  RETURN v::uuid;
END $$;
-- 모든 사용자 데이터 테이블: ALTER TABLE … ENABLE/FORCE ROW LEVEL SECURITY;
-- CREATE POLICY tenant ON … USING (user_id = app.current_user_id()) WITH CHECK (user_id = app.current_user_id());
```
  - 오류를 택한 근거: (1) 범위 누락은 항상 코드 결함이며, 0행은 "데이터 없음"과 구별되지 않아 결함을 숨긴다, (2) 읽은 뒤 쓰는 로직(중복 판정·존재 확인)이 0행을 "없음"으로 해석해 잘못된 분기로 갈 수 있다, (3) 쓰기는 어차피 WITH CHECK에서 실패하므로 읽기·쓰기 동작이 일관된다, (4) 오류는 집계·경보 대상이 된다. 데이터 비노출(fail-closed)은 두 방식 모두 충족한다.
  - 성능: STABLE 함수는 실행당 1회 평가되어 `user_id` 선두 인덱스 조건으로 쓰인다(예상). **G1a 질의를 이 함수로 재실행해 계획·지연 변화를 확인**(Dev, HP-033 또는 G1b).
  - 기존 문구 `current_setting('app.user_id')::uuid`(missing_ok 없음)는 미정의는 오류지만 빈 문자열은 캐스트 오류(원인 불명확) — 위 함수로 대체. 런타임 계정은 테이블 소유자가 아니며 `BYPASSRLS` 없음.
- **pgvector**: 공유 인덱스에서 `WHERE user_id = $1` 필터와 근사 최근접(HNSW) 결합 시 재현율 저하 가능 → 반복 스캔 옵션(pgvector 0.8 이상 `hnsw.iterative_scan`, 제공자 지원 버전 확인 필요) 또는 사용자 해시 파티셔닝. Phase 4 측정 후 결정.

### 3.4 삭제·보존 (Proposed)
- 계정 삭제 시 전 서비스에 삭제 이벤트 전파 + 각 서비스가 자기 데이터 삭제 후 완료 보고(SEC-14). R2 객체 포함.
- PITR 백업 내 잔존 문제 대응: 원본 콘텐츠(메일 본문 등 민감 원문)는 **사용자별 DEK로 암호화 후 저장**하고, 삭제 시 DEK 파기(crypto-shredding)로 백업 내 사본까지 복호 불가로 만든다. 적용 범위·성능 영향은 Phase 3 설계에서 확정.

## 4. 로컬 우선(L1) 동기화 영향

| 항목 | 결정·영향 | 상태 |
|---|---|---|
| 동기화 단위 | 이벤트(§3.2). 기기 간·서버 간 복제는 이벤트 교환으로 수행 | Accepted (AP-002 §3.1의 귀결) |
| 순서·충돌 | 하이브리드 논리 시계(HLC) 순서. 속성은 HLC 기준 LWW, 관계는 추가/삭제 집합(OR-Set) 의미론. 병합 로직은 `ontology-core` 단일 구현을 서버·데스크톱이 공유해 결과가 결정적이어야 함 | Proposed |
| E2EE 모드 | 사용자가 로컬/하이브리드 모드를 고르면 서버는 **암호문 이벤트**만 저장하고 동기화에 필요한 메타데이터(`user_id`, `device_id`, `seq`, 크기)만 본다 | Accepted (AP-001 §3.2 L1, D-001d) |
| E2EE 모드의 기능 제약 | 서버는 암호문을 해석할 수 없으므로 해당 데이터에 대한 서버 측 검색·비서·아침 브리핑은 불가(데스크톱이 켜져 있을 때만 로컬 처리). 연결 화면·처리방침에 명시 | Accepted (귀결) |
| 데이터 위치 정책 | 사용자 설정(클라우드 / 하이브리드 / 로컬) → ADR-0009 | Accepted (D-001d) |

## 5. 관리형 제공자 (Proposed — D-006)

| 기준 | AWS RDS/Aurora PostgreSQL (서울 ap-northeast-2) | GCP Cloud SQL (서울 asia-northeast3) | 서버리스 PostgreSQL(Neon·Supabase 등) |
|---|---|---|---|
| AWS 이전 경로 정합 | **최상**(ADR-0007 이전 대상과 동일) | 중 | 중 |
| 서울 리전 | 제공 | 제공 | 확인 필요 |
| pgvector | 제공(지원 버전 확인 필요) | 제공(확인 필요) | 제공(확인 필요) |
| KMS 동일 제공자 | AWS KMS | Cloud KMS | 별도 필요 |
| Cloudflare Containers → DB 연결 | 공개 엔드포인트 + TLS + 강한 인증, 또는 Tunnel/사설 연결(§6 확인 필요) | 동일 | 동일 |
| 고정비 | 확인 필요(PM 견적) | 확인 필요 | 확인 필요 |

**Architect 권고(Proposed, 2026-12-13 갱신 3 — D-006·D-028)**: **Hyperdrive 연동 관리형 PostgreSQL — 1순위 PlanetScale Postgres 서울, 2순위 Supabase 서울**([AP-007](../architecture/proposals/AP-007-managed-postgres-hyperdrive.md) §2, 하부 클라우드 해석 D-030). KMS는 D-018로 Secrets Store(ADR-0004 §1 개정 3). 아래 GCP·AWS 권고는 보류(이전 검토용). 이전 갱신: 현재 Phase는 **Google Cloud SQL PostgreSQL(서울) + Cloud KMS**([AP-005](../architecture/proposals/AP-005-non-aws-data-identity.md) §2). 아래 AWS 권고는 AWS 이전 시점의 기준안으로 보류. 이전 권고: AWS RDS for PostgreSQL(서울) + AWS KMS. 단계 구성(Single-AZ → Multi-AZ)·비용 개략·연결 경로는 [AP-004](../architecture/proposals/AP-004-data-identity-providers.md) §2·§4. 근거: AWS 이전 경로(D-001c)와 같은 제공자로 이전 시 데이터 이동이 없고, 토큰 금고 KEK(ADR-0004)와 DB 암호화 키를 같은 KMS 체계에서 관리. 유료 리소스이므로 CLAUDE.md §3 정지 조건 → Owner 결정(D-006) 전 생성하지 않는다.

## 6. 결정의 결과
| 구분 | 내용 |
|---|---|
| 장점 | 가장 전형적인 엔터프라이즈 RDBMS, 트랜잭션·백업·복제 성숙. 표준 SQL로 이식성. 이벤트 로그로 로컬·서버 동기화와 감사·재처리 가능 |
| 비용 | 외부 관리형 DB 고정비. 이벤트 소싱 + 프로젝션의 구현 복잡도. RLS 정책 관리 |
| 되돌리기 | 제공자 교체: 표준 PostgreSQL 덤프/논리 복제 — 중간 비용. 이벤트 모델 폐기: 높은 비용(그래서 지금 고정) |
| 대체된 안 | v2: D1(전역) + 사용자별 Durable Object(SQLite) + Vectorize + KV — **Superseded**(D-001a). 구조적 테넌트 격리는 장점이었으나 Cloudflare 종속·비전형 모델·AWS 이전 불가 |

## 7. 확인 필요 사항
- Cloudflare Containers의 egress IP 고정 여부와 외부 DB 사설 연결 수단 — 2026-12-13 조사: 고정 egress IP·Containers의 비-HTTP 사설 연결 방법 모두 공식 문서에서 찾지 못함 → PoC P1, 결정 후보 D-024([AP-004](../architecture/proposals/AP-004-data-identity-providers.md) §4)
- 서울 리전 pgvector 지원 버전(RDS는 PG 17.1+에서 0.8.0 지원 발표, 서울 실제 버전은 확인 필요), HA·PITR 요금(AP-004 §7)
- 개인정보 국외 이전·보관 위치 관련 법률 검토(ROADMAP R3)

## 8. 변경 이력
| 일자 | 내용 |
|---|---|
| 2026-12-13 | AP-004 연결(Architect): §5 권고에 단계 구성·비용 근거 링크, §7 조사 결과 기록. 상태 변경 없음 |
| 2026-12-13 | AP-005 연결(Architect, D-026): §5 현재 Phase 권고를 Cloud SQL·Cloud KMS(서울)로 갱신, AWS안 보류. 상태 변경 없음 |
| 2026-12-13 | §9 개정 3 초안 추가(Architect, HP-027, D-028): Cloudflare 네이티브 저장소. **Owner 승인 전까지 §1~§5 현행 유지**(Accepted 원칙 변경 사항) |
| 2026-12-13 | Owner 결정 D-006(PG) 반영(Architect, HP-028): §9 개정 3 초안 **불채택** 표기, §10 신설(제공자 Proposed·Hyperdrive 연결·Ontology 원천 = PG), §5 권고 갱신. §1~§4 Accepted 유지 |
| 2026-12-13 | REVIEW-HP-022 반영(Architect): §10 이벤트 무결성(`event_id` 유일 + 내용 해시) 행 추가 |
| 2026-12-13 | §3.3 RLS 정책 식을 `app.current_user_id()`(미설정·빈 문자열 = 오류 42501)로 개정 — POC-G1A §5-1 반영(Architect) |

## 9. 개정 3 초안 — Cloudflare 네이티브 저장소 — **불채택**(Owner 결정 D-006 = PostgreSQL, 2026-12-13)

> 기록 보존용. 아래 내용은 **효력 없음**. 현재 결정: §1~§5(PostgreSQL 중심) + §10(제공자·Ontology 위치).

> 근거·비교: [AP-006](../architecture/proposals/AP-006-cloudflare-native-data-identity.md). 이 절은 **초안**이며, Owner가 D-006에서 승인하면 §1·§2·§3.2·§3.3·§5·§6을 아래로 대체하고 상태를 "개정 3"으로 갱신한다. 승인 전에는 §1~§5가 유효하다.

### 9.1 결론(초안)
| 항목 | 개정 3 |
|---|---|
| 기본 저장소 | **서비스별 D1**(identity·idp·audit·connector·vault) + **사용자별 Durable Object(SQLite)** = 개인 Ontology(이벤트·프로젝션·Provenance) + **Vectorize**(namespace = `user_id`) + **R2**(원문·내보내기, 사용자별 DEK) |
| 데이터 소유 | 유지 — "D1 DB 1개 = 소유 서비스 1개, 바인딩은 소유 Worker에만". 타 서비스는 RPC·이벤트로만 |
| token-vault 격리 | 전용 D1 `vault`, 바인딩 = vault Worker만 |
| Ontology 모델 | **변경 없음**(§3.1, ADR-0012) — 이벤트 로그가 원천 |
| 벡터 | pgvector → **Vectorize**. 인덱스당 namespace 5만 초과 시 사용자 해시 샤딩 |
| 테넌트 격리 | D1: `UserScope` 필수 포트 + 모든 사용자 테이블 질의에 `user_id` 조건(정적 검사·테스트). DO·Vectorize: **구조적 격리**(사용자 = 객체 = namespace). BASELINE SEC-25 개정 필요 |
| 스키마 방언 | SQLite: UUID = `BLOB(16)`, JSON = `TEXT` + `json_*`. 논리 모델(§3.2)은 유지 |
| 삭제·보존 | 계정 삭제 = DO `deleteAll` + D1 행 삭제 + R2 객체·DEK 파기. Time Travel/PITR(30일, 확인 필요) 잔존은 처리방침 고지 + crypto-shredding |
| 위치 | DO·D1 생성 시 `apac-ne` 위치 힌트(최선 노력). **국내 상주 미보장** → D-029 |
| PostgreSQL | **이전 대상**: 이벤트 재생 + D1 덤프 변환 + Hyperdrive 전환기(AP-006 §7) |
| 그래프 DB | 도입하지 않음(유지) |

### 9.2 대체 이력 정정
§6의 "v2(D1 + DO) Superseded" 사유(Cloudflare 종속·AWS 이전 불가)에 대한 대응: (1) 저장소 포트·어댑터 분리, (2) 이벤트 원천 모델로 재생 가능한 이전, (3) 이전 절차·트리거 명시(AP-006 §7). v2와 달리 **PostgreSQL 이전 경로가 문서화된 상태**에서 재채택한다.

### 9.3 확인 필요
- DO·D1 PITR/Time Travel 보존 기간과 삭제 후 잔존 범위
- Vectorize 대량 내보내기 수단, 위치 지정 수단
- R2·Data Localization Suite의 한국 지원 여부

## 10. 제공자·연결·Ontology 저장 위치 (Proposed — D-006 후속, HP-028)

> 근거: [AP-007](../architecture/proposals/AP-007-managed-postgres-hyperdrive.md). D-006(PostgreSQL)·D-024(R3) 결정 반영.

| 항목 | 내용 | 상태 |
|---|---|---|
| 엔진 | PostgreSQL(§1 유지) | Accepted(D-006) |
| 제공자 | 1순위 PlanetScale Postgres 서울(Cloudflare 생성·청구), 2순위 Supabase 서울. 클러스터 `main`·`vault` | Proposed(PoC D1 게이트, D-030) |
| 연결 | **Workers → Hyperdrive(서비스별 구성, 바인딩은 소유 Worker만) → PG**, TLS `verify-full`(+mTLS·IP 제한 가능 시). Containers는 DB 직접 연결 금지(D-024 R3) | Proposed |
| Hyperdrive 캐시 | 사용자 데이터·인증·vault 구성은 **끔**. 공개·비개인 읽기만 허용 | Proposed |
| RLS(§3.3) | 유지. Hyperdrive 트랜잭션 풀링 → `SET LOCAL app.user_id`는 **매 트랜잭션 안에서만**, 세션 수준 `SET` 금지 | Proposed |
| Ontology 저장 | **PG `ontology` DB가 원천**(이벤트 + 프로젝션, §3.2). 이벤트 삽입과 프로젝션 갱신은 한 트랜잭션, 사용자별 `pg_advisory_xact_lock`. DO SQLite는 도입하지 않으며, 조회 SLO 미달 시에만 **재구성 가능한 읽기 캐시**로 추가(원천 아님, D-029 재평가) | Proposed |
| pgvector | 제공자 버전이 0.8 미만이면 §3.3 `iterative_scan` 대신 사용자 해시 파티셔닝 등(AP-007 §2.3), Phase 4 전 결정 | Proposed |
| 국내 상주 | 저장 원본은 서울. 큐 본문에 개인정보 금지(ID만), R2는 사용자 DEK 암호화 — D-029 | Proposed |
| 이벤트 무결성 | `events`에 `event_id` 유일 + `content_hash`(정규 직렬화 SHA-256 — 정규형 = Rust 어댑터 crate의 serde_json 바이트, 골든 파일 기준, TS 재직렬화 금지: AP-003 부록 A §2) 저장. 같은 `event_id`·다른 해시는 삽입 거부(충돌 중복이 원천에 들어오지 못함 — REVIEW-HP-022 m1). 프로젝션 갱신은 ontology-core `plan(event)`의 레지스터 연산을 단조 SQL로 적용(Worker에서 전체 그래프 비적재). 테이블·SQL 초안: [AP-003 부록 A](../architecture/proposals/AP-003-appendix-A-register-schema.md) — §3.2의 `entities`·`relations` 프로젝션은 레지스터 테이블 + 읽기 뷰로 대체 | Proposed |
