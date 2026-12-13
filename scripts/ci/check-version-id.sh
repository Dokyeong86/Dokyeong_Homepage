#!/usr/bin/env bash
# check-version-id.sh [<version-id>] — input check for the manual `rollback:production` job
# (REVIEW-HP-020 m2, BASELINE SEC-06). Passes for an empty value (wrangler then rolls back to the
# previous version) or a canonical UUID (8-4-4-4-12 hex, the Workers version ID format — confirm
# against the first real `wrangler versions list` output). Anything else fails before wrangler
# runs, so values like `--env=x` cannot be injected as flags. Prints the value only when valid.
set -euo pipefail

if [ "$#" -gt 1 ]; then
  echo "version-id: FAIL expected at most one argument" >&2
  exit 1
fi
id="${1:-}"

if [ -z "$id" ]; then
  echo "version-id: ok (empty — roll back to the previous version)"
  exit 0
fi
if [[ "$id" =~ ^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$ ]]; then
  echo "version-id: ok ${id}"
  exit 0
fi
echo "version-id: FAIL ROLLBACK_VERSION_ID is not a UUID (value not printed)" >&2
exit 1
