#!/usr/bin/env bash
# `bash scripts/ci/cargo-audit.sh [deny.toml]` — auxiliary RustSec check (HP-015, ADR-0011 §6).
#
# cargo-deny `advisories` stays the gate; cargo-audit is a second reader of the same RustSec DB.
# To keep one exception list, the advisory ignores are read from deny.toml's [advisories] section
# (RUSTSEC ids outside comments) and passed as --ignore. Never add a separate audit.toml.
# Fails on vulnerabilities (cargo-audit default); unmaintained/unsound/yanked are printed as
# warnings only — cargo-deny already denies those. Triage rules: docs/dev/RUST-ADVISORIES.md.
set -euo pipefail

deny="${1:-deny.toml}"
[ -f "$deny" ] || { echo "[cargo-audit] FAIL: $deny not found" >&2; exit 1; }
# cargo-audit would generate a missing Cargo.lock; audit only the committed one.
[ -f Cargo.lock ] || { echo "[cargo-audit] FAIL: Cargo.lock not found in $(pwd)" >&2; exit 1; }

ids="$(
  sed -n '/^\[advisories\]/,/^\[/p' "$deny" | sed 's/#.*//' |
    grep -oE 'RUSTSEC-[0-9]{4}-[0-9]{4}' | sort -u || true
)"
args=()
for id in $ids; do args+=(--ignore "$id"); done
echo "[cargo-audit] ignores from $deny: ${ids:-none}" | tr '\n' ' '
echo
cargo audit --version
exec cargo audit "${args[@]}"
