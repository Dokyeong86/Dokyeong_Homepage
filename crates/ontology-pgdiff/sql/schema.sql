-- Register tables of AP-003 appendix A §3 (Proposed), for the PG differential test (HP-033 ③).
-- Run with search_path set to a test schema; the `app` schema and the runtime role are created by
-- the harness (shared by all test schemas). Every table: user_id leading key, RLS FORCE,
-- policy user_id = app.current_user_id() (ADR-0003 §3.3: unset or '' scope → error 42501).

CREATE TABLE events (
  user_id uuid NOT NULL, event_id uuid NOT NULL,
  replica_id uuid NOT NULL, hlc bigint NOT NULL,
  schema_version smallint NOT NULL, type text NOT NULL,
  payload jsonb NOT NULL, content_hash bytea NOT NULL CHECK (octet_length(content_hash) = 32),
  received_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, event_id)
);
CREATE INDEX events_order ON events (user_id, hlc, replica_id, event_id);

CREATE TABLE entity_channel (
  user_id uuid NOT NULL, entity_id uuid NOT NULL, channel text NOT NULL,
  ok_hlc bigint NOT NULL, ok_replica uuid NOT NULL, ok_event uuid NOT NULL,
  state text NOT NULL CHECK (state IN ('asserted', 'tombstoned')),
  kind text CHECK ((state = 'asserted') = (kind IS NOT NULL)),
  provenance jsonb NOT NULL,
  PRIMARY KEY (user_id, entity_id, channel)
);
CREATE TABLE entity_kind_last (
  user_id uuid NOT NULL, entity_id uuid NOT NULL,
  ok_hlc bigint NOT NULL, ok_replica uuid NOT NULL, ok_event uuid NOT NULL,
  kind text NOT NULL,
  PRIMARY KEY (user_id, entity_id)
);
CREATE TABLE user_tombstone (
  user_id uuid NOT NULL, entity_id uuid NOT NULL,
  ok_hlc bigint NOT NULL, ok_replica uuid NOT NULL, ok_event uuid NOT NULL,
  PRIMARY KEY (user_id, entity_id, ok_event)
);
CREATE TABLE user_restore (
  user_id uuid NOT NULL, entity_id uuid NOT NULL,
  ok_hlc bigint NOT NULL, ok_replica uuid NOT NULL, ok_event uuid NOT NULL,
  PRIMARY KEY (user_id, entity_id)
);
CREATE TABLE property_register (
  user_id uuid NOT NULL, entity_id uuid NOT NULL, key text NOT NULL, channel text NOT NULL,
  ok_hlc bigint NOT NULL, ok_replica uuid NOT NULL, ok_event uuid NOT NULL,
  value jsonb,
  provenance jsonb NOT NULL,
  PRIMARY KEY (user_id, entity_id, key, channel)
);
CREATE TABLE relation_add (
  user_id uuid NOT NULL, relation_id uuid NOT NULL,
  src_id uuid NOT NULL, dst_id uuid NOT NULL, kind text NOT NULL,
  ok_hlc bigint NOT NULL, ok_replica uuid NOT NULL, ok_event uuid NOT NULL,
  provenance jsonb NOT NULL,
  PRIMARY KEY (user_id, relation_id)
);
CREATE INDEX relation_add_src ON relation_add (user_id, src_id, kind) INCLUDE (dst_id, relation_id);
CREATE INDEX relation_add_dst ON relation_add (user_id, dst_id, kind) INCLUDE (src_id, relation_id);
CREATE TABLE relation_removed (
  user_id uuid NOT NULL, relation_id uuid NOT NULL,
  PRIMARY KEY (user_id, relation_id)
);
CREATE TABLE merge_edge (
  user_id uuid NOT NULL, merge_id uuid NOT NULL, a uuid NOT NULL, b uuid NOT NULL,
  actor text NOT NULL CHECK (actor IN ('auto', 'user')),
  -- Not in appendix A §3: MergeActor::Auto carries the policy version (needed to rebuild it).
  actor_policy_version smallint CHECK ((actor = 'auto') = (actor_policy_version IS NOT NULL)),
  evidence jsonb NOT NULL,
  ok_hlc bigint NOT NULL, ok_replica uuid NOT NULL, ok_event uuid NOT NULL,
  PRIMARY KEY (user_id, merge_id)
);
CREATE TABLE merge_reverted (
  user_id uuid NOT NULL, merge_id uuid NOT NULL,
  PRIMARY KEY (user_id, merge_id)
);
CREATE TABLE merge_rejected (
  user_id uuid NOT NULL, a uuid NOT NULL, b uuid NOT NULL, CHECK (a < b),
  PRIMARY KEY (user_id, a, b)
);
CREATE TABLE suppression (
  user_id uuid NOT NULL, suppression_id uuid NOT NULL,
  target jsonb NOT NULL, target_key text NOT NULL,
  ok_hlc bigint NOT NULL, ok_replica uuid NOT NULL, ok_event uuid NOT NULL,
  PRIMARY KEY (user_id, suppression_id)
);
CREATE INDEX suppression_target ON suppression (user_id, target_key);
CREATE TABLE suppression_lifted (
  user_id uuid NOT NULL, suppression_id uuid NOT NULL,
  PRIMARY KEY (user_id, suppression_id)
);
CREATE TABLE entity_canonical (
  user_id uuid NOT NULL, entity_id uuid NOT NULL, canonical_id uuid NOT NULL,
  PRIMARY KEY (user_id, entity_id)
);
CREATE TABLE canonical_state (
  user_id uuid PRIMARY KEY, refreshed_at_event uuid, refreshed_at timestamptz NOT NULL
);
CREATE TABLE outbox (
  user_id uuid NOT NULL, event_id uuid NOT NULL, topic text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, event_id, topic)
);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['events', 'entity_channel', 'entity_kind_last', 'user_tombstone',
    'user_restore', 'property_register', 'relation_add', 'relation_removed', 'merge_edge',
    'merge_reverted', 'merge_rejected', 'suppression', 'suppression_lifted', 'entity_canonical',
    'canonical_state', 'outbox']
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY tenant ON %I USING (user_id = app.current_user_id()) '
                   'WITH CHECK (user_id = app.current_user_id())', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO pgdiff_runtime', t);
  END LOOP;
END $$;
