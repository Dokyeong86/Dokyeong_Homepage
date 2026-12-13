-- Config B: covering variants (index-only scans for traversal: the other endpoint is INCLUDEd).
DROP INDEX IF EXISTS relations_src, relations_dst, relations_src_cov, relations_dst_cov;
CREATE INDEX relations_src_cov ON relations (owner_id, src_id, kind) INCLUDE (dst_id);
CREATE INDEX relations_dst_cov ON relations (owner_id, dst_id, kind) INCLUDE (src_id);
VACUUM (ANALYZE) entities;
VACUUM (ANALYZE) relations;
