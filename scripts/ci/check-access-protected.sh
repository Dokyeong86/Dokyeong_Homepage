#!/usr/bin/env bash
# check-access-protected.sh <https-url> — fail-closed Cloudflare Access probe (ADR-0007 §3.4 G4,
# HP-020 C-8, BASELINE SEC-12). Sends ONE unauthenticated request (no redirects followed) and passes
# only if the URL is behind Access:
#   - 401 or 403, or
#   - 302/303 whose redirect host ends with ".cloudflareaccess.com".
# Everything else fails: 2xx (publicly served), 404, 5xx, other redirects, DNS/TLS/connection errors.
# Prints the URL, status and redirect host only — never cookies or full headers.
set -euo pipefail

url="${1:-}"
if [[ ! "$url" =~ ^https://[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+(/[^[:space:]]*)?$ ]]; then
  # Also catches an unset CF_WORKERS_SUBDOMAIN ("...preview..workers.dev").
  echo "access-check: FAIL invalid URL '${url}' (is CF_WORKERS_SUBDOMAIN set?)" >&2
  exit 1
fi

if ! result="$(curl -sS --proto '=https' --max-time 20 -o /dev/null -w '%{http_code} %{redirect_url}' "$url")"; then
  echo "access-check: FAIL ${url} — request failed (fail-closed)" >&2
  exit 1
fi

code="${result%% *}"
redirect="${result#* }"
[ "$redirect" = "$result" ] && redirect=""

redirect_host=""
if [ -n "$redirect" ]; then
  redirect_host="${redirect#*://}"
  redirect_host="${redirect_host%%[/?#]*}"
  redirect_host="${redirect_host##*@}"
  redirect_host="${redirect_host%%:*}"
  redirect_host="$(printf '%s' "$redirect_host" | tr '[:upper:]' '[:lower:]')"
fi

case "$code" in
  401 | 403)
    echo "access-check: ok ${url} — HTTP ${code} without credentials"
    exit 0
    ;;
  302 | 303)
    if [[ "$redirect_host" == *.cloudflareaccess.com ]]; then
      echo "access-check: ok ${url} — HTTP ${code} → ${redirect_host} (Cloudflare Access login)"
      exit 0
    fi
    ;;
esac

echo "access-check: FAIL ${url} — HTTP ${code}${redirect_host:+ → ${redirect_host}} is not an Access challenge (fail-closed)" >&2
exit 1
