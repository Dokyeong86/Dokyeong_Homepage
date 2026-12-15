#!/usr/bin/env bash
# check-access-protected.sh <https-url> [post-upload] — fail-closed Cloudflare Access probe
# (ADR-0007 §3.4 G4, HP-020 C-8, BASELINE SEC-12). Sends ONE unauthenticated request (no redirects
# followed) and passes only if the URL is behind Access:
#   - 401, or 403 WITHOUT a `cf-mitigated` response header, or
#   - 302/303 whose redirect host ends with ".cloudflareaccess.com".
# A 403 that carries `cf-mitigated` (e.g. `challenge`) is a Cloudflare bot challenge / WAF block, not
# Access, so it fails (REVIEW-HP-020 m1). Everything else fails too: 2xx (publicly served), 404, 5xx,
# other redirects, DNS/TLS/connection errors.
#
# `post-upload` (ci.yml deploy-preview, after `wrangler versions upload`): on failure also prints the Owner
# action, because the version is already uploaded and may be reachable (REVIEW-HP-020 m4,
# docs/dev/CLOUDFLARE-SETUP.md §preview).
#
# Prints the URL, status, redirect host and the cf-mitigated value only — never cookies or full
# headers.
set -euo pipefail

url="${1:-}"
mode="${2:-}"
if [ -n "$mode" ] && [ "$mode" != "post-upload" ]; then
  echo "access-check: FAIL unknown mode '${mode}' (use: post-upload)" >&2
  exit 1
fi

owner_action() {
  [ "$mode" = "post-upload" ] || return 0
  cat >&2 <<'MSG'
access-check: OWNER ACTION REQUIRED — the preview version is already uploaded and its alias may be
publicly reachable. Do this before re-running the job (docs/dev/CLOUDFLARE-SETUP.md §preview):
  1. Cloudflare dashboard → Workers → dokyeong-web-preview → Settings: turn OFF Preview URLs.
  2. Zero Trust → Access → Applications → dokyeong-preview: check that the application domain
     covers the alias host (*-dokyeong-web-preview.<subdomain>.workers.dev) and the policy is Allow
     for the Owner only.
  3. Open the alias URL in a private window: it must show the Access login.
  4. Turn Preview URLs back on, then re-run the deploy-preview job.
MSG
}

fail() {
  echo "access-check: FAIL $*" >&2
  owner_action
  exit 1
}

if [[ ! "$url" =~ ^https://[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+(/[^[:space:]]*)?$ ]]; then
  # Also catches an unset CF_WORKERS_SUBDOMAIN ("...preview..workers.dev").
  fail "invalid URL '${url}' (is CF_WORKERS_SUBDOMAIN set?)"
fi

# Response headers go to stdout (-D -), the write-out is the last line.
if ! out="$(curl -sS --proto '=https' --max-time 20 -o /dev/null -D - -w '\n%{http_code} %{redirect_url}' "$url")"; then
  fail "${url} — request failed (fail-closed)"
fi
out="$(printf '%s' "$out" | tr -d '\r')"

result="${out##*$'\n'}"
headers=""
[ "$result" = "$out" ] || headers="${out%$'\n'*}"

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

# Value of the last cf-mitigated header (empty when absent). Only [a-z0-9_-] is printed.
mitigated="$(printf '%s\n' "$headers" | awk 'tolower($0) ~ /^cf-mitigated:/ { v = $0; sub(/^[^:]*:[ \t]*/, "", v); seen = 1 } END { if (seen) print (v == "" ? "(empty)" : v) }')"
mitigated="$(printf '%s' "$mitigated" | tr -cd 'a-zA-Z0-9_()-')"

case "$code" in
  401)
    echo "access-check: ok ${url} — HTTP ${code} without credentials"
    exit 0
    ;;
  403)
    if [ -n "$mitigated" ]; then
      fail "${url} — HTTP 403 with cf-mitigated: ${mitigated} is a Cloudflare challenge/WAF block, not Access (fail-closed)"
    fi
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

fail "${url} — HTTP ${code}${redirect_host:+ → ${redirect_host}} is not an Access challenge (fail-closed)"
