<!-- 제목: Conventional Commits 형식 (feat:, fix:, docs:, chore:, sec: ...) + 백로그 ID (HP-xxx) -->

## 목적

- 백로그 ID: HP-
- 브리프/수용 기준(AC):

<!-- 무엇을 왜 바꾸는지 한두 문장 -->

## 변경 요약

-

## 테스트 근거

<!-- 실행한 명령과 결과 요약. push 전 로컬 검사: `bash scripts/check-local.sh` (ADR-0005 §3) -->

- [ ] `pnpm typecheck` / `pnpm lint` / `pnpm format:check` / `pnpm test` / `node scripts/ci/check-ci-policy.ts` / `actionlint`
- [ ] `pnpm --filter @dokyeong/web build:preview` / `pnpm test:e2e`
- [ ] `cargo fmt --all -- --check` / `cargo clippy --workspace --all-targets --locked -- -D warnings` / `cargo test --workspace --locked` / `./scripts/check-domain-deps.sh`
- [ ] `gitleaks git . --redact --no-banner --exit-code 1`
- [ ] PR의 `ci-ok` 통과 (실행된 job·소요 시간)

## 보안 영향

<!-- docs/security/BASELINE.md 통제 ID 기준 -->

- [ ] 입력 검증·출력 인코딩 (SEC-06)
- [ ] 인증·인가 경계, `userId` 테넌트 스코프 (SEC-20)
- [ ] 시크릿 하드코딩 없음, 로그에 토큰·PII 없음 (SEC-01, SEC-13)
- [ ] 신규 의존성: 사유·대안·유지보수 상태 기재, 알려진 취약점·라이선스 문제 없음 (SEC-02, SEC-08, SEC-09)
- [ ] 보안 헤더 영향 (SEC-05)
- [ ] CI/CD·배포 경로 영향 (SEC-43): `.github/workflows`·Environment·토큰 변경 여부

## 아키텍처 영향

- 서비스 경계:
- 계약(API·스키마·이벤트):
- 보안 통제:
- 관측성:

## compute 영향

<!-- GitHub Actions 분(ADR-0014 §4): 새 job·실행 조건 변경, 예상 분 증감. 없으면 "없음" -->

## Owner 확인 필요

<!-- Owner 결정·수동 작업이 필요한 항목. 없으면 "없음" -->

## 후속 제안

<!-- 범위 밖 개선점 -->
