# @dokyeong/design-tokens

- Single source: `src/tokens.json` (W3C DTCG, owned by the Design agent — HP-012). `src/contrast-check.mjs` is also Design-owned.
- `pnpm --filter @dokyeong/design-tokens build` generates `dist/tokens.css` following the generator
  contract in `docs/design/system/README.md` §4.1 (names, `--dk-` prefix, primitive colors not exported,
  unit extension) and §4.2 (theme selectors). If `src/tokens.json` is absent the build prints a message and exits 0.
- `test` runs the generator unit tests (contract rules a–c on a sample and on the real `tokens.json`)
  and then the Design contrast check (`src/contrast-check.mjs`), so CI fails on contrast regressions.
- Consumers: load `@dokyeong/design-tokens/tokens.css` once and switch with `<html data-theme data-mode>`;
  in TS use `cssVar()` from `@dokyeong/ui`.
