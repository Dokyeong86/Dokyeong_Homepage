#!/usr/bin/env bash
# `bash scripts/wasm/build-ontology.sh` — builds crates/ontology-wasm for the ontology Worker
# (DEV-POC-LOCAL-02 L0): CLI version check first (L0-3), wasm32 release build, wasm-bindgen
# --target web (L0-4) into workers/ontology/generated/ (git-ignored, ADR-0011 §2.1).
set -euo pipefail

root="$(cd "$(dirname "$0")/../.." && pwd)"
bash "$root/scripts/wasm/check-cli.sh"
cli="${WASM_BINDGEN:-wasm-bindgen}"
out="$root/workers/ontology/generated"

cd "$root"
cargo build -p ontology-wasm --target wasm32-unknown-unknown --profile wasm-release --locked
rm -rf "$out"
"$cli" --target web --no-typescript --remove-name-section --out-dir "$out" --out-name ontology \
  target/wasm32-unknown-unknown/wasm-release/ontology_wasm.wasm
# d.ts written separately so the TS shell type-checks against the generated exports.
"$cli" --target web --out-dir "$out/types" --out-name ontology \
  target/wasm32-unknown-unknown/wasm-release/ontology_wasm.wasm
cp "$out/types/ontology.d.ts" "$out/ontology.d.ts"
rm -rf "$out/types"
wasm="$out/ontology_bg.wasm"
echo "[wasm] $(basename "$wasm"): $(wc -c <"$wasm") bytes, gzip $(gzip -9c "$wasm" | wc -c) bytes"
