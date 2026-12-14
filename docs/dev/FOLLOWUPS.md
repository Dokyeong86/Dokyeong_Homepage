# Dev 후속 작업 목록 (REVIEW-RUN03 재작업 이후)

- 작성: Dev agent, 2026-12-13. 근거: [REVIEW-RUN03-scaffold](../architecture/reviews/REVIEW-RUN03-scaffold.md) §3·§6
- 이 문서는 Dev 관점의 기술 후속 목록이다. 우선순위·백로그 등록(HP-xxx)은 PM 소유 `docs/pm/BACKLOG.md`가 단일 진실 원천이다.

## 1. 재작업에서 처리한 항목 (참고)

| ID | 처리 |
|---|---|
| M1 | SIGTERM+SIGINT graceful shutdown, 진행 중 요청 드레인 테스트, 실제 바이너리 SIGTERM 종료 테스트 — [SCAFFOLD.md](SCAFFOLD.md) §8 |
| M2 | `_headers` 줄 길이(2,000)·규칙 수(100) fail-closed 검사 + 경계값 테스트 |
| m1 | `[profile.release] panic = "abort"` 제거 |
| m2 | CSP를 ADR-0007 §3.2 기본 정책에 정렬(`base-uri 'none'`, `img-src 'self'`, `media-src 'self'` 명시) |
| m3 | `"use server"` 검사를 저장소 전체 소스 파일로 확대(`scripts/check-no-server-actions.sh`) |
| m8 | `scripts/check-domain-deps.sh`에 `cargo tree --target all` |

## 2. 남은 후속 작업

| 리뷰 ID | 시점(리뷰 기준) | 내용 | 비고 |
|---|---|---|---|
| M3 | **HP-020에서 처리(웹)** — gateway 배포는 Phase 2 | (처리: wrangler 4.172.1을 `apps/web` devDependency로 lockfile 편입, 배포는 GitLab `deploy:production:web`에서 `pnpm --filter @dokyeong/web exec wrangler`. gateway는 `deploy:production:gateway` 도입 시 같은 방식) 원문: `deploy.yml`의 `npx wrangler@…` 제거 → wrangler를 `apps/gateway` devDependency로 lockfile 편입(`--frozen-lockfile`, 필요한 빌드 스크립트만 `onlyBuiltDependencies`에 사유와 함께), 시크릿은 `production` Environment 시크릿만(Required reviewers, `main` 전용) | C3-13 |
| m5 | **HP-020에서 대체** | (대체: `scripts/ci/check-npm-licenses.ts` 허용 목록 + 패키지 지정 예외, HP-020 C-11) 원문: `dependency-review`의 `deny-licenses`(v5.0.1에서 deprecated, 상류 이슈 #938) → `allow-licenses` 허용 목록 전환. npm lockfile 실제 라이선스 조사 후 `deny.toml` 허용 목록과 정렬 | SEC-02, C3-8 |
| m6 | **HP-020에서 처리** | (처리: `supply-chain:rust`가 cargo-deny 0.22.3 musl 바이너리를 SHA-256 검증 후 실행) 원문: cargo-deny-action v2.1.5 내부 cargo-deny가 0.22.2이고 바이너리를 체크섬 없이 다운로드. 권고안: 툴체인 고정 환경에서 `cargo install --locked cargo-deny@0.22.3`(또는 gitleaks와 같은 체크섬 검증 바이너리) | SEC-02·08, C3-6 |
| m7 | **HP-034에 묶음**(2026-12-14) | cargo-audit 보조 실행 누락 — 주 1회 스케줄 워크플로 또는 `supply-chain` job 보조 단계(버전 고정 설치) | SEC-08, C3-6 |
| m9 | **HP-020에서 처리** | (처리: 운영 배포는 main 파이프라인의 모든 게이트를 `needs`로 요구하는 수동 job) 원문: `deploy.yml`이 CI 결과와 무관하게 `push: main`에서 실행 → `workflow_run`(CI 성공) 또는 `needs:` 게이트 | SEC-04 |
| m4 | **HP-034에 묶음**(2026-12-14) | ADR-0006 E2(apps/web 금지 의존성: DB 드라이버·ORM·KMS SDK·OAuth 토큰 라이브러리) CI 검사 스크립트 | SEC-42 |
| m10 | **완료**(D-020-2, Owner 2026-12-14 Vercel 정지) | Vercel Git 연동 해제(D-003-4) 완료 여부를 PR "Owner 확인 필요"에 명시 | SEC-01 |
| D4 / HP-006 | **코드 측 완료**(4826d39, 잔여: Cloudflare 실동작 확인 D-003) | **경로별 CSP**(경로마다 그 페이지 해시만): 이번 재작업에서 구현하지 않음. 이유 — (1) 같은 경로에 `/*`와 경로 규칙이 함께 매칭되면 CSP 두 개가 모두 적용(교집합)되어 `! Content-Security-Policy` 해제 규칙이 필요한데, 해제와 재설정을 같은 규칙에서 할 때의 동작이 확인 필요, (2) 존재하지 않는 경로는 `404.html`로 응답하므로 기본 규칙에도 404 페이지 해시가 필요, (3) Architect가 D4에서 HP-006 결정 사항으로 지정. 현재는 M2 검사가 한도 초과 시 빌드를 실패시키므로 fail-open 위험은 없다. 3페이지 기준 CSP 줄 854자(해시 11개, 해시 1개 ≈ 54자) → 약 20개 해시 추가 여유 | ADR-0007 §3.2 |
| — | Phase 2 | graceful drain 상한 시간: 현재 컨테이너 런타임 유예 시간(SIGKILL)이 상한. 장기 요청(스트리밍 등) 도입 시 서비스 측 drain timeout(tokio `time` 기능) 검토 | C2-8 |
| n1 | **HP-034에 묶음** | `packages/design-tokens/scripts/build.ts` — `tokens.json` 누락 시 CI에서 실패하도록(Design 소유 경로와 협의) | — |
| n2 | **완료**(HP-103a round 2, `public-home.spec.ts` 404 검사) | E2E: 404 페이지에도 콘솔 오류·외부 요청 검사 적용 | SEC-05·40 |
| n3 | **HP-020에서 처리** | (처리: `.gitlab/merge_request_templates/Default.md`에 아키텍처 영향 4줄) 원문: PR 템플릿에 "아키텍처 영향" 체크 4줄 | architect.md |
| n4 | Phase 2 | `tracing` + OpenTelemetry, gateway→서비스 `traceparent` 전파 | ADR-0008 |
| n5 | **HP-034에 묶음** | `Cargo.toml` `tower = "0.5"` → `"0.5.3"` 표기 통일 | C2-4 |
