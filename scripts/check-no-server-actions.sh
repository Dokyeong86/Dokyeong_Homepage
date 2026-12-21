#!/usr/bin/env bash
# Fails if any source file in the repository contains a "use server" directive (Server Actions /
# Server Functions). ADR-0006 §3 E1 requires 0 occurrences repo-wide, not only in apps/web/src,
# because apps/web also bundles workspace packages such as packages/ui (REVIEW-RUN03 m3, SEC-42).
# Prose (Markdown) is not scanned; every JS/TS/MDX source file is, wherever it lives.
set -euo pipefail

cd "$(dirname "$0")/.."

if grep -rnE "[\"']use server[\"']" \
  --include='*.ts' --include='*.tsx' --include='*.mts' --include='*.cts' \
  --include='*.js' --include='*.jsx' --include='*.mjs' --include='*.cjs' --include='*.mdx' \
  --exclude-dir=node_modules --exclude-dir=.git --exclude-dir=target --exclude-dir=out \
  --exclude-dir=.next --exclude-dir=dist --exclude-dir=test-results --exclude-dir=.turbo \
  .; then
  echo "::error::\"use server\" (Server Actions) is not allowed anywhere in this repo (ADR-0006 E1)"
  exit 1
fi
echo "ok: no \"use server\" directives in repository source files"
