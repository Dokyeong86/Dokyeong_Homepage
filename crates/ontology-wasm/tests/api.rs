//! Native tests of the wasm boundary (the wasm32 build exports the same functions).

#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::fs;
use std::path::Path;

use ontology_core::{Event, plan};
use ontology_wasm::{golden_check_value, plan_events_value, resolve_canonical_value};
use proptest::prelude::*;
use serde_json::{Value, json};

fn golden_events() -> Vec<Event> {
    let dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("../ontology-core/tests/golden");
    let mut files: Vec<_> = fs::read_dir(dir)
        .unwrap()
        .map(|e| e.unwrap().path())
        .collect();
    files.sort();
    files
        .iter()
        .filter(|p| p.extension().is_some_and(|e| e == "json"))
        .map(|p| serde_json::from_str(&fs::read_to_string(p).unwrap()).unwrap())
        .collect()
}

#[test]
fn golden_check_plans_the_builtin_event() {
    let v = golden_check_value();
    assert_eq!(v["ok"], json!(true), "{v}");
    assert_eq!(v["type"], json!("entities_merged"));
    // merge_add + refresh_canonical.
    assert_eq!(v["ops"], json!(2));
}

#[test]
fn plan_events_matches_the_core_plan_for_every_golden_event() {
    let events = golden_events();
    assert!(events.len() >= 12, "one golden file per payload type");
    for e in &events {
        let owner = e.owner.to_string();
        let out = plan_events_value(&owner, &serde_json::to_string(&vec![e]).unwrap());
        let p = &out["plans"][0];
        let core = plan(e.owner, e).unwrap();
        assert_eq!(p["ops"].as_array().unwrap().len(), core.ops.len(), "{p}");
        assert_eq!(p["row"]["event_id"], json!(e.id.to_string()));
        assert_eq!(
            p["row"]["hlc"],
            json!(e.hlc.raw().to_string()),
            "hlc as decimal text"
        );
        // Canonical bytes = the PG harness's `json(&event.payload)` (appendix A §2).
        assert_eq!(
            p["canonical"],
            json!(serde_json::to_string(&e.payload).unwrap())
        );
        for op in p["ops"].as_array().unwrap() {
            assert!(op["op"].is_string(), "{op}");
        }
    }
}

#[test]
fn op_fields_for_a_property_and_a_merge() {
    let events = golden_events();
    let prop = events
        .iter()
        .find(|e| matches!(e.payload, ontology_core::EventPayload::PropertySet { .. }))
        .unwrap();
    let out = plan_events_value(
        &prop.owner.to_string(),
        &serde_json::to_string(&vec![prop]).unwrap(),
    );
    let op = &out["plans"][0]["ops"][0];
    assert_eq!(op["op"], json!("property"));
    for k in ["entity", "key", "channel", "provenance"] {
        assert!(op[k].is_string(), "{k}: {op}");
    }
    // JSON columns travel as canonical text (inserted with ::jsonb).
    assert!(serde_json::from_str::<Value>(op["provenance"].as_str().unwrap()).is_ok());
    assert!(
        op["ok"]["hlc"].is_string()
            && op["ok"]["replica"].is_string()
            && op["ok"]["event"].is_string()
    );
}

#[test]
fn malformed_input_and_rejections_are_errors_not_panics() {
    assert_eq!(
        plan_events_value("not-a-uuid", "[]")["error"]["code"],
        json!("owner_id")
    );
    let owner = "a1a1a1a1-a1a1-a1a1-a1a1-a1a1a1a1a1a1";
    assert_eq!(
        plan_events_value(owner, "{")["error"]["code"],
        json!("events_json")
    );
    assert_eq!(plan_events_value(owner, "[]"), json!({ "plans": [] }));
    // Another owner's event: rejected per event, the rest of the batch still planned.
    let e = &golden_events()[0];
    let other = "b2b2b2b2-b2b2-b2b2-b2b2-b2b2b2b2b2b2";
    let out = plan_events_value(other, &serde_json::to_string(&vec![e]).unwrap());
    assert_eq!(out["plans"][0]["index"], json!(0));
    assert_eq!(out["plans"][0]["error"]["code"], json!("rejected"));
}

const E1: &str = "01000000-0000-0000-0000-000000000001";
const E2: &str = "01000000-0000-0000-0000-000000000002";
const E3: &str = "01000000-0000-0000-0000-000000000003";
const M1: &str = "03000000-0000-0000-0000-000000000001";
const M2: &str = "03000000-0000-0000-0000-000000000002";

#[test]
fn resolve_canonical_components_reverts_and_rejections() {
    let edges = json!([
        { "merge_id": M1, "a": E1, "b": E2, "actor": "user", "actor_policy_version": null },
        { "merge_id": M2, "a": E2, "b": E3, "actor": "auto", "actor_policy_version": 1 },
    ])
    .to_string();
    let out = resolve_canonical_value(&edges, "[]");
    assert_eq!(out["rep"].as_array().unwrap().len(), 3, "{out}");
    assert_eq!(out["inactive_auto"], json!([]));
    // Rejecting (E1, E3) disables the auto edge that would join them; the user edge stays.
    let out = resolve_canonical_value(&edges, &json!([[E3, E1]]).to_string());
    assert_eq!(out["inactive_auto"], json!([M2]), "{out}");
    assert_eq!(out["rep"].as_array().unwrap().len(), 2);
    // A reverted edge is ignored.
    let reverted = json!([{ "merge_id": M1, "a": E1, "b": E2, "actor": "user", "reverted": true }]);
    assert_eq!(
        resolve_canonical_value(&reverted.to_string(), "[]")["rep"],
        json!([])
    );
    // Errors.
    assert_eq!(
        resolve_canonical_value("{", "[]")["error"]["code"],
        json!("edges_json")
    );
    let bad_actor = json!([{ "merge_id": M1, "a": E1, "b": E2, "actor": "auto" }]);
    assert_eq!(
        resolve_canonical_value(&bad_actor.to_string(), "[]")["error"]["code"],
        json!("edges_json")
    );
    assert_eq!(
        resolve_canonical_value("[]", "[[1,2]]")["error"]["code"],
        json!("rejections_json")
    );
}

proptest! {
    /// L0-2: no panic path — arbitrary input always yields JSON with `plans` or `error`.
    #[test]
    fn any_input_returns_json(owner in ".{0,40}", events in ".{0,200}", edges in ".{0,200}") {
        let p = plan_events_value(&owner, &events);
        prop_assert!(p.get("plans").is_some() || p.get("error").is_some());
        let r = resolve_canonical_value(&edges, &events);
        prop_assert!(r.get("rep").is_some() || r.get("error").is_some());
    }
}
