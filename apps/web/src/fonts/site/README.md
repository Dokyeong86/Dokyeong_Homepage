# Site font subsets (HP-035 P1/P2)

Decision and acceptance criteria: `docs/design/system/FONT-LOADING.md` (Design, v1.3.0).

| Key | File (`public/fonts/`) | Source | Coverage | `font-display` | Preload |
|---|---|---|---|---|---|
| F1 | `dk-sans-site.<hash>.woff2` | pretendard 1.3.9 `PretendardVariable.woff2` | `sans.chars.txt` (site + ASCII), wght 400–700, renamed **DK Sans Site** (OFL RFN) | swap + metric-adjusted local fallback | every page |
| F2 | `dk-display-700.<hash>.woff2` | `@fontsource/barlow-condensed` latin-700 | `latin.chars.txt` | swap | quest pages |
| F3 | `dk-display-600.<hash>.woff2` | `@fontsource/barlow-condensed` latin-600 | `latin.chars.txt` | optional | no |
| F4 | `dk-mono.<hash>.woff2` | `@fontsource-variable/jetbrains-mono` latin-wght | `latin.chars.txt`, wght 400–500 | optional | no |

- Generated, committed: `public/fonts/*`, `manifest.json`, `faces.css`, `*.chars.txt`. Hand-written: `stack.css`, `preload.ts`.
- Regenerate (one command, pinned tools): `bash apps/web/scripts/fonts/build-subsets.sh`. Needed when the build fails with `[A3] glyph missing from DK Sans Site` (new characters in content or UI).
- Tools: fonttools 4.69.1 + brotli 1.2.1, hash-pinned in `scripts/fonts/requirements.txt`, installed into a throwaway venv. Not used by CI (CI only checks the committed result).
- Licenses: OFL-1.1 texts ship next to the files (`public/fonts/LICENSE-*.txt`). Pretendard carries the Reserved Font Name "Pretendard", so the subset's naming records and CSS family are "DK Sans Site"; copyright, trademark and license records are kept verbatim.
- Safety net: the vendored dynamic subset (`../pretendard`) stays declared as "Pretendard Variable" after the local fallback in the stack; on the current site it is never requested (FONT-LOADING A2, checked by `e2e/perf.spec.ts`).
