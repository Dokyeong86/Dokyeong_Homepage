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

-- Tenant scope function of ADR-0003 §3.3 (decided 2026-12-13 after the first G1a run): unset or ''
-- scope is an error (42501), never zero rows. The first run's NULLIF policy is kept in
-- sql/policy_nullif.sql only for the latency/plan comparison (POC-G1A §5).
CREATE SCHEMA app;
CREATE FUNCTION app.current_user_id() RETURNS uuid
  LANGUAGE plpgsql STABLE SET search_path = pg_catalog AS $$
DECLARE v text := current_setting('app.user_id', true);
BEGIN
  IF v IS NULL OR v = '' THEN
    RAISE EXCEPTION 'tenant scope not set' USING ERRCODE = '42501';
  END IF;
  RETURN v::uuid;
END $$;
CREATE POLICY owner_isolation ON entities
  USING (owner_id = app.current_user_id())
  WITH CHECK (owner_id = app.current_user_id());
CREATE POLICY owner_isolation ON relations
  USING (owner_id = app.current_user_id())
  WITH CHECK (owner_id = app.current_user_id());

-- Runtime role: not the table owner, no BYPASSRLS, read-only for the PoC.
CREATE ROLE app_runtime LOGIN NOBYPASSRLS;
GRANT SELECT ON entities, relations TO app_runtime;
GRANT USAGE ON SCHEMA app TO app_runtime;
GRANT EXECUTE ON FUNCTION app.current_user_id() TO app_runtime;
