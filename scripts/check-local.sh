#!/usr/bin/env bash
# check-local.sh — run the CI checks before `git push` (ADR-0005 §3, ADR-0014: fewer failed runs).
# Same commands as .github/workflows/ci.yml, by area (areas = scripts/ci/changed-areas.ts).
#
#   bash scripts/check-local.sh                 # areas changed vs. the merge base with origin/main
#   bash scripts/check-local.sh all             # every area
#   bash scripts/check-local.sh ts web secrets  # chosen areas
#   bash scripts/check-local.sh --list          # only print the areas auto mode would run
#   CHECK_BASE=origin/feature bash scripts/check-local.sh
#
# Areas (C-4 paths): ts, rust, pgdiff (PostgreSQL 17 differential test — PGDIFF_DATABASE_URL, or a
# throw-away Docker container), npm, web (preview build + e2e), workers (ontology-wasm → wasm-bindgen
# → Worker typecheck + tests; needs the wasm-bindgen CLI pinned in Cargo.lock, $WASM_BINDGEN or PATH),
# secrets (always in auto mode).
# Not run locally: CodeQL (`sast` job) and the deploy/preview/PoC workflows.
set -euo pipefail

cd "$(dirname "$0")/.."

ALL_AREAS=(secrets ts rust pgdiff npm web workers)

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
  '.github/*')
WEB_PATHS=('apps/web/*' 'packages/*' 'scripts/ci/*' package.json pnpm-lock.yaml pnpm-workspace.yaml
  .npmrc .node-version tsconfig.base.json '.github/*')
RUST_PATHS=('crates/*' 'services/*' Cargo.toml Cargo.lock rust-toolchain.toml rustfmt.toml clippy.toml
  deny.toml scripts/check-domain-deps.sh '.github/*')
PGDIFF_PATHS=('crates/ontology-core/*' 'crates/ontology-pgdiff/*' 'crates/domain-core/*' Cargo.lock '.github/*')
WORKERS_PATHS=('workers/*' 'crates/ontology-core/*' 'crates/ontology-wasm/*' 'crates/domain-core/*'
  'scripts/wasm/*' Cargo.toml Cargo.lock rust-toolchain.toml pnpm-lock.yaml package.json pnpm-workspace.yaml
  tsconfig.base.json 'packages/*' '.github/*')
NPM_PATHS=(package.json 'apps/*/package.json' 'packages/*/package.json' 'tools/*package.json'
  pnpm-lock.yaml pnpm-workspace.yaml .npmrc scripts/ci/check-npm-licenses.ts '.github/*')

detect_areas() {
  local base="${CHECK_BASE:-origin/main}" mb files f
  if ! mb="$(git merge-base "$base" HEAD 2>/dev/null)"; then
    echo "check-local: cannot find merge base with ${base} — running all areas" >&2
    printf '%s\n' "${ALL_AREAS[@]}"
    return
  fi
  files="$( (git diff --name-only "$mb"...HEAD; git diff --name-only; git diff --name-only --cached;
    git ls-files --others --exclude-standard) | sort -u)"
  local ts=0 web=0 rust=0 npm=0 pgdiff=0 workers=0
  while IFS= read -r f; do
    [ -n "$f" ] || continue
    matches_any "$f" "${TS_PATHS[@]}" && ts=1
    matches_any "$f" "${WEB_PATHS[@]}" && web=1
    matches_any "$f" "${RUST_PATHS[@]}" && rust=1
    matches_any "$f" "${NPM_PATHS[@]}" && npm=1
    matches_any "$f" "${PGDIFF_PATHS[@]}" && pgdiff=1
    matches_any "$f" "${WORKERS_PATHS[@]}" && workers=1
  done <<<"$files"
  echo secrets
  [ "$ts" = 1 ] && echo ts
  [ "$rust" = 1 ] && echo rust
  [ "$pgdiff" = 1 ] && echo pgdiff
  [ "$npm" = 1 ] && echo npm
  [ "$web" = 1 ] && echo web
  [ "$workers" = 1 ] && echo workers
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
  run node scripts/ci/check-web-deps.ts
  # Workflow lint (HP-036 §7): checksum-verified binary, installed once into a user cache.
  if ! command -v actionlint >/dev/null; then
    local tools="${XDG_CACHE_HOME:-$HOME/.cache}/dokyeong-tools/bin"
    [ -x "$tools/actionlint" ] || run bash scripts/ci/install-tool.sh actionlint "$tools"
    PATH="$tools:$PATH"
  fi
  run actionlint
}

check_rust() {
  run cargo fmt --all -- --check
  run cargo clippy --workspace --all-targets --locked -- -D warnings
  run env PROPTEST_CASES=256 cargo test --workspace --locked --exclude ontology-pgdiff
  run rustup target add wasm32-unknown-unknown
  run cargo build -p ontology-core --target wasm32-unknown-unknown --locked
  run ./scripts/check-domain-deps.sh
  if command -v cargo-deny >/dev/null; then
    run cargo deny --locked --all-features check
  else
    echo "check-local: cargo-deny not installed — supply-chain-rust runs in CI only" >&2
  fi
}

# Same image digest as the rust-pgdiff service in .github/workflows/ci.yml.
PGDIFF_IMAGE="postgres:17@sha256:97fb53376be3e4fb1a8a61421daa69dcc3bf2fa39bda3259f5245f9a455af1a9"

check_pgdiff() {
  if [ -n "${PGDIFF_DATABASE_URL:-}" ]; then
    run env PROPTEST_CASES=64 cargo test -p ontology-pgdiff --locked
    return
  fi
  if ! command -v docker >/dev/null || ! docker info >/dev/null 2>&1; then
    echo "check-local: pgdiff needs PostgreSQL 17 — set PGDIFF_DATABASE_URL or make Docker available" >&2
    return 1
  fi
  local name="pgdiff-check-$$" port
  run docker run -d --rm --name "$name" -p 127.0.0.1::5432 -e POSTGRES_HOST_AUTH_METHOD=trust "$PGDIFF_IMAGE" >/dev/null
  # shellcheck disable=SC2064 # expand now: the name is fixed for this run
  trap "docker rm -f '$name' >/dev/null 2>&1" RETURN
  port="$(docker port "$name" 5432/tcp | head -n1 | sed 's/.*://')"
  for _ in $(seq 1 60); do
    docker exec "$name" pg_isready -U postgres -q 2>/dev/null && [ "$(docker exec "$name" psql -U postgres -tAc 'select 1' 2>/dev/null)" = 1 ] && break
    sleep 1
  done
  sleep 2
  run env PROPTEST_CASES=64 PGDIFF_DATABASE_URL="postgres://postgres@127.0.0.1:${port}/postgres" \
    cargo test -p ontology-pgdiff --locked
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
  run pnpm --filter @dokyeong/web test:perf
  run pnpm --filter @dokyeong/ui build:gallery
  run pnpm --filter @dokyeong/ui test:e2e
}

# CI: ci.yml wasm-ontology + workers (DEV-POC-LOCAL-02 L0-7).
check_workers() {
  run bash scripts/wasm/build-ontology.sh
  run pnpm workers:check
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
    secrets | ts | rust | pgdiff | npm | web | workers) ;;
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
