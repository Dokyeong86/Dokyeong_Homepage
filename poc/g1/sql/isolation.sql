-- Runs as app_runtime. Each line prints one value; run.sh compares them with the expected ones.
-- 1) No scope set → 0 rows (fail-closed).
SELECT 'unscoped_relations', count(*) FROM relations;
-- 2) Scoped to U1 → only U1's rows.
BEGIN;
SET LOCAL app.user_id = :'u1';
SELECT 'u1_relations', count(*) FROM relations;
SELECT 'u1_foreign_rows', count(*) FROM relations WHERE owner_id <> :'u1'::uuid;
-- 3) U1 scope asking for U2's node by id and owner → nothing.
SELECT 'u1_reads_u2_node', count(*) FROM relations
 WHERE owner_id = :'u2'::uuid AND src_id = md5('u2-1')::uuid;
COMMIT;
-- 4) Scope is transaction-local: gone after COMMIT.
SELECT 'after_commit_relations', count(*) FROM relations;
