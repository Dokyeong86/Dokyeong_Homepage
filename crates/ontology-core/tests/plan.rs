//! HP-033 ③ (AP-003 appendix A §2): `plan(event)` → register operations.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use std::collections::BTreeSet;

use common::*;
use ontology_core::plan::{channel_text, target_key, type_tag};
use ontology_core::{
    ApplyError, BoundedText, ChannelState, EntityKind, Event, EventPayload, FactRef, Graph, Hlc,
    MergeActor, PropertyKey, RegisterOp, RelationKind, SourceKind, plan,
};
use proptest::prelude::*;

fn ev(payload: EventPayload) -> Event {
    Event::new(
        event_id(1),
        owner(),
        replica(2),
        Hlc::new(42, 1).unwrap(),
        payload,
    )
}

fn ops(payload: EventPayload) -> Vec<RegisterOp> {
    plan(owner(), &ev(payload)).unwrap().ops
}

#[test]
fn event_row_carries_envelope_and_type_tag() {
    let e = ev(EventPayload::EntityRestored { entity: entity(0) });
    let p = plan(owner(), &e).unwrap();
    assert_eq!(
        (p.event.owner, p.event.id, p.event.replica, p.event.hlc),
        (e.owner, e.id, e.replica, e.hlc)
    );
    assert_eq!(
        (p.event.schema_version, p.event.type_tag),
        (1, "entity_restored")
    );
}

#[test]
fn mapping_table_of_appendix_a() {
    let ok = ev(EventPayload::EntityRestored { entity: entity(0) }).order_key();
    // EntityAsserted → EntityChannel(asserted)
    assert_eq!(
        ops(assert_entity(0, EntityKind::Person, github("p-1"))),
        vec![RegisterOp::EntityChannel {
            entity: entity(0),
            channel: channel(1),
            ok,
            state: ChannelState::Asserted {
                kind: EntityKind::Person
            },
            provenance: github("p-1"),
        }]
    );
    // EntityTombstoned: user → UserTombstone, provider → EntityChannel(tombstoned)
    assert_eq!(
        ops(EventPayload::EntityTombstoned {
            entity: entity(0),
            provenance: user()
        }),
        vec![RegisterOp::UserTombstone {
            entity: entity(0),
            ok
        }]
    );
    assert!(matches!(
        ops(EventPayload::EntityTombstoned {
            entity: entity(0),
            provenance: github("p-1")
        })[..],
        [RegisterOp::EntityChannel {
            state: ChannelState::Tombstoned,
            ..
        }]
    ));
    assert_eq!(
        ops(EventPayload::EntityRestored { entity: entity(0) }),
        vec![RegisterOp::UserRestore {
            entity: entity(0),
            ok
        }]
    );
    // PropertySet (including a channel clear)
    assert_eq!(
        ops(set_prop(0, PropertyKey::Name, None, user())),
        vec![RegisterOp::Property {
            entity: entity(0),
            key: PropertyKey::Name,
            channel: SourceKind::UserInput,
            ok,
            value: None,
            provenance: user(),
        }]
    );
    // Relations
    assert!(matches!(
        ops(EventPayload::RelationAdded {
            relation: relation(0),
            src: entity(0),
            dst: entity(1),
            kind: RelationKind::Attends,
            provenance: user(),
        })[..],
        [RegisterOp::RelationAdd { .. }]
    ));
    assert_eq!(
        ops(EventPayload::RelationRemoved {
            relations: vec![relation(0), relation(1)]
        }),
        vec![
            RegisterOp::RelationRemove {
                relation: relation(0)
            },
            RegisterOp::RelationRemove {
                relation: relation(1)
            },
        ]
    );
    // Merges end with RefreshCanonical; rejection is normalized a < b.
    let merged = ops(EventPayload::EntitiesMerged {
        merge: merge(0),
        a: entity(3),
        b: entity(1),
        evidence: evidence(),
        actor: MergeActor::User,
    });
    assert!(matches!(
        merged[..],
        [RegisterOp::MergeAdd { .. }, RegisterOp::RefreshCanonical]
    ));
    assert_eq!(
        ops(EventPayload::MergeReverted {
            merges: vec![merge(0), merge(1)]
        }),
        vec![
            RegisterOp::MergeRevert { merge: merge(0) },
            RegisterOp::MergeRevert { merge: merge(1) },
            RegisterOp::RefreshCanonical,
        ]
    );
    assert_eq!(
        ops(EventPayload::MergeRejected {
            a: entity(5),
            b: entity(2)
        }),
        vec![
            RegisterOp::MergeReject {
                a: entity(2),
                b: entity(5)
            },
            RegisterOp::RefreshCanonical,
        ]
    );
    // Suppressions
    let target = FactRef::Kind { entity: entity(0) };
    assert_eq!(
        ops(EventPayload::FactSuppressed {
            target: target.clone(),
            suppression: suppression(0)
        }),
        vec![RegisterOp::SuppressionAdd {
            suppression: suppression(0),
            target: target.clone(),
            target_key: target_key(&target),
            ok,
        }]
    );
    assert_eq!(
        ops(EventPayload::SuppressionLifted {
            suppressions: vec![suppression(0)]
        }),
        vec![RegisterOp::SuppressionLift {
            suppression: suppression(0)
        }]
    );
    // Opaque: events row only.
    let opaque = Event {
        schema_version: 2,
        ..ev(EventPayload::Opaque {
            type_tag: BoundedText::new("future_thing").unwrap(),
            schema_version: 2,
            bytes: vec![1],
        })
    };
    let p = plan(owner(), &opaque).unwrap();
    assert!(p.ops.is_empty());
    assert_eq!(p.event.type_tag, "opaque");
}

#[test]
fn channel_and_target_key_text() {
    assert_eq!(channel_text(&SourceKind::UserInput), "user");
    assert_eq!(channel_text(&channel(2)), "p:google-calendar");
    assert_eq!(channel_text(&SourceKind::Derived), "derived");
    let e = entity(0);
    assert_eq!(
        target_key(&FactRef::Property {
            entity: e,
            key: PropertyKey::StartDate,
            source: channel(1)
        }),
        format!("p|{e}|startDate|p:github")
    );
    assert_eq!(
        target_key(&FactRef::Relation {
            src: e,
            dst: entity(1),
            kind: RelationKind::BelongsTo
        }),
        format!("r|{e}|{}|belongs_to", entity(1))
    );
    assert_eq!(target_key(&FactRef::Kind { entity: e }), format!("k|{e}"));
}

proptest! {
    /// `plan` accepts and rejects exactly like `Graph::apply` (appendix A §2.1).
    #[test]
    fn rejection_rules_match_apply(
        payload in arb_payload(),
        foreign_owner in any::<bool>(),
        foreign_provenance in any::<bool>(),
        schema_version in 0u16..3,
        self_reference in any::<bool>(),
    ) {
        let mut payload = payload;
        if foreign_provenance {
            match &mut payload {
                EventPayload::EntityAsserted { provenance, .. }
                | EventPayload::PropertySet { provenance, .. }
                | EventPayload::RelationAdded { provenance, .. }
                | EventPayload::EntityTombstoned { provenance, .. } => {
                    *provenance = prov_for(other_owner(), provenance.source().clone(), None);
                }
                _ => {}
            }
        }
        if self_reference
            && let EventPayload::EntitiesMerged { a, b, .. } | EventPayload::MergeRejected { a, b } =
                &mut payload
        {
            *b = *a;
        }
        let mut e = Event::new(
            event_id(7),
            if foreign_owner { other_owner() } else { owner() },
            replica(0),
            Hlc::new(9, 0).unwrap(),
            payload,
        );
        e.schema_version = schema_version;
        let planned = plan(owner(), &e).err();
        let applied = Graph::new(owner()).apply(&e).err();
        prop_assert_eq!(planned, applied);
        if planned.is_none() {
            prop_assert!(!foreign_owner);
        }
        if foreign_owner {
            prop_assert_eq!(planned, Some(ApplyError::OwnerMismatch));
        }
    }

    /// `type_tag` is the serde `type` of the payload.
    #[test]
    fn type_tag_matches_serde(payload in arb_payload()) {
        let json = serde_json::to_value(&payload).unwrap();
        prop_assert_eq!(json["type"].as_str().unwrap(), type_tag(&payload));
    }

    /// Distinct facts never share a suppression index key.
    #[test]
    fn target_keys_are_injective(facts in prop::collection::vec(arb_fact(), 1..40)) {
        let distinct: BTreeSet<FactRef> = facts.iter().cloned().collect();
        let keys: BTreeSet<String> = distinct.iter().map(target_key).collect();
        prop_assert_eq!(keys.len(), distinct.len());
    }

    /// Every op carries the event's order key where the register needs one, and merge-related
    /// plans end with exactly one RefreshCanonical.
    #[test]
    fn order_keys_and_refresh(payload in arb_payload()) {
        let e = ev(payload);
        let p = plan(owner(), &e).unwrap();
        let ok = e.order_key();
        let refresh = p.ops.iter().filter(|o| matches!(o, RegisterOp::RefreshCanonical)).count();
        let merge_related = matches!(
            e.payload,
            EventPayload::EntitiesMerged { .. } | EventPayload::MergeReverted { .. } | EventPayload::MergeRejected { .. }
        );
        prop_assert_eq!(refresh, usize::from(merge_related));
        if merge_related {
            prop_assert!(matches!(p.ops.last(), Some(RegisterOp::RefreshCanonical)));
        }
        for op in &p.ops {
            match op {
                RegisterOp::EntityChannel { ok: k, .. }
                | RegisterOp::UserTombstone { ok: k, .. }
                | RegisterOp::UserRestore { ok: k, .. }
                | RegisterOp::Property { ok: k, .. }
                | RegisterOp::RelationAdd { ok: k, .. }
                | RegisterOp::MergeAdd { ok: k, .. }
                | RegisterOp::SuppressionAdd { ok: k, .. } => prop_assert_eq!(*k, ok),
                _ => {}
            }
        }
    }
}
