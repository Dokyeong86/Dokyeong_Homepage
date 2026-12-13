-- Config A: exactly the AP-008 §5 indexes.
DROP INDEX IF EXISTS relations_src, relations_dst, relations_src_cov, relations_dst_cov;
CREATE INDEX relations_src ON relations (owner_id, src_id, kind);
CREATE INDEX relations_dst ON relations (owner_id, dst_id, kind);
VACUUM (ANALYZE) entities;
VACUUM (ANALYZE) relations;
