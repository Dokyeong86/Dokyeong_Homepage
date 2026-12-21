-- Plans of q1 (1-hop) and q3 (3-hop) for one u4 node under the current policy, as app_runtime.
BEGIN;
SET LOCAL app.user_id = :'owner';
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF, TIMING OFF, SUMMARY OFF)
SELECT dst_id AS id FROM relations WHERE owner_id = :'owner'::uuid AND src_id = md5('u4-123')::uuid
UNION
SELECT src_id FROM relations WHERE owner_id = :'owner'::uuid AND dst_id = md5('u4-123')::uuid;
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF, TIMING OFF, SUMMARY OFF)
WITH RECURSIVE walk(node, depth) AS (
  SELECT md5('u4-123')::uuid, 0
  UNION
  SELECT nb.id, w.depth + 1 FROM walk w CROSS JOIN LATERAL (
    SELECT dst_id AS id FROM relations WHERE owner_id = :'owner'::uuid AND src_id = w.node
    UNION ALL
    SELECT src_id FROM relations WHERE owner_id = :'owner'::uuid AND dst_id = w.node) nb
  WHERE w.depth < 3)
SELECT EXISTS (SELECT 1 FROM walk WHERE node = md5('u4-456')::uuid);
COMMIT;
