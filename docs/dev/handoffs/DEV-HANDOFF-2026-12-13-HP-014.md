# DEV-HANDOFF 2026-12-13 — HP-014 토큰 타입 생성(`dist/tokens.ts`) · HP-017 중간 인계

- 브리프: `docs/pm/briefs/DEV-LOCAL-01.md` T4(근거 `RUN-05-handoff.md` B2). PO 지시(2026-12-13 15:12)에 따라 **커밋 가능한 지점까지만** 마치고 인계 — HP-033 ①② → ③ 이후 HP-017 재개.
- 브랜치: `dev/hp-014-token-types` (최신 PO 브랜치 기준)
- 실행 위치: 클라우드 Claude Code 세션

## 결론

HP-014는 완료했다: `tokens.json`에서 `dist/tokens.ts`(테마별 토큰 이름 유니온·값·CSS 변수 이름)를 생성하고 단위 테스트 5건을 추가했다. **HP-017(컴포넌트 11종·갤러리 e2e)은 코드가 없다** — 설계 결정만 아래에 남긴다.

## 변경 요약 (HP-014)

| 파일 | 변경 |
|---|---|
| `packages/design-tokens/scripts/to-ts.ts`(신규) | `tokensToTs()`: `ThemeName`·`ModeName`·`ThemeMode`, `ThemeTokenNames`(테마별 유니온)·`ThemeTokenName<T>`, `GlobalTokenName`(색 제외 primitive + typography), `TokenName`; `globalTokens`·`themeTokens`·`cssVarNames`(`as const satisfies`), `cssVar(name)` |
| `scripts/to-css.ts` | 평탄화·포맷터·이름 규칙을 export(동작 변경 없음) — TS 값 = CSS 사용자 속성 값 |
| `scripts/build.ts` | `dist/tokens.css`와 함께 `dist/tokens.ts` 생성 |
| `package.json` | `exports["./tokens.ts"]` |
| `test/to-ts.test.ts`(신규) | 유니온·값·CSS 이름, 생성 결과 strict 타입체크(tsc) + 잘못된 이름 거부, 실제 tokens.json의 TS 값 = tokens.css 선언 값, 위험한 이름·값 제외(주입 방지), 결정적 출력 |

- 모든 키·값은 `JSON.stringify`로 기록하고, CSS 생성기가 거부하는 이름·값은 같은 규칙으로 빠진다(`skipped` 동일 — 테스트로 확인).

## 검증

| 명령 | 결과 |
|---|---|
| `pnpm --filter @dokyeong/design-tokens build` | `dist/tokens.css`, `dist/tokens.ts` 생성 |
| `pnpm typecheck` / `pnpm lint` / `pnpm format:check` / `pnpm test` | 모두 exit 0 (design-tokens 12 pass: 기존 7 + 신규 5, 대비 검사 포함) |

## HP-017 재개 시 설계 결정(미구현)

1. 컴포넌트는 `createElement` 기반 `.ts`(JSX 없음) — Node 내장 테스트(type stripping)가 빌드 없이 실행되도록. 상태를 쓰는 파일에는 `"use client"`.
2. CSS는 컴포넌트별 `src/styles/*.css` + `index.css`(@import), `--dk-*` 변수만, `style` 속성 금지(Props 타입에서 `style` 제외).
3. 갤러리는 `apps/web` 밖(`packages/ui`)에서 esbuild 0.28.2(lockfile에 이미 있음)로 번들, 엄격한 CSP 헤더(`style-src 'self'; script-src 'self'`)를 주는 작은 Node 서버로 서빙, Playwright + `@axe-core/playwright` 4.14.1로 라이트·다크 axe 0 + 키보드 시나리오. `apps/web`에 넣으면 운영 정적 export·릴리스 검사에 섞이므로 피함.
4. 추가할 devDependency는 모두 lockfile에 이미 있는 버전(react·react-dom 19.3.1, @types/react 19.3.3, @types/react-dom 19.3.0, @playwright/test 1.65.2, @axe-core/playwright 4.14.1, esbuild 0.28.2) — 새 패키지 0(`pnpm install` 시 importer 항목만 추가됨을 확인).
5. CI: `e2e:web` job에 ui 갤러리 빌드·e2e 추가 예정(정책 검사 영향 없음, 확인 필요).
6. Select는 native만(combobox 변형은 스펙상 선택 사항 — 범위 확인 필요).

## 확인 필요

- HP-017 범위·일정은 HP-033 이후 PO가 재지정.

## Owner 조치

- 없음.
