#!/usr/bin/env bash
# verify-production.sh <https-base-url> — post-deploy header check (HP-020 C-8, BASELINE SEC-05).
# For "/" and a path that does not exist ("/__verify-404"):
#   - exactly one Content-Security-Policy response header (one CSP per path, HP-103a),
#   - Strict-Transport-Security present,
#   - no X-Robots-Tag containing "noindex" (a preview header must never reach production).
# A new deployment takes time to reach every Cloudflare location, so a failed round is retried up
# to 3 times after 10, 20 and 40 s (REVIEW-HP-020 m3). Every round prints its result; the job fails
# only if the last round fails. VERIFY_RETRY_DELAYS (space-separated seconds) overrides the delays
# for tests. An invalid URL fails at once (no retry).
# Prints header names/verdicts only, never full header values.
set -euo pipefail

base="${1:-}"
base="${base%/}"
if [[ ! "$base" =~ ^https://[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$ ]]; then
  echo "verify: FAIL invalid base URL '${base}' (PRODUCTION_URL or CF_WORKERS_SUBDOMAIN)" >&2
  exit 1
fi

read -r -a delays <<<"${VERIFY_RETRY_DELAYS:-10 20 40}"
for d in "${delays[@]}"; do
  [[ "$d" =~ ^[0-9]{1,3}$ ]] || {
    echo "verify: FAIL invalid VERIFY_RETRY_DELAYS '${VERIFY_RETRY_DELAYS:-}'" >&2
    exit 1
  }
done

# One round over both paths. Returns 0 when every path passes.
check_round() {
  local status=0 path url headers code csp_count hsts_count noindex_count p
  for path in "/" "/__verify-404"; do
    url="${base}${path}"
    if ! headers="$(curl -sS --proto '=https' --max-time 20 -o /dev/null -D - "$url")"; then
      echo "verify: FAIL ${url} — request failed" >&2
      status=1
      continue
    fi
    headers="$(printf '%s' "$headers" | tr -d '\r')"
    code="$(printf '%s\n' "$headers" | awk 'toupper($1) ~ /^HTTP\// { c = $2 } END { print c }')"
    csp_count="$(printf '%s\n' "$headers" | grep -ci '^content-security-policy:' || true)"
    hsts_count="$(printf '%s\n' "$headers" | grep -ci '^strict-transport-security:' || true)"
    noindex_count="$(printf '%s\n' "$headers" | grep -i '^x-robots-tag:' | grep -ci 'noindex' || true)"

    local problems=()
    [ "$csp_count" = "1" ] || problems+=("Content-Security-Policy headers: ${csp_count} (want 1)")
    [ "$hsts_count" -ge 1 ] || problems+=("Strict-Transport-Security missing")
    [ "$noindex_count" = "0" ] || problems+=("X-Robots-Tag contains noindex")

    if [ "${#problems[@]}" -eq 0 ]; then
      echo "verify: ok ${url} (HTTP ${code}) — 1 CSP, HSTS, indexable"
    else
      status=1
      for p in "${problems[@]}"; do echo "verify: FAIL ${url} (HTTP ${code}) — ${p}" >&2; done
    fi
  done
  return "$status"
}

attempts=$((${#delays[@]} + 1))
for ((i = 1; i <= attempts; i++)); do
  echo "verify: round ${i}/${attempts}"
  if check_round; then
    echo "verify: ok after round ${i}/${attempts}"
    exit 0
  fi
  if [ "$i" -lt "$attempts" ]; then
    wait_s="${delays[$((i - 1))]}"
    echo "verify: round ${i} failed — retrying in ${wait_s}s"
    sleep "$wait_s"
  fi
done
echo "verify: FAIL after ${attempts} round(s)" >&2
exit 1
