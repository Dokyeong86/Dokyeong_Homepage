# D-034 Dev 실행 위치 — 클라우드 세션 운영 장단점

- 작성: PO 세션(PM), 2026-12-13
- 배경: D-023은 "Dev만 Owner PC"로 정했으나, 실제 Dev 세션(DEV-LOCAL-01)은 클라우드 Claude Code 컨테이너에서 실행되었다(T0 인계 `docs/dev/PC-VERIFY.md`). 이 문서는 운영 실적(2026-12-13, HP-024·022·032·014·017·033)을 근거로 장단점을 정리한다.

## 1. 결론

**권고: 하이브리드.** 코드·테스트·로컬 PoC는 클라우드 Dev 세션(현행 유지), Cloudflare 실환경 배포는 **GitLab CI 경유**(토큰은 CI 변수에만), Owner PC는 **PC에서만 가능한 확인**(Dev Container 빌드, 데스크톱 L1 모드)에만 쓴다.

근거: 오늘 Dev 작업 6건이 클라우드에서 Docker(PostgreSQL 17)·Chromium e2e까지 포함해 끝났다. 반면 다음 단계(PoC C1′·D1·G1b)는 Cloudflare 자격 증명이 필요한데, ADR-0005 §4.1은 Cloudflare 자격 증명을 클라우드 세션에 두지 않는다. 이 원칙을 유지하려면 실환경 배포를 CI로 보내는 것이 맞다.

## 2. 비교

| 항목 | 클라우드 Dev 세션 | Owner PC Dev 세션 |
|---|---|---|
| 가용성 | Owner PC 전원·접속과 무관하게 진행. 세션 간 메시지로 PO·Architect·Design과 바로 연결(오늘 인계 → 병합 → 리뷰 왕복 수십 회) | PC가 켜져 있고 Owner가 세션을 열 때만 진행 |
| 보안 — Owner 자산 노출 | 격리된 일회성 컨테이너. Owner PC의 파일·SSH 키·브라우저 세션·다른 저장소에 접근 경로 없음 | PC 로컬 자격 증명·파일과 같은 머신 — 권한 거부 목록(`.claude/settings.json`)에 의존 |
| 보안 — 자격 증명 | 저장소 push 토큰이 클라우드 환경에 있어야 함(D-020-4 봇 계정, 프로젝트 한정 Developer — `main` 보호로 직접 push 불가) | PC의 Owner 자격 증명 사용(노출 범위가 Owner 계정 전체) |
| 재현성 | 매번 새 컨테이너·새 clone → "내 PC에서는 됨" 문제 감소. 환경 설정 스크립트로 고정 가능 | PC 상태(설치 도구·캐시)에 따라 달라짐 |
| 도구 | Docker·Chromium·Rust·Node 사용 가능(G1a, pgdiff, e2e 실측 완료). 네트워크는 허용 호스트만 | 제한 없음 |
| PC 전용 확인 | **불가** — Dev Container 실제 빌드(VS Code), Windows/macOS 동작, 데스크톱 로컬 모드(L1, Phase 4), GPU | 가능 |
| 성능 측정 | 공유 vCPU라 잡음이 있음(G1a: `app.current_user_id()` 전후 차이를 잡음 범위로 판정 못 함). 절대값보다 상대 비교용 | 고정 하드웨어라 반복 측정이 안정적 |
| 작업 유실 | 컨테이너가 휘발성 — push 전 작업은 유실 가능(오늘 세션 재시작 2회, 유실 0: 인계 단위 push 규칙 덕분) | 로컬 디스크에 남음 |
| 사용량 한도 | 세션 사용량 한도에 걸리면 중단(오늘 2회, 초기화 후 재개) | 같은 한도 적용(차이 없음) |
| Cloudflare 실환경 | 자격 증명을 두지 않는 원칙 → **직접 배포 불가**. GitLab CI 경유 필요 | wrangler로 직접 가능(단, ADR-0013은 배포를 CI로 한정) |
| GitLab 이전 후 | 봇 계정 토큰 필요(D-020-4 A안, 결정됨) | PC SSH 키로 push |

## 3. 하이브리드 운영 규칙(권고안 채택 시)

| 작업 | 위치 |
|---|---|
| 구현·단위/속성/e2e 테스트·로컬 Docker PoC | 클라우드 Dev 세션 |
| Cloudflare 실환경 PoC(C1′·D1·G1b), 미리보기·운영 배포 | GitLab CI job(수동 실행 버튼, Cloudflare 토큰은 CI 변수 masked·protected·환경 범위) — Dev는 job 정의와 결과 분석 |
| Dev Container 빌드 확인, 데스크톱 L1 모드, 고정 하드웨어 성능 측정, 한국 내 사용자 관점 지연 1회 측정(G1b 보조) | Owner PC(필요 시점에만, 체크리스트로 요청) |
| 머지·배포 승인 | Owner만(변경 없음) |

## 4. 반영 대상(결정 시)
- D-023 개정 → ADR-0005 개정 3(실행 위치), CLAUDE.md §2 실행 위치 문장, `.claude/agents/dev.md`
- HP-029 브리프: 실환경 PoC를 CI job으로 수행하도록 설계(Architect)

## 5. Architect 의견 (2026-12-13, `docs/architecture/briefs/D-034-architect-opinion.md`)
- **하이브리드 동의, PM과 이견 없음.** ADR-0005 §4.1·ADR-0013과 충돌 없음. PoC C1′·D1·G1b의 CI job 수행 가능 — 조건 C1~C5: Hyperdrive·PlanetScale DB·PoC Worker 1회 생성은 Owner / PoC 전용 per-Worker 토큰(Protected·Masked·Hidden, 환경 범위 `poc`, Hyperdrive 바인딩 배포 권한 확인 필요) / 측정은 `locationHint: apac-ne` Durable Object 안에서(GitLab runner→Worker 태평양 왕복 배제, colo 기록) / 합성 데이터는 Worker가 DB 안 `generate_series`로 생성(CI에 DB 자격 증명 없음) / `poc:*` job은 main 수동 web 파이프라인 전용, `resource_group: poc`, JSON artifact, check-ci-policy 규칙, PoC 후 정리.
- **전용 클라우드 환경 분리는 필수**(ADR-0005 §4.1 Accepted 요건): 봇 토큰 등록 전에 이 저장소 전용 환경 생성.
- PC 체크리스트에 한국 내 사용자 관점 지연 1회 측정 추가.

## 6. 확인 필요
- GitLab Free CI 시간(400분/월, D-022)에 실환경 PoC job이 미치는 영향 — 첫 파이프라인 실측 후 판단.
