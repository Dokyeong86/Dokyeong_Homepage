#!/usr/bin/env bash
# One-command rebuild of Quest assets (HP-018). Requires: node 22, Playwright Chromium (globally resolvable `require('playwright')`).
# Usage (outside the repo's pnpm workspace is fine):  cd docs/design/assets/quest/src && npm ci && npm run build
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p out dist
[ -f PretendardVariable.woff2 ] || { echo "Copy PretendardVariable.woff2 (npm pretendard@1.3.9 dist/web/variable/woff2) here for og.html"; exit 1; }
python3 -m http.server 8765 --bind 127.0.0.1 >/dev/null 2>&1 & SRV=$!
trap 'kill $SRV 2>/dev/null || true' EXIT
sleep 1
node shoot.cjs otter owl beaver redpanda rabbit      # 1x renders (board/preview)
node shoot2x.cjs otter owl beaver redpanda rabbit    # 2x renders for web sets
node conv.cjs                                         # 800x1000 WebP (board)
node paint.cjs                                        # starry.webp 2400x1350 (board)
node paint2.cjs                                       # keyart-wide 2560x1440, keyart-portrait 1080x1920 (PNG masters)
node reenc.cjs                                        # starry-{960,1440,1920,2400}.webp
node encode.cjs dist                                  # responsive AVIF/WebP web sets + sizes.tsv
node og.cjs                                           # og.jpg 1200x630
echo "done: out/ (masters, board files) dist/ (web sets)"
