#!/usr/bin/env bash
# `bash apps/web/scripts/fonts/build-subsets.sh` — regenerates the first-screen font subsets
# (HP-035 P1, docs/design/system/FONT-LOADING.md). Single command, pinned tools (A6):
#   1. preview build without postbuild (its glyph check is what this script fixes) → out/
#   2. glyph lists from out/ → src/fonts/site/{sans,latin}.chars.txt
#   3. sources: pretendard@1.3.9 tarball (npm registry, sha512 pinned below) and the
#      @fontsource woff2 files already in node_modules (pnpm-lock integrity)
#   4. fonttools/brotli from requirements.txt (hash-pinned) in a throwaway venv
#   5. subset.py → public/fonts/*.woff2 + src/fonts/site/manifest.json; write-faces.ts → faces.css
#   6. OFL license files next to the fonts
# Needs: node, pnpm install done, python3 with venv (Dev Container: python3 + python3-venv).
# Run after content changes when the build fails with "[A3] glyph missing from DK Sans Site".
set -euo pipefail

PRETENDARD_VERSION="1.3.9"
PRETENDARD_INTEGRITY="sha512-PaQAADyLY5v4kYFwkpSJHbSSYIkiriY/1xXw75TKoZ9UQQqeU+tvP05yTdZAWibiIYoo8ZKtRv8PM7w0IaywSw=="

app="$(cd "$(dirname "$0")/../.." && pwd)"
fonts="$app/scripts/fonts"
site="$app/src/fonts/site"
pub="$app/public/fonts"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
mkdir -p "$site" "$pub"

echo "[fonts] 1/6 preview build (no postbuild)"
(cd "$app" && DK_CONTENT_MODE=preview node scripts/prebuild.ts && DK_CONTENT_MODE=preview pnpm exec next build >/dev/null)

echo "[fonts] 2/6 glyph lists"
node "$fonts/write-char-lists.ts" "$app/out" "$site"
cp "$site/sans.chars.txt" "$site/latin.chars.txt" "$work/"

echo "[fonts] 3/6 sources"
(cd "$work" && npm pack "pretendard@${PRETENDARD_VERSION}" --silent >/dev/null)
tarball="$work/pretendard-${PRETENDARD_VERSION}.tgz"
actual="sha512-$(openssl dgst -sha512 -binary "$tarball" | base64 | tr -d '\n')"
[ "$actual" = "$PRETENDARD_INTEGRITY" ] || { echo "pretendard integrity mismatch: $actual" >&2; exit 1; }
tar -xzf "$tarball" -C "$work" package/dist/LICENSE.txt package/dist/web/variable/woff2/PretendardVariable.woff2
cp "$work/package/dist/web/variable/woff2/PretendardVariable.woff2" "$work/pretendard.woff2"
barlow="$(cd "$app" && node -p 'require("path").dirname(require.resolve("@fontsource/barlow-condensed/package.json"))')"
mono="$(cd "$app" && node -p 'require("path").dirname(require.resolve("@fontsource-variable/jetbrains-mono/package.json"))')"
cp "$barlow/files/barlow-condensed-latin-700-normal.woff2" "$work/barlow-700.woff2"
cp "$barlow/files/barlow-condensed-latin-600-normal.woff2" "$work/barlow-600.woff2"
cp "$mono/files/jetbrains-mono-latin-wght-normal.woff2" "$work/jetbrains-mono.woff2"

echo "[fonts] 4/6 fonttools (hash-pinned)"
python3 -m venv "$work/venv"
"$work/venv/bin/pip" install --quiet --disable-pip-version-check --require-hashes --no-deps \
  --only-binary=:all: -r "$fonts/requirements.txt"

echo "[fonts] 5/6 subsets"
"$work/venv/bin/python" "$fonts/subset.py" "$work" "$pub" "$site"
node "$fonts/write-faces.ts"

echo "[fonts] 6/6 licenses"
cp "$work/package/dist/LICENSE.txt" "$pub/LICENSE-pretendard.txt"
cp "$barlow/LICENSE" "$pub/LICENSE-barlow-condensed.txt"
cp "$mono/LICENSE" "$pub/LICENSE-jetbrains-mono.txt"
echo "[fonts] done — commit public/fonts and src/fonts/site, then run the full build"
