#!/usr/bin/env bash
# Re-vendors Pretendard's variable dynamic subset into apps/web/src/fonts/pretendard/ (HP-103a
# Round 2, design review F-14). Not part of the build: run by hand when upgrading, then commit the
# result. Only the subset woff2 files, their unicode-range CSS and the OFL license are kept — the
# npm package itself (97.7 MB unpacked, 1,826 files) is never a dependency.
#   1. downloads the tarball with `npm pack` (registry.npmjs.org),
#   2. verifies it against the registry's published sha512 integrity (pinned below),
#   3. copies the files verbatim and rewrites SHA256SUMS (checked by test/fonts.test.ts).
set -euo pipefail

VERSION="1.3.9"
INTEGRITY="sha512-PaQAADyLY5v4kYFwkpSJHbSSYIkiriY/1xXw75TKoZ9UQQqeU+tvP05yTdZAWibiIYoo8ZKtRv8PM7w0IaywSw=="

dest="$(cd "$(dirname "$0")/.." && pwd)/src/fonts/pretendard"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

(cd "$work" && npm pack "pretendard@${VERSION}" --silent >/dev/null)
tarball="$work/pretendard-${VERSION}.tgz"
actual="sha512-$(openssl dgst -sha512 -binary "$tarball" | base64 | tr -d '\n')"
if [ "$actual" != "$INTEGRITY" ]; then
  echo "integrity mismatch: $actual" >&2
  exit 1
fi

tar -xzf "$tarball" -C "$work" \
  package/dist/LICENSE.txt \
  package/dist/web/variable/pretendardvariable-dynamic-subset.css \
  package/dist/web/variable/woff2-dynamic-subset
src="$work/package/dist"

rm -rf "$dest/woff2-dynamic-subset"
mkdir -p "$dest/woff2-dynamic-subset"
cp "$src/LICENSE.txt" "$dest/LICENSE.txt"
cp "$src/web/variable/pretendardvariable-dynamic-subset.css" "$dest/"
cp "$src/web/variable/woff2-dynamic-subset/"*.woff2 "$dest/woff2-dynamic-subset/"
(cd "$dest" && find . -type f ! -name SHA256SUMS ! -name README.md | sed 's|^\./||' | LC_ALL=C sort |
  xargs sha256sum >SHA256SUMS)
echo "vendored pretendard@${VERSION}: $(wc -l <"$dest/SHA256SUMS") files"
