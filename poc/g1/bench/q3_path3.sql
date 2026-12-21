-- 3-hop path existence a → b (undirected), full expansion to depth 3 then membership test.
-- Random pairs: mostly unreachable on large graphs → close to the worst case (no early exit).
\set a random(1, :n)
\set b random(1, :n)
BEGIN;
SET LOCAL app.user_id = :owner;
WITH RECURSIVE walk(node, depth) AS (
  SELECT md5(:tag || '-' || :a)::uuid, 0
  UNION
  SELECT nb.id, w.depth + 1
    FROM walk w
    CROSS JOIN LATERAL (
      SELECT dst_id AS id FROM relations WHERE owner_id = :owner AND src_id = w.node
      UNION ALL
      SELECT src_id FROM relations WHERE owner_id = :owner AND dst_id = w.node
    ) nb
   WHERE w.depth < 3
)
SELECT EXISTS (SELECT 1 FROM walk WHERE node = md5(:tag || '-' || :b)::uuid);
COMMIT;
