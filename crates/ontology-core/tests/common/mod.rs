//! Shared test helpers: fixed ids, event builders, a proptest event generator and an
//! observable-state dump built only from the public query API.
#![allow(dead_code, clippy::unwrap_used, clippy::expect_used)]

use std::fmt::Write as _;

use ontology_core::identity::{Feature, FeatureScore};
use ontology_core::{
    BoundedText, Confidence, Depth, EntityId, EntityKind, Event, EventId, EventPayload, FactRef,
    Graph, Hlc, MatchEvidence, MergeActor, MergeId, OwnerId, PropertyKey, PropertyValue,
    Provenance, ProviderId, RelationId, RelationKind, ReplicaId, SourceKind, SuppressionId,
    Timestamp,
};
use proptest::prelude::*;

pub const POOL: u8 = 8;

pub fn owner() -> OwnerId {
    OwnerId::from_bytes([0xA1; 16])
}
pub fn other_owner() -> OwnerId {
    OwnerId::from_bytes([0xB2; 16])
}

fn id_bytes(tag: u8, n: u32) -> [u8; 16] {
    let mut b = [0u8; 16];
    b[0] = tag;
    b[12..].copy_from_slice(&n.to_be_bytes());
    b
}

pub fn entity(n: u8) -> EntityId {
    EntityId::from_bytes(id_bytes(0x01, u32::from(n)))
}
pub fn relation(n: u8) -> RelationId {
    RelationId::from_bytes(id_bytes(0x02, u32::from(n)))
}
pub fn merge(n: u8) -> MergeId {
    MergeId::from_bytes(id_bytes(0x03, u32::from(n)))
}
pub fn suppression(n: u8) -> SuppressionId {
    SuppressionId::from_bytes(id_bytes(0x04, u32::from(n)))
}
pub fn replica(n: u8) -> ReplicaId {
    ReplicaId::from_bytes(id_bytes(0x05, u32::from(n)))
}
pub fn event_id(n: u32) -> EventId {
    EventId::from_bytes(id_bytes(0x06, n))
}

pub fn channel(n: u8) -> SourceKind {
    match n % 4 {
        0 => SourceKind::UserInput,
        1 => SourceKind::Provider(ProviderId::new("github").unwrap()),
        2 => SourceKind::Provider(ProviderId::new("google-calendar").unwrap()),
        _ => SourceKind::Derived,
    }
}

pub fn prov_for(owner: OwnerId, source: SourceKind, source_id: Option<&str>) -> Provenance {
    Provenance::new(
        owner,
        source,
        source_id.map(|s| BoundedText::new(s).unwrap()),
        Timestamp::from_unix_millis(1_700_000_000_000),
    )
}

pub fn prov(source: SourceKind) -> Provenance {
    prov_for(owner(), source, None)
}

pub fn user() -> Provenance {
    prov(SourceKind::UserInput)
}

pub fn github(source_id: &str) -> Provenance {
    prov_for(owner(), channel(1), Some(source_id))
}

pub fn evidence() -> MatchEvidence {
    MatchEvidence {
        features: vec![FeatureScore {
            feature: Feature::EmailExact,
            score: Confidence::CERTAIN,
            weight: 6,
            applicable: true,
        }],
        total: Confidence::new(9_500).unwrap(),
        policy_version: 1,
    }
}

/// Sequential event builder for scenario tests (each event gets the next HLC).
pub struct Log {
    pub owner: OwnerId,
    pub replica: ReplicaId,
    next: u32,
    pub events: Vec<Event>,
}

impl Log {
    pub fn new() -> Self {
        Self {
            owner: owner(),
            replica: replica(0),
            next: 1,
            events: Vec::new(),
        }
    }

    pub fn push(&mut self, payload: EventPayload) -> Event {
        let ev = Event::new(
            event_id(self.next),
            self.owner,
            self.replica,
            Hlc::new(1_000 + u64::from(self.next), 0).unwrap(),
            payload,
        );
        self.next += 1;
        self.events.push(ev.clone());
        ev
    }

    pub fn graph(&self) -> Graph {
        let mut g = Graph::new(self.owner);
        for e in &self.events {
            g.apply(e).unwrap();
        }
        g
    }
}

pub fn assert_entity(n: u8, kind: EntityKind, p: Provenance) -> EventPayload {
    EventPayload::EntityAsserted {
        entity: entity(n),
        kind,
        provenance: p,
    }
}

pub fn set_prop(
    n: u8,
    key: PropertyKey,
    value: Option<PropertyValue>,
    p: Provenance,
) -> EventPayload {
    EventPayload::PropertySet {
        entity: entity(n),
        key,
        value,
        provenance: p,
    }
}

pub fn text(s: &str) -> PropertyValue {
    PropertyValue::text(s).unwrap()
}

pub fn email(s: &str) -> PropertyValue {
    PropertyValue::email(s).unwrap()
}

// ---------------------------------------------------------------------------------------------
// proptest generator (AP-003 §8: owner 1, entities ≤ 8, events ≤ 64)
// ---------------------------------------------------------------------------------------------

fn arb_prov() -> impl Strategy<Value = Provenance> {
    (0u8..4, prop::option::of(0u8..3)).prop_map(|(c, sid)| {
        let sid = sid.map(|n| format!("rec-{n}"));
        prov_for(owner(), channel(c), sid.as_deref())
    })
}

fn arb_value() -> impl Strategy<Value = Option<PropertyValue>> {
    prop_oneof![
        Just(None),
        Just(Some(text("Ada"))),
        Just(Some(text("Grace"))),
        Just(Some(email("ada@example.com"))),
        Just(Some(email("grace@corp.io"))),
        Just(Some(PropertyValue::Integer(7))),
    ]
}

fn arb_kind() -> impl Strategy<Value = EntityKind> {
    prop::sample::select(vec![
        EntityKind::Person,
        EntityKind::Project,
        EntityKind::Event,
    ])
}

fn arb_rel_kind() -> impl Strategy<Value = RelationKind> {
    prop::sample::select(vec![
        RelationKind::RelatedTo,
        RelationKind::Attends,
        RelationKind::MemberOf,
    ])
}

fn arb_key() -> impl Strategy<Value = PropertyKey> {
    prop::sample::select(vec![
        PropertyKey::Name,
        PropertyKey::Email,
        PropertyKey::Status,
    ])
}

pub fn arb_fact() -> impl Strategy<Value = FactRef> {
    prop_oneof![
        (0..POOL, arb_key(), 0u8..4).prop_map(|(e, key, c)| FactRef::Property {
            entity: entity(e),
            key,
            source: channel(c),
        }),
        (0..POOL, 0..POOL, arb_rel_kind()).prop_map(|(s, d, kind)| FactRef::Relation {
            src: entity(s),
            dst: entity(d),
            kind,
        }),
        (0..POOL).prop_map(|e| FactRef::Kind { entity: entity(e) }),
    ]
}

pub fn arb_payload() -> impl Strategy<Value = EventPayload> {
    let e = || 0..POOL;
    prop_oneof![
        4 => (e(), arb_kind(), arb_prov()).prop_map(|(n, kind, provenance)| {
            EventPayload::EntityAsserted { entity: entity(n), kind, provenance }
        }),
        4 => (e(), arb_key(), arb_value(), arb_prov()).prop_map(|(n, key, value, provenance)| {
            EventPayload::PropertySet { entity: entity(n), key, value, provenance }
        }),
        3 => (0u8..6, e(), e(), arb_rel_kind(), arb_prov()).prop_map(|(r, s, d, kind, provenance)| {
            EventPayload::RelationAdded {
                relation: relation(r), src: entity(s), dst: entity(d), kind, provenance,
            }
        }),
        1 => prop::collection::vec(0u8..6, 1..3).prop_map(|rs| EventPayload::RelationRemoved {
            relations: rs.into_iter().map(relation).collect(),
        }),
        2 => (0u8..4, e(), e(), any::<bool>())
            .prop_filter("no self merge", |(_, a, b, _)| a != b)
            .prop_map(|(m, a, b, auto)| EventPayload::EntitiesMerged {
                merge: merge(m),
                a: entity(a),
                b: entity(b),
                evidence: evidence(),
                actor: if auto { MergeActor::Auto { policy_version: 1 } } else { MergeActor::User },
            }),
        1 => prop::collection::vec(0u8..4, 1..3).prop_map(|ms| EventPayload::MergeReverted {
            merges: ms.into_iter().map(merge).collect(),
        }),
        1 => (e(), e())
            .prop_filter("distinct", |(a, b)| a != b)
            .prop_map(|(a, b)| EventPayload::MergeRejected { a: entity(a), b: entity(b) }),
        1 => (e(), arb_prov()).prop_map(|(n, provenance)| EventPayload::EntityTombstoned {
            entity: entity(n), provenance,
        }),
        1 => e().prop_map(|n| EventPayload::EntityRestored { entity: entity(n) }),
        1 => (arb_fact(), 0u8..4).prop_map(|(target, s)| EventPayload::FactSuppressed {
            target, suppression: suppression(s),
        }),
        1 => prop::collection::vec(0u8..4, 1..3).prop_map(|ss| EventPayload::SuppressionLifted {
            suppressions: ss.into_iter().map(suppression).collect(),
        }),
    ]
}

/// Events with unique ids, HLC physical 0..16 / logical 0..2 and 3 replicas (ties on HLC are
/// broken by replica and id).
pub fn arb_events(max: usize) -> impl Strategy<Value = Vec<Event>> {
    prop::collection::vec((arb_payload(), 0u64..16, 0u16..2, 0u8..3), 0..=max).prop_map(|items| {
        items
            .into_iter()
            .enumerate()
            .map(|(i, (payload, p, l, r))| {
                Event::new(
                    event_id(u32::try_from(i).unwrap() + 1),
                    owner(),
                    replica(r),
                    Hlc::new(p, l).unwrap(),
                    payload,
                )
            })
            .collect()
    })
}

pub fn build(events: &[Event]) -> Graph {
    let mut g = Graph::new(owner());
    for e in events {
        g.apply(e).expect("generated events are valid");
    }
    g
}

/// Observable state through the public API: canonical ids, views, neighbors, facts, kind
/// listings and diagnostics for every pool entity (AP-003 §8 P1 "전체 덤프").
pub fn dump(g: &Graph) -> String {
    let mut out = String::new();
    for n in 0..POOL {
        let id = entity(n);
        writeln!(out, "E{n} canonical={:?}", g.canonical(id)).unwrap();
        match g.entity(id) {
            None => writeln!(out, "  view=None").unwrap(),
            Some(v) => {
                writeln!(
                    out,
                    "  view id={:?} members={:?} kind={:?}",
                    v.id(),
                    v.members(),
                    v.kind()
                )
                .unwrap();
                for (k, p) in v.properties() {
                    writeln!(
                        out,
                        "  prop {k:?} = {:?} from {:?} {:?}",
                        p.value, p.entity, p.provenance
                    )
                    .unwrap();
                }
                writeln!(
                    out,
                    "  emails={:?} sources={:?}",
                    v.emails(),
                    v.source_ids()
                )
                .unwrap();
            }
        }
        for nb in g.neighbors(id, Depth::One) {
            writeln!(out, "  nb {nb:?}").unwrap();
        }
        for f in g.facts(id) {
            writeln!(out, "  fact {f:?}").unwrap();
        }
    }
    for kind in EntityKind::ALL {
        let ids: Vec<EntityId> = g.entities_of_kind(kind).map(|v| v.id()).collect();
        writeln!(out, "kind {kind:?}: {ids:?}").unwrap();
    }
    writeln!(out, "diagnostics {:?}", g.diagnostics()).unwrap();
    out
}

/// `dump` without diagnostics: the views AP-003 appendix A §6 P-D1 compares (facts, neighbors,
/// canonical, entities_of_kind). Kind-conflict diagnostics need the full assertion history,
/// which the register tables do not keep.
pub fn dump_views(g: &Graph) -> String {
    let full = dump(g);
    full.lines()
        .filter(|l| !l.starts_with("diagnostics "))
        .map(|l| format!("{l}\n"))
        .collect()
}
