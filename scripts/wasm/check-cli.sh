#!/usr/bin/env bash
# `bash scripts/wasm/check-cli.sh` — DEV-POC-LOCAL-02 L0-3: the wasm-bindgen CLI must be exactly the
# wasm-bindgen crate version in Cargo.lock (the generated JS glue and the .wasm schema must match).
# CLI: $WASM_BINDGEN or `wasm-bindgen` on PATH. Install: cargo install --locked --version <v> wasm-bindgen-cli
set -euo pipefail

root="$(cd "$(dirname "$0")/../.." && pwd)"
cli="${WASM_BINDGEN:-wasm-bindgen}"

# Runs in the Rust CI image (no node/jq/python): cargo metadata prints "name" before "version".
want="$(cd "$root" && cargo metadata --format-version 1 --locked |
  grep -o '"name":"wasm-bindgen","version":"[^"]*"' | sed 's/.*"version":"\([^"]*\)"/\1/' | sort -u)"
if [ -z "$want" ] || [ "$(printf '%s\n' "$want" | wc -l)" -ne 1 ]; then
  echo "[wasm] FAIL: expected exactly one wasm-bindgen version in Cargo.lock, got: ${want:-none}" >&2
  exit 1
fi
command -v "$cli" >/dev/null || {
  echo "[wasm] FAIL: wasm-bindgen CLI not found (install: cargo install --locked --version $want wasm-bindgen-cli)" >&2
  exit 1
}
have="$("$cli" --version 2>/dev/null | head -n1 | awk '{print $2}')"
if [ "$have" != "$want" ]; then
  echo "[wasm] FAIL: wasm-bindgen CLI $have != crate $want in Cargo.lock (cargo install --locked --version $want wasm-bindgen-cli)" >&2
  exit 1
fi
echo "[wasm] wasm-bindgen CLI $have = Cargo.lock $want"
