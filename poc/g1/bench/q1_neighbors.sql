-- 1-hop neighbors (both directions). pgbench -D owner="'<uuid>'" -D tag="'<tag>'" -D n=<nodes>
\set a random(1, :n)
BEGIN;
SET LOCAL app.user_id = :owner;
SELECT dst_id AS id FROM relations
 WHERE owner_id = :owner AND src_id = md5(:tag || '-' || :a)::uuid
UNION
SELECT src_id FROM relations
 WHERE owner_id = :owner AND dst_id = md5(:tag || '-' || :a)::uuid;
COMMIT;
