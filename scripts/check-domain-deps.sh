#!/usr/bin/env bash
# Fails if a domain crate (crates/domain-*, crates/ports, crates/ontology-core) has a forbidden
# crate in its normal dependency tree (ADR-0011 §5, RUN-03 C2-6). Used locally and in CI.
# `--target all` includes target-conditional deps (e.g. cfg(target_arch = "wasm32")), not only
# the host's (REVIEW-RUN03 m8).
set -euo pipefail

cd "$(dirname "$0")/.."

FORBIDDEN_RE='^(tokio|async-std|smol|axum|hyper|tower|tower-http|actix-web|warp|reqwest|connectrpc|tonic|worker|aws-sdk-.*|aws-config|tauri|wasm-bindgen|sqlx|tokio-postgres|postgres|diesel|sea-orm|rusqlite|rustls|aws-lc-rs|ring|openssl|anyhow|tracing-subscriber)$'

crates=()
for dir in crates/domain-* crates/ports crates/ontology-core; do
  [ -f "$dir/Cargo.toml" ] || continue
  name="$(sed -n 's/^name = "\(.*\)"/\1/p' "$dir/Cargo.toml" | head -n1)"
  crates+=("$name")
done

if [ "${#crates[@]}" -eq 0 ]; then
  echo "check-domain-deps: no domain crates found" >&2
  exit 1
fi

status=0
for crate in "${crates[@]}"; do
  deps="$(cargo tree --locked -p "$crate" -e normal --target all --prefix none --format '{p}' | awk '{print $1}' | sort -u)"
  bad="$(grep -E "$FORBIDDEN_RE" <<<"$deps" || true)"
  if [ -n "$bad" ]; then
    echo "::error::$crate depends on forbidden crate(s): $(tr '\n' ' ' <<<"$bad")"
    status=1
  else
    echo "ok: $crate ($(wc -l <<<"$deps" | tr -d ' ') crates in normal tree)"
  fi
done
exit "$status"
