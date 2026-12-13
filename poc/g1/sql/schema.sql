-- PoC G1a schema (AP-008 §5/§7, ADR-0003 §3.2 projection model, AP-003 owner scope).
-- Single-table multi-tenant layout: every row carries owner_id, every index starts with it,
-- RLS FORCE + SET LOCAL app.user_id (ADR-0003 §3.3 / SEC-25). Local PoC only — not a migration.
CREATE TABLE entities (
  owner_id   uuid   NOT NULL,
  id         uuid   NOT NULL,
  kind       text   NOT NULL,
  properties jsonb  NOT NULL DEFAULT '{}',
  version    bigint NOT NULL DEFAULT 1,
  PRIMARY KEY (owner_id, id)
);

CREATE TABLE relations (
  owner_id   uuid NOT NULL,
  id         uuid NOT NULL,
  src_id     uuid NOT NULL,
  dst_id     uuid NOT NULL,
  kind       text NOT NULL,
  properties jsonb NOT NULL DEFAULT '{}',
  valid_from timestamptz,
  valid_to   timestamptz,
  PRIMARY KEY (owner_id, id)
);

ALTER TABLE entities  ENABLE ROW LEVEL SECURITY;
ALTER TABLE entities  FORCE  ROW LEVEL SECURITY;
ALTER TABLE relations ENABLE ROW LEVEL SECURITY;
ALTER TABLE relations FORCE  ROW LEVEL SECURITY;

-- Unset setting → NULL → no rows (fail-closed). NULLIF: once a session has used SET LOCAL, the
-- placeholder GUC reverts to '' (not NULL) after COMMIT, and ''::uuid raises an error — seen in the
-- first G1a run (pooled connections hit this). With NULLIF the policy returns 0 rows instead.
CREATE POLICY owner_isolation ON entities
  USING (owner_id = NULLIF(current_setting('app.user_id', true), '')::uuid)
  WITH CHECK (owner_id = NULLIF(current_setting('app.user_id', true), '')::uuid);
CREATE POLICY owner_isolation ON relations
  USING (owner_id = NULLIF(current_setting('app.user_id', true), '')::uuid)
  WITH CHECK (owner_id = NULLIF(current_setting('app.user_id', true), '')::uuid);

-- Runtime role: not the table owner, no BYPASSRLS, read-only for the PoC.
CREATE ROLE app_runtime LOGIN NOBYPASSRLS;
GRANT SELECT ON entities, relations TO app_runtime;
