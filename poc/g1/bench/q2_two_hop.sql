-- 2-hop expansion: distinct nodes within <= 2 hops (both directions), recursive CTE.
\set a random(1, :n)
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
   WHERE w.depth < 2
)
SELECT count(DISTINCT node) FROM walk;
COMMIT;
