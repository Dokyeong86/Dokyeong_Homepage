<!-- 제목: Conventional Commits 형식 (feat:, fix:, docs:, chore:, sec: ...) + 백로그 ID (HP-xxx) -->

## 목적

- 백로그 ID: HP-
- 브리프/수용 기준(AC):

<!-- 무엇을 왜 바꾸는지 한두 문장 -->

## 변경 요약

-

## 테스트 근거

<!-- 실행한 명령과 결과 요약 (pnpm lint/typecheck/test/build, cargo fmt/clippy/test 등) -->

- [ ] `pnpm lint` / `pnpm typecheck` / `pnpm test` / `pnpm build` / `pnpm test:e2e`
- [ ] `cargo fmt --all -- --check` / `cargo clippy --workspace --all-targets -- -D warnings` / `cargo test --workspace` / `./scripts/check-domain-deps.sh`

## 보안 영향

<!-- docs/security/BASELINE.md 통제 ID 기준 -->

- [ ] 입력 검증·출력 인코딩 (SEC-06)
- [ ] 인증·인가 경계, `userId` 테넌트 스코프 (SEC-20)
- [ ] 시크릿 하드코딩 없음, 로그에 토큰·PII 없음 (SEC-01, SEC-13)
- [ ] 신규 의존성: 사유·대안·유지보수 상태 기재, 알려진 취약점 없음 (SEC-02)
- [ ] 보안 헤더 영향 (SEC-05)

## Owner 확인 필요

<!-- Owner 결정·수동 작업이 필요한 항목. 없으면 "없음" -->

## 후속 제안

<!-- 범위 밖 개선점 -->
