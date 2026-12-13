//! U4 / AC-O-09: stable JSON golden files, one per event variant (AP-003 §7).
//! A serialization change fails this test: bump `schema_version`, regenerate with
//! `UPDATE_GOLDEN=1 cargo test -p ontology-core --test golden`, and revise AP-003.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use std::path::PathBuf;

use common::*;
use ontology_core::{
    BoundedText, Confidence, EntityKind, Event, EventPayload, FactRef, Hlc, MergeActor,
    PropertyKey, Provenance, RelationKind, SourceKind,
};

fn full_provenance() -> Provenance {
    github("issue/42")
        .with_scope(BoundedText::new("repo:read").unwrap())
        .with_confidence(Confidence::new(9_000).unwrap())
        .with_transform_version(2)
}

fn cases() -> Vec<(&'static str, EventPayload)> {
    vec![
        (
            "entity_asserted",
            assert_entity(0, EntityKind::Person, full_provenance()),
        ),
        (
            "property_set",
            set_prop(
                0,
                PropertyKey::Email,
                Some(email("ada@example.com")),
                user(),
            ),
        ),
        (
            "relation_added",
            EventPayload::RelationAdded {
                relation: relation(1),
                src: entity(0),
                dst: entity(1),
                kind: RelationKind::Attends,
                provenance: prov(SourceKind::Derived),
            },
        ),
        (
            "relation_removed",
            EventPayload::RelationRemoved {
                relations: vec![relation(1), relation(2)],
            },
        ),
        (
            "entities_merged",
            EventPayload::EntitiesMerged {
                merge: merge(1),
                a: entity(0),
                b: entity(2),
                evidence: evidence(),
                actor: MergeActor::Auto { policy_version: 1 },
            },
        ),
        (
            "merge_reverted",
            EventPayload::MergeReverted {
                merges: vec![merge(1)],
            },
        ),
        (
            "merge_rejected",
            EventPayload::MergeRejected {
                a: entity(0),
                b: entity(3),
            },
        ),
        (
            "entity_tombstoned",
            EventPayload::EntityTombstoned {
                entity: entity(0),
                provenance: user(),
            },
        ),
        (
            "entity_restored",
            EventPayload::EntityRestored { entity: entity(0) },
        ),
        (
            "fact_suppressed",
            EventPayload::FactSuppressed {
                target: FactRef::Property {
                    entity: entity(0),
                    key: PropertyKey::StartDate,
                    source: SourceKind::Provider(ontology_core::ProviderId::new("github").unwrap()),
                },
                suppression: suppression(1),
            },
        ),
        (
            "suppression_lifted",
            EventPayload::SuppressionLifted {
                suppressions: vec![suppression(1)],
            },
        ),
        (
            "opaque",
            EventPayload::Opaque {
                type_tag: BoundedText::new("entity_renamed").unwrap(),
                schema_version: 2,
                bytes: vec![0, 255, 7],
            },
        ),
    ]
}

fn event(n: u32, payload: EventPayload) -> Event {
    // HLC above 2^53 to pin the decimal-string encoding.
    Event::new(
        event_id(n),
        owner(),
        replica(1),
        Hlc::new(1_765_584_000_000, 3).unwrap(),
        payload,
    )
}

#[test]
fn golden_json_round_trip_per_event_variant() {
    let dir = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("tests/golden");
    let update = std::env::var_os("UPDATE_GOLDEN").is_some();
    let cases = cases();
    for (i, (name, payload)) in cases.iter().enumerate() {
        let ev = event(u32::try_from(i).unwrap() + 1, payload.clone());
        let json = serde_json::to_string_pretty(&ev).unwrap() + "\n";
        let path = dir.join(format!("{name}.json"));
        if update {
            std::fs::write(&path, &json).unwrap();
        }
        let golden = std::fs::read_to_string(&path)
            .unwrap_or_else(|e| panic!("{}: {e} (run with UPDATE_GOLDEN=1)", path.display()));
        assert_eq!(json, golden, "{name}: serialization changed");
        let back: Event = serde_json::from_str(&golden).unwrap();
        assert_eq!(back, ev, "{name}: round trip");
        // The type tag in the file is the variant name.
        assert!(golden.contains(&format!("\"type\": \"{name}\"")), "{name}");
    }
    // Exactly one file per variant, no strays.
    let mut files: Vec<String> = std::fs::read_dir(&dir)
        .unwrap()
        .map(|e| e.unwrap().file_name().into_string().unwrap())
        .collect();
    files.sort();
    let mut want: Vec<String> = cases.iter().map(|(n, _)| format!("{n}.json")).collect();
    want.sort();
    assert_eq!(files, want);
}

#[test]
fn deserialization_rejects_malformed_events() {
    let good =
        serde_json::to_value(event(1, EventPayload::EntityRestored { entity: entity(0) })).unwrap();
    let mutate = |f: &dyn Fn(&mut serde_json::Value)| {
        let mut v = good.clone();
        f(&mut v);
        serde_json::from_value::<Event>(v)
    };
    assert!(mutate(&|_| {}).is_ok());
    // T1: owner is mandatory.
    assert!(
        mutate(&|v| {
            v.as_object_mut().unwrap().remove("owner");
        })
        .is_err()
    );
    // HLC must be a decimal string, ids canonical, no unknown fields.
    assert!(mutate(&|v| v["hlc"] = serde_json::json!(5)).is_err());
    assert!(mutate(&|v| v["id"] = serde_json::json!("not-a-uuid")).is_err());
    assert!(mutate(&|v| v["extra"] = serde_json::json!(1)).is_err());
    assert!(mutate(&|v| v["payload"]["type"] = serde_json::json!("entity_exploded")).is_err());
    // Values are validated on the way in (untrusted remote input).
    let bad_value = serde_json::json!({
        "type": "property_set",
        "entity": entity(0).to_string(),
        "key": "url",
        "value": {"type": "url", "value": "javascript:alert(1)"},
        "provenance": serde_json::to_value(user()).unwrap(),
    });
    assert!(mutate(&|v| v["payload"] = bad_value.clone()).is_err());
    let bad_confidence = {
        let mut p = serde_json::to_value(user()).unwrap();
        p["confidence"] = serde_json::json!(10_001);
        p
    };
    assert!(
        mutate(&|v| {
            v["payload"] = serde_json::json!({
                "type": "entity_tombstoned",
                "entity": entity(0).to_string(),
                "provenance": bad_confidence.clone(),
            });
        })
        .is_err()
    );
}
