#!/usr/bin/env bash
# check-local.sh — run the GitLab CI checks on the PC before `git push` (ADR-0005 §3, ADR-0013 §8.2
# #3: fewer failed pipelines = fewer compute minutes). Same commands as .gitlab-ci.yml, by area.
#
#   bash scripts/check-local.sh                 # areas changed vs. the merge base with origin/main
#   bash scripts/check-local.sh all             # every area
#   bash scripts/check-local.sh ts web secrets  # chosen areas
#   bash scripts/check-local.sh --list          # only print the areas auto mode would run
#   CHECK_BASE=origin/feature bash scripts/check-local.sh
#
# Areas (C-4 paths): ts, rust, npm, web (preview build + e2e), secrets (always in auto mode).
# Not run locally: the GitLab SAST template (semgrep-sast/sast:gate) and deploy jobs.
set -euo pipefail

cd "$(dirname "$0")/.."

ALL_AREAS=(secrets ts rust npm web)

matches_any() {
  local f="$1"
  shift
  local p
  for p in "$@"; do
    # shellcheck disable=SC2053 # glob match on purpose; * also matches "/" inside [[ ]]
    [[ "$f" == $p ]] && return 0
  done
  return 1
}

TS_PATHS=('apps/*' 'packages/*' 'tools/*' 'scripts/*' package.json pnpm-lock.yaml pnpm-workspace.yaml
  .npmrc .node-version tsconfig.base.json eslint.config.js .prettierrc.json .prettierignore
  renovate.json5 .gitlab-ci.yml)
WEB_PATHS=('apps/web/*' 'packages/*' 'scripts/ci/*' package.json pnpm-lock.yaml pnpm-workspace.yaml
  .npmrc .node-version tsconfig.base.json .gitlab-ci.yml)
RUST_PATHS=('crates/*' 'services/*' Cargo.toml Cargo.lock rust-toolchain.toml rustfmt.toml clippy.toml
  deny.toml scripts/check-domain-deps.sh .gitlab-ci.yml)
NPM_PATHS=(package.json 'apps/*/package.json' 'packages/*/package.json' 'tools/*package.json'
  pnpm-lock.yaml pnpm-workspace.yaml .npmrc scripts/ci/check-npm-licenses.ts .gitlab-ci.yml)

detect_areas() {
  local base="${CHECK_BASE:-origin/main}" mb files f
  if ! mb="$(git merge-base "$base" HEAD 2>/dev/null)"; then
    echo "check-local: cannot find merge base with ${base} — running all areas" >&2
    printf '%s\n' "${ALL_AREAS[@]}"
    return
  fi
  files="$( (git diff --name-only "$mb"...HEAD; git diff --name-only; git diff --name-only --cached;
    git ls-files --others --exclude-standard) | sort -u)"
  local ts=0 web=0 rust=0 npm=0
  while IFS= read -r f; do
    [ -n "$f" ] || continue
    matches_any "$f" "${TS_PATHS[@]}" && ts=1
    matches_any "$f" "${WEB_PATHS[@]}" && web=1
    matches_any "$f" "${RUST_PATHS[@]}" && rust=1
    matches_any "$f" "${NPM_PATHS[@]}" && npm=1
  done <<<"$files"
  echo secrets
  [ "$ts" = 1 ] && echo ts
  [ "$rust" = 1 ] && echo rust
  [ "$npm" = 1 ] && echo npm
  [ "$web" = 1 ] && echo web
  return 0
}

run() {
  echo "+ $*"
  "$@"
}

check_secrets() {
  if ! command -v gitleaks >/dev/null; then
    echo "check-local: gitleaks not found (Dev Container has it; see docs/dev/PC-SETUP.md)" >&2
    return 1
  fi
  run gitleaks git . --redact --no-banner --exit-code 1
}

check_ts() {
  run pnpm typecheck
  run pnpm lint
  run pnpm format:check
  run pnpm test
  run node scripts/ci/check-ci-policy.ts
  run bash scripts/check-no-server-actions.sh
}

check_rust() {
  run cargo fmt --all -- --check
  run cargo clippy --workspace --all-targets --locked -- -D warnings
  run env PROPTEST_CASES=256 cargo test --workspace --locked
  run rustup target add wasm32-unknown-unknown
  run cargo build -p ontology-core --target wasm32-unknown-unknown --locked
  run ./scripts/check-domain-deps.sh
  if command -v cargo-deny >/dev/null; then
    run cargo deny --locked --all-features check
  else
    echo "check-local: cargo-deny not installed — supply-chain:rust runs in CI only" >&2
  fi
}

check_npm() {
  run pnpm audit --audit-level high
  run node scripts/ci/check-npm-licenses.ts
}

check_web() {
  run pnpm --filter @dokyeong/design-tokens build
  run pnpm --filter @dokyeong/web build:preview
  run node scripts/ci/check-preview-artifact.ts apps/web/out
  run pnpm --filter @dokyeong/web test:e2e
  run pnpm --filter @dokyeong/ui build:gallery
  run pnpm --filter @dokyeong/ui test:e2e
}

areas=()
if [ "${1:-}" = "--list" ]; then
  detect_areas
  exit 0
elif [ "$#" -eq 0 ]; then
  mapfile -t areas < <(detect_areas)
elif [ "$1" = "all" ]; then
  areas=("${ALL_AREAS[@]}")
else
  areas=("$@")
fi

echo "check-local: areas = ${areas[*]}"
for area in "${areas[@]}"; do
  case "$area" in
    secrets | ts | rust | npm | web) ;;
    *)
      echo "check-local: unknown area '$area' (use: ${ALL_AREAS[*]} | all)" >&2
      exit 2
      ;;
  esac
done
[ -d node_modules ] || run pnpm install --frozen-lockfile
for area in "${areas[@]}"; do
  echo "== ${area} =="
  "check_${area}"
done
echo "check-local: ok (${areas[*]})"
