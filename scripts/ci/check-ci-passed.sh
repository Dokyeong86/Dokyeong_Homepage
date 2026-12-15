#!/usr/bin/env bash
# `bash scripts/ci/check-ci-passed.sh <sha>` — the production deploy proceeds only if the `ci`
# workflow succeeded on exactly this commit (HP-036 §6: replaces GitLab's same-pipeline `needs`).
# Uses the GitHub CLI preinstalled on GitHub-hosted runners with the job token (`actions: read`).
# Env: GH_TOKEN, GITHUB_REPOSITORY.
set -euo pipefail

sha="${1:-}"
[[ "$sha" =~ ^[0-9a-f]{40}$ ]] || { echo "ci-passed: FAIL invalid commit sha" >&2; exit 1; }
: "${GITHUB_REPOSITORY:?GITHUB_REPOSITORY is not set}"
count="$(gh api "repos/${GITHUB_REPOSITORY}/actions/workflows/ci.yml/runs?head_sha=${sha}&status=success&per_page=1" --jq '.total_count')"
if [[ "$count" =~ ^[0-9]+$ ]] && [ "$count" -gt 0 ]; then
  echo "ci-passed: ci.yml succeeded on ${sha}"
  exit 0
fi
echo "ci-passed: FAIL no successful ci.yml run on ${sha} — run CI on main first" >&2
exit 1
