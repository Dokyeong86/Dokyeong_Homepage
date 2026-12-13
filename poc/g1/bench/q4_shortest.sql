-- Shortest path a → b within <= 3 hops (undirected), path enumeration without node repeats.
\set a random(1, :n)
\set b random(1, :n)
BEGIN;
SET LOCAL app.user_id = :owner;
WITH RECURSIVE walk(node, depth, path) AS (
  SELECT md5(:tag || '-' || :a)::uuid, 0, ARRAY[md5(:tag || '-' || :a)::uuid]
  UNION ALL
  SELECT nb.id, w.depth + 1, w.path || nb.id
    FROM walk w
    CROSS JOIN LATERAL (
      SELECT dst_id AS id FROM relations WHERE owner_id = :owner AND src_id = w.node
      UNION ALL
      SELECT src_id FROM relations WHERE owner_id = :owner AND dst_id = w.node
    ) nb
   WHERE w.depth < 3
     AND w.node <> md5(:tag || '-' || :b)::uuid
     AND NOT nb.id = ANY (w.path)
)
SELECT path FROM walk WHERE node = md5(:tag || '-' || :b)::uuid ORDER BY depth LIMIT 1;
COMMIT;
