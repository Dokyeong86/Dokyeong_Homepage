//! wasm-bindgen boundary of `ontology-core` for the TypeScript Worker shells (ADR-0011 §2.1 R3,
//! DEV-POC-LOCAL-02 L0). Three coarse calls, strings in and JSON strings out:
//!
//! - [`plan_events`]: events → per event the `events` row, the canonical payload bytes (appendix A
//!   §2: compact `serde_json`, declaration order) and the register operations of
//!   [`ontology_core::plan`]. The TS adapter turns each operation into its SQL statement.
//! - [`resolve_canonical`]: merge edges + rejected pairs → merge representatives (the
//!   `RefreshCanonical` step, run by the adapter under the user's advisory lock).
//! - [`golden_check`]: plans a built-in golden event (build/load smoke test).
//!
//! No panics on any input: every failure is returned as `{"error":{"code","message"}}` (a panic on
//! wasm32 aborts the instance). No I/O, clock or randomness — those stay in the TS shell.

use std::collections::{BTreeMap, BTreeSet};
use std::str::FromStr;

use ontology_core::identity::MatchEvidence;
use ontology_core::plan::{channel_text, type_tag};
use ontology_core::registers::MergeRow;
use ontology_core::{
    ChannelState, Confidence, EntityId, Event, MergeActor, MergeId, OrderKey, OwnerId, RegisterOp,
};
use serde_json::{Value, json};
use wasm_bindgen::prelude::wasm_bindgen;

/// Golden event used by [`golden_check`] (shared with `ontology-core`'s golden tests).
const GOLDEN_EVENT: &str = include_str!("../../ontology-core/tests/golden/entities_merged.json");

fn error(code: &str, message: impl std::fmt::Display) -> Value {
    json!({ "error": { "code": code, "message": message.to_string() } })
}

/// Serializes a value without a panic path (the fallback is itself valid JSON).
fn to_json_string(v: &Value) -> String {
    serde_json::to_string(v).unwrap_or_else(|_| {
        r#"{"error":{"code":"serialize","message":"result not serializable"}}"#.to_owned()
    })
}

/// Canonical serde JSON of a value (appendix A §2), or an error value. A macro rather than a
/// generic function: naming the `Serialize` bound would need a direct `serde` dependency, which
/// L0-1 does not allow (`ontology-core`, `wasm-bindgen`, `serde_json` only).
macro_rules! canonical {
    ($v:expr) => {
        serde_json::to_string($v).map_err(|e| error("serialize", e))
    };
}

/// Wire name of a unit enum through its serde representation (`"person"` → `person`).
macro_rules! wire_name {
    ($v:expr) => {
        match serde_json::to_value($v).map_err(|e| error("serialize", e))? {
            Value::String(s) => Ok::<String, Value>(s),
            other => Err(error(
                "serialize",
                format!("expected a string name, got {other}"),
            )),
        }
    };
}

/// Order key as JSON. `hlc` is a decimal string: it can exceed 2^53 (JS number precision).
fn order_key(ok: &OrderKey) -> Value {
    json!({ "hlc": ok.hlc.raw().to_string(), "replica": ok.replica.to_string(), "event": ok.id.to_string() })
}

/// One register operation as JSON for the TS adapter (same columns as the PG harness).
fn op_json(op: &RegisterOp) -> Result<Value, Value> {
    Ok(match op {
        RegisterOp::EntityChannel {
            entity,
            channel,
            ok,
            state,
            provenance,
        } => {
            let (state, kind) = match state {
                ChannelState::Asserted { kind } => ("asserted", Some(wire_name!(kind)?)),
                ChannelState::Tombstoned => ("tombstoned", None),
            };
            json!({
                "op": "entity_channel", "entity": entity.to_string(), "channel": channel_text(channel),
                "ok": order_key(ok), "state": state, "kind": kind, "provenance": canonical!(provenance)?,
            })
        }
        RegisterOp::UserTombstone { entity, ok } => {
            json!({ "op": "user_tombstone", "entity": entity.to_string(), "ok": order_key(ok) })
        }
        RegisterOp::UserRestore { entity, ok } => {
            json!({ "op": "user_restore", "entity": entity.to_string(), "ok": order_key(ok) })
        }
        RegisterOp::Property {
            entity,
            key,
            channel,
            ok,
            value,
            provenance,
        } => {
            let value = match value {
                Some(v) => Some(canonical!(v)?),
                None => None,
            };
            json!({
                "op": "property", "entity": entity.to_string(), "key": key.as_str(),
                "channel": channel_text(channel), "ok": order_key(ok), "value": value,
                "provenance": canonical!(provenance)?,
            })
        }
        RegisterOp::RelationAdd {
            relation,
            src,
            dst,
            kind,
            ok,
            provenance,
        } => json!({
            "op": "relation_add", "relation": relation.to_string(), "src": src.to_string(),
            "dst": dst.to_string(), "kind": kind.as_str(), "ok": order_key(ok),
            "provenance": canonical!(provenance)?,
        }),
        RegisterOp::RelationRemove { relation } => {
            json!({ "op": "relation_remove", "relation": relation.to_string() })
        }
        RegisterOp::MergeAdd {
            merge,
            a,
            b,
            actor,
            evidence,
            ok,
        } => {
            let (actor, version) = match actor {
                MergeActor::Auto { policy_version } => ("auto", Some(*policy_version)),
                MergeActor::User => ("user", None),
            };
            json!({
                "op": "merge_add", "merge": merge.to_string(), "a": a.to_string(), "b": b.to_string(),
                "actor": actor, "actor_policy_version": version, "evidence": canonical!(evidence)?,
                "ok": order_key(ok),
            })
        }
        RegisterOp::MergeRevert { merge } => {
            json!({ "op": "merge_revert", "merge": merge.to_string() })
        }
        RegisterOp::MergeReject { a, b } => {
            json!({ "op": "merge_reject", "a": a.to_string(), "b": b.to_string() })
        }
        RegisterOp::SuppressionAdd {
            suppression,
            target,
            target_key,
            ok,
        } => json!({
            "op": "suppression_add", "suppression": suppression.to_string(),
            "target": canonical!(target)?, "target_key": target_key, "ok": order_key(ok),
        }),
        RegisterOp::SuppressionLift { suppression } => {
            json!({ "op": "suppression_lift", "suppression": suppression.to_string() })
        }
        RegisterOp::RefreshCanonical => json!({ "op": "refresh_canonical" }),
    })
}

/// Plan of one event, or its rejection (the same rules as `Graph::apply`).
fn plan_one(owner: OwnerId, event: &Event) -> Result<Value, Value> {
    let p = ontology_core::plan(owner, event).map_err(|e| error("rejected", e))?;
    let ops = p.ops.iter().map(op_json).collect::<Result<Vec<_>, _>>()?;
    Ok(json!({
        "row": {
            "user_id": p.event.owner.to_string(),
            "event_id": p.event.id.to_string(),
            "replica_id": p.event.replica.to_string(),
            "hlc": p.event.hlc.raw().to_string(),
            "schema_version": p.event.schema_version,
            "type": type_tag(&event.payload),
        },
        "canonical": canonical!(&event.payload)?,
        "ops": ops,
    }))
}

/// [`plan_events`] without the wasm wrapper (native tests).
#[must_use]
pub fn plan_events_value(owner_id: &str, events_json: &str) -> Value {
    let Ok(owner) = OwnerId::from_str(owner_id) else {
        return error("owner_id", "owner_id is not a UUID");
    };
    let events: Vec<Event> = match serde_json::from_str(events_json) {
        Ok(v) => v,
        Err(e) => return error("events_json", e),
    };
    let plans: Vec<Value> = events
        .iter()
        .enumerate()
        .map(|(i, e)| match plan_one(owner, e) {
            Ok(v) => v,
            Err(err) => json!({ "index": i, "event_id": e.id.to_string(), "error": err["error"] }),
        })
        .collect();
    json!({ "plans": plans })
}

/// Events (JSON array of `ontology_core::Event`) → `{"plans":[{row, canonical, ops} | {index,
/// event_id, error}]}`, or `{"error":…}` for malformed input.
#[wasm_bindgen]
#[must_use]
pub fn plan_events(owner_id: &str, events_json: &str) -> String {
    to_json_string(&plan_events_value(owner_id, events_json))
}

/// One merge edge of [`resolve_canonical`] input (parsed from `serde_json::Value`: no derive,
/// see the note on `canonical!`).
struct EdgeIn {
    merge_id: String,
    a: String,
    b: String,
    actor: String,
    actor_policy_version: Option<u16>,
    reverted: bool,
}

fn edge_in(v: &Value) -> Result<EdgeIn, Value> {
    let text = |k: &str| {
        v.get(k)
            .and_then(Value::as_str)
            .map(str::to_owned)
            .ok_or_else(|| error("edges_json", format!("edge field {k} must be a string")))
    };
    let actor_policy_version = match v.get("actor_policy_version") {
        None | Some(Value::Null) => None,
        Some(n) => Some(
            n.as_u64()
                .and_then(|n| u16::try_from(n).ok())
                .ok_or_else(|| error("edges_json", "actor_policy_version must be a u16"))?,
        ),
    };
    Ok(EdgeIn {
        merge_id: text("merge_id")?,
        a: text("a")?,
        b: text("b")?,
        actor: text("actor")?,
        actor_policy_version,
        reverted: v.get("reverted").and_then(Value::as_bool).unwrap_or(false),
    })
}

fn parse<T: FromStr>(s: &str, what: &str) -> Result<T, Value> {
    T::from_str(s).map_err(|_| error("edges_json", format!("{what} is not a UUID: {s}")))
}

fn resolve(edges_json: &str, rejections_json: &str) -> Result<Value, Value> {
    let edges: Vec<Value> = serde_json::from_str(edges_json).map_err(|e| error("edges_json", e))?;
    let edges = edges.iter().map(edge_in).collect::<Result<Vec<_>, _>>()?;
    let pairs: Vec<(String, String)> =
        serde_json::from_str(rejections_json).map_err(|e| error("rejections_json", e))?;
    let mut merge_edge = BTreeMap::new();
    let mut reverted = BTreeSet::new();
    for e in &edges {
        let id: MergeId = parse(&e.merge_id, "merge_id")?;
        let actor = match (e.actor.as_str(), e.actor_policy_version) {
            ("auto", Some(policy_version)) => MergeActor::Auto { policy_version },
            ("user", None) => MergeActor::User,
            _ => return Err(error("edges_json", "actor must be auto+version or user")),
        };
        // `resolve_canonical` reads only a, b and actor; order key and evidence are not used.
        merge_edge.insert(
            id,
            MergeRow {
                ok: OrderKey::MIN,
                a: parse(&e.a, "a")?,
                b: parse(&e.b, "b")?,
                actor,
                evidence: MatchEvidence {
                    features: Vec::new(),
                    total: Confidence::ZERO,
                    policy_version: 0,
                },
            },
        );
        if e.reverted {
            reverted.insert(id);
        }
    }
    let mut rejected = BTreeSet::new();
    for (a, b) in &pairs {
        let (a, b): (EntityId, EntityId) = (parse(a, "a")?, parse(b, "b")?);
        rejected.insert(if a < b { (a, b) } else { (b, a) });
    }
    let c = ontology_core::resolve_canonical(&merge_edge, &reverted, &rejected);
    Ok(json!({
        "rep": c.rep.iter().map(|(m, r)| [m.to_string(), r.to_string()]).collect::<Vec<_>>(),
        "inactive_auto": c.inactive_auto.iter().map(ToString::to_string).collect::<Vec<_>>(),
    }))
}

/// [`resolve_canonical`] without the wasm wrapper (native tests).
#[must_use]
pub fn resolve_canonical_value(edges_json: &str, rejections_json: &str) -> Value {
    resolve(edges_json, rejections_json).unwrap_or_else(|e| e)
}

/// Merge edges `[{merge_id, a, b, actor: "auto"|"user", actor_policy_version, reverted}]` and
/// rejected pairs `[[a, b], …]` → `{"rep": [[member, representative], …], "inactive_auto": [...]}`.
#[wasm_bindgen]
#[must_use]
pub fn resolve_canonical(edges_json: &str, rejections_json: &str) -> String {
    to_json_string(&resolve_canonical_value(edges_json, rejections_json))
}

/// [`golden_check`] without the wasm wrapper (native tests).
#[must_use]
pub fn golden_check_value() -> Value {
    let event: Event = match serde_json::from_str(GOLDEN_EVENT) {
        Ok(e) => e,
        Err(e) => return error("golden", e),
    };
    let expected = match serde_json::from_str::<Value>(GOLDEN_EVENT) {
        Ok(v) => v.get("payload").cloned().unwrap_or(Value::Null),
        Err(e) => return error("golden", e),
    };
    match plan_one(event.owner, &event) {
        Ok(plan) => {
            // Canonical bytes round-trip: serde of the parsed payload = the golden payload.
            let canonical_ok = plan["canonical"]
                .as_str()
                .and_then(|s| serde_json::from_str::<Value>(s).ok())
                .is_some_and(|v| v == expected);
            json!({
                "ok": canonical_ok,
                "type": plan["row"]["type"],
                "ops": plan["ops"].as_array().map_or(0, Vec::len),
                "core_schema_version": ontology_core::CURRENT_SCHEMA_VERSION,
            })
        }
        Err(e) => e,
    }
}

/// Plans the built-in golden `entities_merged` event: `{"ok":true,"type":…,"ops":2,…}`.
#[wasm_bindgen]
#[must_use]
pub fn golden_check() -> String {
    to_json_string(&golden_check_value())
}
