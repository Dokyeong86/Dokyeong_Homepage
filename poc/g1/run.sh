#!/usr/bin/env bash
# PoC G1a (D-032 ②, AP-008 §7 G1 — local part). Reproduces docs/dev/POC-G1A.md.
#
#   bash poc/g1/run.sh [out-dir]          # default: poc/g1/out (git-ignored)
#
# Needs Docker and Rust (repo toolchain). Starts a throw-away PostgreSQL 17 container with its data
# in a Docker volume (outside the repository), no published ports, trust auth inside the container
# only. No external sign-up, no cloud resource. Removes the container and volume at the end unless
# KEEP=1.
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
OUT="${1:-$HERE/out}"
mkdir -p "$OUT"
OUT="$(cd "$OUT" && pwd)"

# postgres:17 (17.12-1.pgdg13+1), multi-arch index digest read from registry-1.docker.io 2026-12-13.
IMAGE="postgres:17@sha256:97fb53376be3e4fb1a8a61421daa69dcc3bf2fa39bda3259f5245f9a455af1a9"
NAME="g1a-pg"
VOLUME="g1a-data"
WARMUP="${WARMUP:-50}"
RUNS="${RUNS:-200}"

# tag  nodes  owner uuid
USERS=(
  "u1 10000 00000000-0000-7000-8000-000000000001"
  "u2 100000 00000000-0000-7000-8000-000000000002"
  "u3 200000 00000000-0000-7000-8000-000000000003"
  "u4 1000000 00000000-0000-7000-8000-000000000004"
)
QUERIES=(q1_neighbors q2_two_hop q3_path3 q4_shortest)

log() { printf '[g1a %(%H:%M:%S)T] %s\n' -1 "$*"; }
pg() { docker exec -i "$NAME" psql -X -q -v ON_ERROR_STOP=1 -U postgres -d postgres "$@"; }
app() { docker exec -i "$NAME" psql -X -q -A -t -v ON_ERROR_STOP=1 -U app_runtime -d postgres "$@"; }

cleanup() {
  if [ "${KEEP:-0}" != 1 ]; then
    docker rm -f "$NAME" >/dev/null 2>&1 || true
    docker volume rm "$VOLUME" >/dev/null 2>&1 || true
  fi
}
trap cleanup EXIT

log "start $IMAGE"
docker rm -f "$NAME" >/dev/null 2>&1 || true
docker volume rm "$VOLUME" >/dev/null 2>&1 || true
docker run -d --name "$NAME" --shm-size=1g \
  -e POSTGRES_HOST_AUTH_METHOD=trust \
  -v "$VOLUME":/var/lib/postgresql/data \
  "$IMAGE" >/dev/null
for _ in $(seq 1 60); do
  docker exec "$NAME" pg_isready -U postgres -q && break
  sleep 1
done
# The entrypoint restarts the server once after init; wait for the final instance.
sleep 3
for _ in $(seq 1 60); do
  docker exec "$NAME" pg_isready -U postgres -q && break
  sleep 1
done

{
  echo "image=$IMAGE"
  pg -A -t -c "SELECT version();"
  for s in shared_buffers work_mem effective_cache_size max_parallel_workers_per_gather jit; do
    echo "$s=$(pg -A -t -c "SHOW $s;")"
  done
  echo "host_cpus=$(nproc) host_mem_kib=$(awk '/MemTotal/ {print $2}' /proc/meminfo)"
  echo "cpu=$(awk -F': ' '/model name/ {print $2; exit}' /proc/cpuinfo)"
} >"$OUT/environment.txt"

log "schema"
pg <"$HERE/sql/schema.sql"

for u in "${USERS[@]}"; do
  read -r tag n owner <<<"$u"
  log "generate $tag: $n nodes, $((5 * n)) edges"
  start=$(date +%s.%N)
  pg -v owner="$owner" -v tag="$tag" -v n="$n" <"$HERE/sql/generate.sql"
  echo "$tag nodes=$n edges=$((5 * n)) generate_s=$(awk -v s="$start" -v e="$(date +%s.%N)" 'BEGIN { printf "%.1f", e - s }')" >>"$OUT/generate.txt"
done

log "indexes (config A) + analyze"
start=$(date +%s.%N)
pg <"$HERE/sql/indexes_a.sql"
echo "indexes_a_s=$(awk -v s="$start" -v e="$(date +%s.%N)" 'BEGIN { printf "%.1f", e - s }')" >>"$OUT/generate.txt"
pg -A -t -F ' ' -c "SELECT relname, pg_size_pretty(pg_total_relation_size(oid)) FROM pg_class WHERE relname IN ('entities','relations','relations_src','relations_dst','entities_pkey','relations_pkey') ORDER BY 1;" >"$OUT/sizes_a.txt"

log "isolation check (as app_runtime)"
app -v u1="${USERS[0]##* }" -v u2="${USERS[1]##* }" <"$HERE/sql/isolation.sql" | tee "$OUT/isolation.txt"
expect() { grep -qx "$1" "$OUT/isolation.txt" || { echo "isolation FAIL: expected '$1'" >&2; exit 1; }; }
expect "u1_relations|50000"
expect "u1_foreign_rows|0"
expect "u1_reads_u2_node|0"
# Unset scope and the '' left after a committed SET LOCAL must both fail loudly (42501).
expect_scope_error() {
  local out
  if out="$(app -c "$1" 2>&1)"; then
    echo "isolation FAIL: expected 42501 for: $1 (got: $out)" >&2
    exit 1
  fi
  grep -q "tenant scope not set" <<<"$out" || { echo "isolation FAIL: wrong error: $out" >&2; exit 1; }
  echo "$2|error 42501" | tee -a "$OUT/isolation.txt"
}
expect_scope_error "SELECT count(*) FROM relations" "unscoped_relations"
expect_scope_error "BEGIN; SET LOCAL app.user_id = '${USERS[0]##* }'; COMMIT; SELECT count(*) FROM relations" "after_commit_relations"
log "isolation ok"

log "graph shape"
for u in "${USERS[@]}"; do
  read -r tag n owner <<<"$u"
  pg -A -t -F ' ' -v owner="$owner" -v tag="$tag" -v n="$n" <<'SQL' >>"$OUT/shape.txt"
SELECT :'tag', 'max_in_degree', max(c) FROM (SELECT count(*) c FROM relations WHERE owner_id = :'owner'::uuid GROUP BY dst_id) d;
SELECT :'tag', 'two_hop_nodes_avg_max_of_50', round(avg(c)), max(c) FROM generate_series(1, 50) s,
  LATERAL (
    WITH RECURSIVE walk(node, depth) AS (
      SELECT md5(:'tag' || '-' || (1 + (s * 7919) % :n))::uuid, 0
      UNION
      SELECT nb.id, w.depth + 1 FROM walk w CROSS JOIN LATERAL (
        SELECT dst_id AS id FROM relations WHERE owner_id = :'owner'::uuid AND src_id = w.node
        UNION ALL
        SELECT src_id FROM relations WHERE owner_id = :'owner'::uuid AND dst_id = w.node) nb
      WHERE w.depth < 2)
    SELECT count(DISTINCT node) AS c FROM walk) x;
SQL
done
cat "$OUT/shape.txt"

docker exec "$NAME" mkdir -p /bench /logs
for q in "${QUERIES[@]}"; do
  docker cp "$HERE/bench/$q.sql" "$NAME:/bench/$q.sql"
done

bench() { # config
  local cfg="$1" u tag n owner q prefix
  for u in "${USERS[@]}"; do
    read -r tag n owner <<<"$u"
    for q in "${QUERIES[@]}"; do
      local args=(-n -U app_runtime -d postgres -c 1 -j 1 -f "/bench/$q.sql"
        -D "owner='$owner'" -D "tag='$tag'" -D "n=$n")
      docker exec -w /logs "$NAME" pgbench "${args[@]}" -t "$WARMUP" >/dev/null 2>&1
      prefix="${cfg}_${tag}_${q}"
      docker exec -w /logs "$NAME" sh -c "rm -f ${prefix}*"
      docker exec -w /logs "$NAME" pgbench "${args[@]}" -t "$RUNS" --log --log-prefix="$prefix" \
        >"$OUT/pgbench_${prefix}.txt" 2>&1
      docker exec -w /logs "$NAME" sh -c "cat ${prefix}.*" >"$OUT/log_${prefix}.txt"
      printf '%s %s %s %s\n' "$cfg" "$tag" "$q" \
        "$(python3 -I "$HERE/percentiles.py" "$OUT/log_${prefix}.txt")" | tee -a "$OUT/latency.txt"
    done
  done
}

: >"$OUT/latency.txt"
log "bench config A (AP-008 §5 indexes): warmup $WARMUP, measured $RUNS per query"
bench A

explain() { # label
  app -v owner="${USERS[3]##* }" <"$HERE/sql/explain.sql" >"$OUT/explain_$1.txt"
}
explain function

if [ "${COMPARE_NULLIF:-1}" = 1 ]; then
  log "policy comparison: NULLIF policy (first run), config A"
  pg <"$HERE/sql/policy_nullif.sql"
  explain nullif
  cp "$OUT/latency.txt" "$OUT/latency_function_only.txt"
  : >"$OUT/latency.txt"
  bench N
  mv "$OUT/latency.txt" "$OUT/latency_nullif.txt"
  mv "$OUT/latency_function_only.txt" "$OUT/latency.txt"
  pg <"$HERE/sql/policy_function.sql"
fi

log "indexes (config B, covering) + analyze"
pg <"$HERE/sql/indexes_b.sql"
pg -A -t -F ' ' -c "SELECT relname, pg_size_pretty(pg_total_relation_size(oid)) FROM pg_class WHERE relname IN ('relations_src_cov','relations_dst_cov') ORDER BY 1;" >"$OUT/sizes_b.txt"
log "bench config B"
bench B

log "export edge lists for the algorithm run"
for u in "${USERS[@]}"; do
  read -r tag n owner <<<"$u"
  pg -c "COPY (SELECT src_id, dst_id FROM relations WHERE owner_id = '$owner') TO STDOUT WITH (FORMAT csv)" \
    >"$OUT/edges_${tag}.csv"
done

log "Rust in-memory algorithms (release)"
cargo build --release --quiet --manifest-path "$HERE/algo/Cargo.toml"
: >"$OUT/algo.txt"
for u in "${USERS[@]}"; do
  read -r tag _ _ <<<"$u"
  "$HERE/algo/target/release/g1a-algo" "$OUT/edges_${tag}.csv" | sed "s/^/$tag /" | tee -a "$OUT/algo.txt"
done
rm -f "$OUT"/edges_*.csv

log "done → $OUT"
