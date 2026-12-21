//! Harness for the PG differential test (AP-003 appendix A §4, §6).
//!
//! - `Db::setup(schema)`: fresh test schema with the register tables (`sql/schema.sql`), the
//!   shared `app.current_user_id()` (ADR-0003 §3.3) and the non-owner runtime role.
//! - `Db::apply`: one transaction per event, as the runtime role under `SET LOCAL app.user_id`:
//!   events row (canonical serde_json bytes, SHA-256 in SQL) → duplicate/conflict check → the
//!   plan's register ops as monotone SQL → `RefreshCanonical` under the user's advisory lock.
//! - `Db::read`: the tables back into an `ontology_core::RegisterState` + canonical rows.
#![allow(dead_code, clippy::unwrap_used, clippy::expect_used)]

use std::collections::{BTreeMap, BTreeSet};
use std::str::FromStr;

use ontology_core::identity::MatchEvidence;
use ontology_core::plan::{channel_text, type_tag};
use ontology_core::registers::{
    ChannelRow, MergeRow, PropertyRow, RegisterState, RelationRow, SuppressionRow,
    resolve_canonical,
};
use ontology_core::{
    ChannelState, EntityId, EntityKind, Event, EventId, FactRef, Hlc, MergeActor, MergeId,
    OrderKey, OwnerId, PropertyKey, PropertyValue, Provenance, ProviderId, RegisterOp, RelationId,
    RelationKind, ReplicaId, SourceKind, SuppressionId, plan,
};
use serde::de::DeserializeOwned;
use tokio_postgres::{Client, NoTls, Row, Transaction};

pub const SCHEMA_SQL: &str = include_str!("../../sql/schema.sql");
pub const RUNTIME_ROLE: &str = "pgdiff_runtime";

/// `PGDIFF_DATABASE_URL` is required: the test fails (never skips) without a database.
pub fn database_url() -> String {
    std::env::var("PGDIFF_DATABASE_URL").expect(
        "PGDIFF_DATABASE_URL is not set. Run `bash scripts/check-local.sh pgdiff` or point it at a \
         PostgreSQL 17 superuser connection (CI job rust:pgdiff).",
    )
}

pub async fn connect() -> Client {
    let (client, connection) = tokio_postgres::connect(&database_url(), NoTls)
        .await
        .unwrap();
    tokio::spawn(async move {
        if let Err(e) = connection.await {
            eprintln!("connection error: {e}");
        }
    });
    client
}

/// Outcome of applying one event (mirrors `Graph::apply`).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Applied {
    New,
    Duplicate,
    ConflictingDuplicate,
    Rejected,
}

pub struct Db {
    pub schema: String,
    admin: Client,
}

const SHARED_SETUP: &str = r"
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pgdiff_runtime') THEN
    CREATE ROLE pgdiff_runtime NOLOGIN NOBYPASSRLS;
  END IF;
END $$;
CREATE SCHEMA IF NOT EXISTS app;
CREATE OR REPLACE FUNCTION app.current_user_id() RETURNS uuid
  LANGUAGE plpgsql STABLE SET search_path = pg_catalog AS $f$
DECLARE v text := current_setting('app.user_id', true);
BEGIN
  IF v IS NULL OR v = '' THEN
    RAISE EXCEPTION 'tenant scope not set' USING ERRCODE = '42501';
  END IF;
  RETURN v::uuid;
END $f$;
GRANT USAGE ON SCHEMA app TO pgdiff_runtime;
GRANT EXECUTE ON FUNCTION app.current_user_id() TO pgdiff_runtime;
";

impl Db {
    /// Fresh schema `name` (dropped first). Shared objects are created idempotently.
    pub async fn setup(name: &str) -> Self {
        let admin = connect().await;
        admin
            .batch_execute("SELECT pg_advisory_lock(424242)")
            .await
            .unwrap();
        admin.batch_execute(SHARED_SETUP).await.unwrap();
        admin
            .batch_execute("SELECT pg_advisory_unlock(424242)")
            .await
            .unwrap();
        admin
            .batch_execute(&format!(
                "DROP SCHEMA IF EXISTS {name} CASCADE; CREATE SCHEMA {name}; \
                 GRANT USAGE ON SCHEMA {name} TO {RUNTIME_ROLE}; SET search_path = {name};"
            ))
            .await
            .unwrap();
        admin.batch_execute(SCHEMA_SQL).await.unwrap();
        Self {
            schema: name.to_owned(),
            admin,
        }
    }

    /// Empties every table (between proptest cases).
    pub async fn truncate(&self) {
        self.admin
            .batch_execute(&format!(
                "TRUNCATE {s}.events, {s}.entity_channel, {s}.entity_kind_last, {s}.user_tombstone, \
                 {s}.user_restore, {s}.property_register, {s}.relation_add, {s}.relation_removed, \
                 {s}.merge_edge, {s}.merge_reverted, {s}.merge_rejected, {s}.suppression, \
                 {s}.suppression_lifted, {s}.entity_canonical, {s}.canonical_state, {s}.outbox",
                s = self.schema
            ))
            .await
            .unwrap();
    }

    /// A session as the runtime role (not the table owner, no BYPASSRLS) on this schema.
    pub async fn runtime(&self) -> Client {
        let c = connect().await;
        c.batch_execute(&format!(
            "SET ROLE {RUNTIME_ROLE}; SET search_path = {}",
            self.schema
        ))
        .await
        .unwrap();
        assert_runtime_role(&c).await;
        c
    }
}

/// Guard for the RLS tests (REVIEW-HP-033-PGDIFF m1): the session must be running as
/// [`RUNTIME_ROLE`], which is neither superuser nor `BYPASSRLS`. A stray `RESET ROLE` (or a
/// role created with the wrong attributes) would otherwise let every RLS assertion pass
/// vacuously on the owner/superuser connection.
pub async fn assert_runtime_role(c: &Client) {
    let row = c
        .query_one(
            "SELECT current_user::text, r.rolbypassrls, r.rolsuper \
             FROM pg_roles r WHERE r.rolname = current_user",
            &[],
        )
        .await
        .unwrap();
    let (user, bypass, superuser): (String, bool, bool) = (row.get(0), row.get(1), row.get(2));
    assert_eq!(user, RUNTIME_ROLE, "session must run as {RUNTIME_ROLE}");
    assert!(!bypass, "{RUNTIME_ROLE} must not have BYPASSRLS");
    assert!(!superuser, "{RUNTIME_ROLE} must not be superuser");
}

// ---------------------------------------------------------------------------------------------
// Encoding helpers (all parameters are text / bigint / smallint with explicit casts)
// ---------------------------------------------------------------------------------------------

pub fn hlc_i64(h: Hlc) -> i64 {
    i64::try_from(h.raw()).expect("HLC must be < 2^63 to fit bigint (appendix A §1)")
}

fn json<T: serde::Serialize>(v: &T) -> String {
    serde_json::to_string(v).unwrap()
}

/// Wire name of a unit enum via its serde representation (`"person"` → `person`).
fn name<T: serde::Serialize>(v: &T) -> String {
    json(v).trim_matches('"').to_owned()
}

fn from_name<T: DeserializeOwned>(s: &str) -> T {
    serde_json::from_str(&format!("\"{s}\"")).unwrap()
}

fn parse_channel(s: &str) -> SourceKind {
    match s {
        "user" => SourceKind::UserInput,
        "derived" => SourceKind::Derived,
        p => SourceKind::Provider(ProviderId::new(p.strip_prefix("p:").unwrap()).unwrap()),
    }
}

fn ok_params(ok: &OrderKey) -> (i64, String, String) {
    (hlc_i64(ok.hlc), ok.replica.to_string(), ok.id.to_string())
}

fn read_ok(row: &Row, base: usize) -> OrderKey {
    let hlc: i64 = row.get(base);
    let replica: String = row.get(base + 1);
    let id: String = row.get(base + 2);
    OrderKey {
        hlc: Hlc::from_raw(u64::try_from(hlc).unwrap()),
        replica: ReplicaId::from_str(&replica).unwrap(),
        id: EventId::from_str(&id).unwrap(),
    }
}

fn id<T: FromStr>(row: &Row, i: usize) -> T
where
    T::Err: std::fmt::Debug,
{
    let s: String = row.get(i);
    T::from_str(&s).unwrap()
}

// ---------------------------------------------------------------------------------------------
// Write path (appendix A §4)
// ---------------------------------------------------------------------------------------------

/// Is the error a transient conflict between concurrent transactions (retry the event)?
fn transient(e: &tokio_postgres::Error) -> bool {
    e.code()
        .is_some_and(|c| c.code() == "40P01" || c.code() == "40001")
}

/// Applies one event in its own transaction; retries deadlock/serialization failures.
pub async fn apply(client: &mut Client, owner: OwnerId, event: &Event) -> Applied {
    let Ok(p) = plan(owner, event) else {
        return Applied::Rejected;
    };
    loop {
        match apply_once(client, owner, event, &p.ops).await {
            Ok(a) => return a,
            Err(e) if transient(&e) => continue,
            Err(e) => panic!("apply failed: {e:?}"),
        }
    }
}

async fn apply_once(
    client: &mut Client,
    owner: OwnerId,
    event: &Event,
    ops: &[RegisterOp],
) -> Result<Applied, tokio_postgres::Error> {
    let tx = client.transaction().await?;
    let u = owner.to_string();
    tx.execute("SELECT set_config('app.user_id', $1::text, true)", &[&u])
        .await?;
    // Canonical bytes: Rust serde_json, compact, declaration order (appendix A §2 rule).
    let payload = json(&event.payload);
    let inserted = tx
        .query(
            "INSERT INTO events (user_id, event_id, replica_id, hlc, schema_version, type, payload, content_hash)
             VALUES ($1::text::uuid, $2::text::uuid, $3::text::uuid, $4::bigint, $5::smallint, $6::text,
                     $7::text::jsonb, sha256(convert_to($7::text, 'UTF8')))
             ON CONFLICT (user_id, event_id) DO NOTHING RETURNING 1",
            &[
                &u,
                &event.id.to_string(),
                &event.replica.to_string(),
                &hlc_i64(event.hlc),
                &i16::try_from(event.schema_version).unwrap(),
                &type_tag(&event.payload),
                &payload,
            ],
        )
        .await?;
    if inserted.is_empty() {
        let same: bool = tx
            .query_one(
                "SELECT content_hash = sha256(convert_to($2::text, 'UTF8')) FROM events
                 WHERE user_id = $1::text::uuid AND event_id = $3::text::uuid",
                &[&u, &payload, &event.id.to_string()],
            )
            .await?
            .get(0);
        if same {
            tx.commit().await?;
            return Ok(Applied::Duplicate);
        }
        tx.rollback().await?;
        return Ok(Applied::ConflictingDuplicate);
    }
    for op in ops {
        apply_op(&tx, &u, op, event).await?;
    }
    tx.commit().await?;
    Ok(Applied::New)
}

const LWW_WHERE: &str = "WHERE (excluded.ok_hlc, excluded.ok_replica, excluded.ok_event) > (r.ok_hlc, r.ok_replica, r.ok_event)";

async fn apply_op(
    tx: &Transaction<'_>,
    u: &String,
    op: &RegisterOp,
    event: &Event,
) -> Result<(), tokio_postgres::Error> {
    match op {
        RegisterOp::EntityChannel {
            entity,
            channel,
            ok,
            state,
            provenance,
        } => {
            let (h, r, e) = ok_params(ok);
            let (st, kind) = match state {
                ChannelState::Asserted { kind } => ("asserted", Some(name(kind))),
                ChannelState::Tombstoned => ("tombstoned", None),
            };
            tx.execute(
                &format!(
                    "INSERT INTO entity_channel AS r (user_id, entity_id, channel, ok_hlc, ok_replica, ok_event, state, kind, provenance)
                     VALUES ($1::text::uuid, $2::text::uuid, $3::text, $4::bigint, $5::text::uuid, $6::text::uuid, $7::text, $8::text, $9::text::jsonb)
                     ON CONFLICT (user_id, entity_id, channel) DO UPDATE SET ok_hlc = excluded.ok_hlc, ok_replica = excluded.ok_replica,
                       ok_event = excluded.ok_event, state = excluded.state, kind = excluded.kind, provenance = excluded.provenance {LWW_WHERE}"
                ),
                &[u, &entity.to_string(), &channel_text(channel), &h, &r, &e, &st, &kind, &json(provenance)],
            )
            .await?;
            if let Some(kind) = kind {
                tx.execute(
                    &format!(
                        "INSERT INTO entity_kind_last AS r (user_id, entity_id, ok_hlc, ok_replica, ok_event, kind)
                         VALUES ($1::text::uuid, $2::text::uuid, $3::bigint, $4::text::uuid, $5::text::uuid, $6::text)
                         ON CONFLICT (user_id, entity_id) DO UPDATE SET ok_hlc = excluded.ok_hlc, ok_replica = excluded.ok_replica,
                           ok_event = excluded.ok_event, kind = excluded.kind {LWW_WHERE}"
                    ),
                    &[u, &entity.to_string(), &h, &r, &e, &kind],
                )
                .await?;
            }
        }
        RegisterOp::UserTombstone { entity, ok } => {
            let (h, r, e) = ok_params(ok);
            tx.execute(
                "INSERT INTO user_tombstone (user_id, entity_id, ok_hlc, ok_replica, ok_event)
                 VALUES ($1::text::uuid, $2::text::uuid, $3::bigint, $4::text::uuid, $5::text::uuid) ON CONFLICT DO NOTHING",
                &[u, &entity.to_string(), &h, &r, &e],
            )
            .await?;
        }
        RegisterOp::UserRestore { entity, ok } => {
            let (h, r, e) = ok_params(ok);
            tx.execute(
                &format!(
                    "INSERT INTO user_restore AS r (user_id, entity_id, ok_hlc, ok_replica, ok_event)
                     VALUES ($1::text::uuid, $2::text::uuid, $3::bigint, $4::text::uuid, $5::text::uuid)
                     ON CONFLICT (user_id, entity_id) DO UPDATE SET ok_hlc = excluded.ok_hlc, ok_replica = excluded.ok_replica,
                       ok_event = excluded.ok_event {LWW_WHERE}"
                ),
                &[u, &entity.to_string(), &h, &r, &e],
            )
            .await?;
        }
        RegisterOp::Property {
            entity,
            key,
            channel,
            ok,
            value,
            provenance,
        } => {
            let (h, r, e) = ok_params(ok);
            let value: Option<String> = value.as_ref().map(json);
            tx.execute(
                &format!(
                    "INSERT INTO property_register AS r (user_id, entity_id, key, channel, ok_hlc, ok_replica, ok_event, value, provenance)
                     VALUES ($1::text::uuid, $2::text::uuid, $3::text, $4::text, $5::bigint, $6::text::uuid, $7::text::uuid, $8::text::jsonb, $9::text::jsonb)
                     ON CONFLICT (user_id, entity_id, key, channel) DO UPDATE SET ok_hlc = excluded.ok_hlc, ok_replica = excluded.ok_replica,
                       ok_event = excluded.ok_event, value = excluded.value, provenance = excluded.provenance {LWW_WHERE}"
                ),
                &[u, &entity.to_string(), &key.as_str(), &channel_text(channel), &h, &r, &e, &value, &json(provenance)],
            )
            .await?;
        }
        RegisterOp::RelationAdd {
            relation,
            src,
            dst,
            kind,
            ok,
            provenance,
        } => {
            let (h, r, e) = ok_params(ok);
            tx.execute(
                &format!(
                    "INSERT INTO relation_add AS r (user_id, relation_id, src_id, dst_id, kind, ok_hlc, ok_replica, ok_event, provenance)
                     VALUES ($1::text::uuid, $2::text::uuid, $3::text::uuid, $4::text::uuid, $5::text, $6::bigint, $7::text::uuid, $8::text::uuid, $9::text::jsonb)
                     ON CONFLICT (user_id, relation_id) DO UPDATE SET src_id = excluded.src_id, dst_id = excluded.dst_id, kind = excluded.kind,
                       ok_hlc = excluded.ok_hlc, ok_replica = excluded.ok_replica, ok_event = excluded.ok_event, provenance = excluded.provenance {LWW_WHERE}"
                ),
                &[u, &relation.to_string(), &src.to_string(), &dst.to_string(), &kind.as_str(), &h, &r, &e, &json(provenance)],
            )
            .await?;
        }
        RegisterOp::RelationRemove { relation } => {
            tx.execute(
                "INSERT INTO relation_removed (user_id, relation_id) VALUES ($1::text::uuid, $2::text::uuid) ON CONFLICT DO NOTHING",
                &[u, &relation.to_string()],
            )
            .await?;
        }
        RegisterOp::MergeAdd {
            merge,
            a,
            b,
            actor,
            evidence,
            ok,
        } => {
            let (h, r, e) = ok_params(ok);
            let (actor_text, version): (&str, Option<i16>) = match actor {
                MergeActor::Auto { policy_version } => {
                    ("auto", Some(i16::try_from(*policy_version).unwrap()))
                }
                MergeActor::User => ("user", None),
            };
            tx.execute(
                &format!(
                    "INSERT INTO merge_edge AS r (user_id, merge_id, a, b, actor, actor_policy_version, evidence, ok_hlc, ok_replica, ok_event)
                     VALUES ($1::text::uuid, $2::text::uuid, $3::text::uuid, $4::text::uuid, $5::text, $6::smallint, $7::text::jsonb, $8::bigint, $9::text::uuid, $10::text::uuid)
                     ON CONFLICT (user_id, merge_id) DO UPDATE SET a = excluded.a, b = excluded.b, actor = excluded.actor,
                       actor_policy_version = excluded.actor_policy_version, evidence = excluded.evidence,
                       ok_hlc = excluded.ok_hlc, ok_replica = excluded.ok_replica, ok_event = excluded.ok_event {LWW_WHERE}"
                ),
                &[u, &merge.to_string(), &a.to_string(), &b.to_string(), &actor_text, &version, &json(evidence), &h, &r, &e],
            )
            .await?;
        }
        RegisterOp::MergeRevert { merge } => {
            tx.execute(
                "INSERT INTO merge_reverted (user_id, merge_id) VALUES ($1::text::uuid, $2::text::uuid) ON CONFLICT DO NOTHING",
                &[u, &merge.to_string()],
            )
            .await?;
        }
        RegisterOp::MergeReject { a, b } => {
            tx.execute(
                "INSERT INTO merge_rejected (user_id, a, b) VALUES ($1::text::uuid, $2::text::uuid, $3::text::uuid) ON CONFLICT DO NOTHING",
                &[u, &a.to_string(), &b.to_string()],
            )
            .await?;
        }
        RegisterOp::SuppressionAdd {
            suppression,
            target,
            target_key,
            ok,
        } => {
            let (h, r, e) = ok_params(ok);
            tx.execute(
                &format!(
                    "INSERT INTO suppression AS r (user_id, suppression_id, target, target_key, ok_hlc, ok_replica, ok_event)
                     VALUES ($1::text::uuid, $2::text::uuid, $3::text::jsonb, $4::text, $5::bigint, $6::text::uuid, $7::text::uuid)
                     ON CONFLICT (user_id, suppression_id) DO UPDATE SET target = excluded.target, target_key = excluded.target_key,
                       ok_hlc = excluded.ok_hlc, ok_replica = excluded.ok_replica, ok_event = excluded.ok_event {LWW_WHERE}"
                ),
                &[u, &suppression.to_string(), &json(target), target_key, &h, &r, &e],
            )
            .await?;
        }
        RegisterOp::SuppressionLift { suppression } => {
            tx.execute(
                "INSERT INTO suppression_lifted (user_id, suppression_id) VALUES ($1::text::uuid, $2::text::uuid) ON CONFLICT DO NOTHING",
                &[u, &suppression.to_string()],
            )
            .await?;
        }
        RegisterOp::RefreshCanonical => refresh_canonical(tx, u, event.id).await?,
    }
    Ok(())
}

/// Appendix A §4 (4): under the user's advisory lock, recompute components from the committed
/// merge tables with the core's `resolve_canonical` and replace `entity_canonical`.
async fn refresh_canonical(
    tx: &Transaction<'_>,
    u: &String,
    event: EventId,
) -> Result<(), tokio_postgres::Error> {
    tx.execute(
        "SELECT pg_advisory_xact_lock(hashtextextended($1::text, 0))",
        &[u],
    )
    .await?;
    let merges = read_merges(tx).await?;
    let reverted = read_set::<MergeId>(tx, "SELECT merge_id::text FROM merge_reverted").await?;
    let rejected = read_pairs(tx).await?;
    let canonical = resolve_canonical(&merges, &reverted, &rejected);
    tx.execute(
        "DELETE FROM entity_canonical WHERE user_id = $1::text::uuid",
        &[u],
    )
    .await?;
    for (member, rep) in &canonical.rep {
        tx.execute(
            "INSERT INTO entity_canonical (user_id, entity_id, canonical_id) VALUES ($1::text::uuid, $2::text::uuid, $3::text::uuid)",
            &[u, &member.to_string(), &rep.to_string()],
        )
        .await?;
    }
    tx.execute(
        "INSERT INTO canonical_state (user_id, refreshed_at_event, refreshed_at) VALUES ($1::text::uuid, $2::text::uuid, now())
         ON CONFLICT (user_id) DO UPDATE SET refreshed_at_event = excluded.refreshed_at_event, refreshed_at = excluded.refreshed_at",
        &[u, &event.to_string()],
    )
    .await?;
    Ok(())
}

// ---------------------------------------------------------------------------------------------
// Read path: tables → RegisterState
// ---------------------------------------------------------------------------------------------

async fn read_set<T: FromStr + Ord>(
    c: &impl tokio_postgres::GenericClient,
    sql: &str,
) -> Result<BTreeSet<T>, tokio_postgres::Error>
where
    T::Err: std::fmt::Debug,
{
    Ok(c.query(sql, &[])
        .await?
        .iter()
        .map(|r| id::<T>(r, 0))
        .collect())
}

async fn read_pairs(
    c: &impl tokio_postgres::GenericClient,
) -> Result<BTreeSet<(EntityId, EntityId)>, tokio_postgres::Error> {
    Ok(c.query("SELECT a::text, b::text FROM merge_rejected", &[])
        .await?
        .iter()
        .map(|r| (id(r, 0), id(r, 1)))
        .collect())
}

async fn read_merges(
    c: &impl tokio_postgres::GenericClient,
) -> Result<BTreeMap<MergeId, MergeRow>, tokio_postgres::Error> {
    let rows = c
        .query(
            "SELECT merge_id::text, a::text, b::text, actor, actor_policy_version, evidence::text, ok_hlc, ok_replica::text, ok_event::text FROM merge_edge",
            &[],
        )
        .await?;
    Ok(rows
        .iter()
        .map(|r| {
            let actor: String = r.get(3);
            let version: Option<i16> = r.get(4);
            let evidence: String = r.get(5);
            let actor = match actor.as_str() {
                "auto" => MergeActor::Auto {
                    policy_version: u16::try_from(version.unwrap()).unwrap(),
                },
                _ => MergeActor::User,
            };
            (
                id::<MergeId>(r, 0),
                MergeRow {
                    ok: read_ok(r, 6),
                    a: id(r, 1),
                    b: id(r, 2),
                    actor,
                    evidence: serde_json::from_str::<MatchEvidence>(&evidence).unwrap(),
                },
            )
        })
        .collect())
}

/// Reads every register table visible in the current scope.
pub async fn read_registers(c: &impl tokio_postgres::GenericClient) -> RegisterState {
    let mut s = RegisterState::default();
    for r in c
        .query("SELECT entity_id::text, channel, ok_hlc, ok_replica::text, ok_event::text, state, kind, provenance::text FROM entity_channel", &[])
        .await
        .unwrap()
    {
        let state: String = r.get(5);
        let kind: Option<String> = r.get(6);
        let prov: String = r.get(7);
        let state = if state == "asserted" {
            ChannelState::Asserted { kind: from_name::<EntityKind>(&kind.unwrap()) }
        } else {
            ChannelState::Tombstoned
        };
        let channel: String = r.get(1);
        s.entity_channel.insert(
            (id(&r, 0), parse_channel(&channel)),
            ChannelRow { ok: read_ok(&r, 2), state, provenance: serde_json::from_str::<Provenance>(&prov).unwrap() },
        );
    }
    for r in c
        .query("SELECT entity_id::text, ok_hlc, ok_replica::text, ok_event::text, kind FROM entity_kind_last", &[])
        .await
        .unwrap()
    {
        let kind: String = r.get(4);
        s.entity_kind_last.insert(id(&r, 0), (read_ok(&r, 1), from_name(&kind)));
    }
    for r in c
        .query(
            "SELECT entity_id::text, ok_hlc, ok_replica::text, ok_event::text FROM user_tombstone",
            &[],
        )
        .await
        .unwrap()
    {
        s.user_tombstone.insert((id(&r, 0), read_ok(&r, 1)));
    }
    for r in c
        .query(
            "SELECT entity_id::text, ok_hlc, ok_replica::text, ok_event::text FROM user_restore",
            &[],
        )
        .await
        .unwrap()
    {
        s.user_restore.insert(id(&r, 0), read_ok(&r, 1));
    }
    for r in c
        .query("SELECT entity_id::text, key, channel, ok_hlc, ok_replica::text, ok_event::text, value::text, provenance::text FROM property_register", &[])
        .await
        .unwrap()
    {
        let key: String = r.get(1);
        let channel: String = r.get(2);
        let value: Option<String> = r.get(6);
        let prov: String = r.get(7);
        s.property.insert(
            (id(&r, 0), from_name::<PropertyKey>(&key), parse_channel(&channel)),
            PropertyRow {
                ok: read_ok(&r, 3),
                value: value.map(|v| serde_json::from_str::<PropertyValue>(&v).unwrap()),
                provenance: serde_json::from_str(&prov).unwrap(),
            },
        );
    }
    for r in c
        .query("SELECT relation_id::text, src_id::text, dst_id::text, kind, ok_hlc, ok_replica::text, ok_event::text, provenance::text FROM relation_add", &[])
        .await
        .unwrap()
    {
        let kind: String = r.get(3);
        let prov: String = r.get(7);
        s.relation_add.insert(
            id::<RelationId>(&r, 0),
            RelationRow {
                ok: read_ok(&r, 4),
                src: id(&r, 1),
                dst: id(&r, 2),
                kind: from_name::<RelationKind>(&kind),
                provenance: serde_json::from_str(&prov).unwrap(),
            },
        );
    }
    s.relation_removed = read_set(c, "SELECT relation_id::text FROM relation_removed")
        .await
        .unwrap();
    s.merge_edge = read_merges(c).await.unwrap();
    s.merge_reverted = read_set(c, "SELECT merge_id::text FROM merge_reverted")
        .await
        .unwrap();
    s.merge_rejected = read_pairs(c).await.unwrap();
    for r in c
        .query("SELECT suppression_id::text, target::text, ok_hlc, ok_replica::text, ok_event::text FROM suppression", &[])
        .await
        .unwrap()
    {
        let target: String = r.get(1);
        s.suppression.insert(
            id::<SuppressionId>(&r, 0),
            SuppressionRow { ok: read_ok(&r, 2), target: serde_json::from_str::<FactRef>(&target).unwrap() },
        );
    }
    s.suppression_lifted = read_set(c, "SELECT suppression_id::text FROM suppression_lifted")
        .await
        .unwrap();
    s
}

/// `entity_canonical` rows visible in the current scope.
pub async fn read_canonical(
    c: &impl tokio_postgres::GenericClient,
) -> BTreeMap<EntityId, EntityId> {
    c.query(
        "SELECT entity_id::text, canonical_id::text FROM entity_canonical",
        &[],
    )
    .await
    .unwrap()
    .iter()
    .map(|r| (id(r, 0), id(r, 1)))
    .collect()
}

/// Opens a scoped read transaction for `owner` and reads registers + canonical rows.
pub async fn snapshot(
    client: &mut Client,
    owner: OwnerId,
) -> (RegisterState, BTreeMap<EntityId, EntityId>) {
    let tx = client.transaction().await.unwrap();
    tx.execute(
        "SELECT set_config('app.user_id', $1::text, true)",
        &[&owner.to_string()],
    )
    .await
    .unwrap();
    let reg = read_registers(&tx).await;
    let canonical = read_canonical(&tx).await;
    tx.commit().await.unwrap();
    (reg, canonical)
}

/// The `events` rows of `owner`: (event id, type, payload hash matches the canonical bytes).
pub async fn events_check(client: &mut Client, owner: OwnerId, events: &[Event]) -> Vec<String> {
    let tx = client.transaction().await.unwrap();
    tx.execute(
        "SELECT set_config('app.user_id', $1::text, true)",
        &[&owner.to_string()],
    )
    .await
    .unwrap();
    let mut problems = Vec::new();
    let mut ids = BTreeSet::new();
    for e in events {
        if !ids.insert(e.id) {
            continue;
        }
        let row = tx
            .query_opt(
                "SELECT type, content_hash = sha256(convert_to($2::text, 'UTF8')), payload = $2::text::jsonb FROM events WHERE event_id = $1::text::uuid",
                &[&e.id.to_string(), &json(&e.payload)],
            )
            .await
            .unwrap();
        match row {
            None => problems.push(format!("missing event {}", e.id)),
            Some(r) => {
                let t: String = r.get(0);
                let (hash_ok, payload_ok): (bool, bool) = (r.get(1), r.get(2));
                if t != type_tag(&e.payload) || !hash_ok || !payload_ok {
                    problems.push(format!(
                        "event {} type {t} hash {hash_ok} payload {payload_ok}",
                        e.id
                    ));
                }
            }
        }
    }
    let count: i64 = tx
        .query_one("SELECT count(*) FROM events", &[])
        .await
        .unwrap()
        .get(0);
    if usize::try_from(count).unwrap() != ids.len() {
        problems.push(format!(
            "events table has {count} rows, expected {}",
            ids.len()
        ));
    }
    tx.commit().await.unwrap();
    problems
}
