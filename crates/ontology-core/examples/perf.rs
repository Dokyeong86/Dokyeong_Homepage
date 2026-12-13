//! AC-O-10 measurement (not a gate): fold 100,000 events, then 1,000 `neighbors` calls.
//!
//! ```bash
//! cargo run --release -p ontology-core --example perf
//! ```
//!
//! Synthetic single-owner graph: 10,000 entities (Person/Event/Project), 20,000 property sets,
//! 69,000 relations (mean degree ≈ 13.8), 500 merges, 500 suppressions — 100,000 events, applied
//! in a shuffled order (deterministic LCG). Timings use `std::time::Instant` (wall clock).
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::print_stdout)]

use std::time::Instant;

use ontology_core::identity::MatchEvidence;
use ontology_core::{
    Confidence, Depth, EntityId, EntityKind, Event, EventId, EventPayload, FactRef, Graph, Hlc,
    MergeActor, MergeId, OwnerId, PropertyKey, PropertyValue, Provenance, ProviderId, RelationId,
    RelationKind, ReplicaId, SourceKind, SuppressionId, Timestamp,
};

const ENTITIES: u32 = 10_000;
const PROPS: u32 = 20_000;
const RELATIONS: u32 = 69_000;
const MERGES: u32 = 500;
const SUPPRESSIONS: u32 = 500;
const QUERIES: u32 = 1_000;

struct Lcg(u64);
impl Lcg {
    fn next(&mut self) -> u64 {
        self.0 = self
            .0
            .wrapping_mul(6_364_136_223_846_793_005)
            .wrapping_add(1_442_695_040_888_963_407);
        self.0 >> 33
    }
    fn below(&mut self, n: u32) -> u32 {
        u32::try_from(self.next() % u64::from(n)).unwrap()
    }
}

fn id(tag: u8, n: u32) -> [u8; 16] {
    let mut b = [0u8; 16];
    b[0] = tag;
    b[12..].copy_from_slice(&n.to_be_bytes());
    b
}

fn rss_kib() -> Option<u64> {
    let status = std::fs::read_to_string("/proc/self/status").ok()?;
    let line = status.lines().find(|l| l.starts_with("VmRSS:"))?;
    line.split_whitespace().nth(1)?.parse().ok()
}

fn main() {
    let owner = OwnerId::from_bytes([0xA1; 16]);
    let provider = SourceKind::Provider(ProviderId::new("github").unwrap());
    let prov = |source: &SourceKind| {
        Provenance::new(owner, source.clone(), None, Timestamp::from_unix_millis(0))
    };
    let entity = |n: u32| EntityId::from_bytes(id(1, n));
    let kinds = [EntityKind::Person, EntityKind::Event, EntityKind::Project];
    let kind_of = |n: u32| kinds[usize::try_from(n % 3).unwrap()];
    let mut rng = Lcg(42);

    let mut payloads = Vec::new();
    for n in 0..ENTITIES {
        payloads.push(EventPayload::EntityAsserted {
            entity: entity(n),
            kind: kind_of(n),
            provenance: prov(&provider),
        });
    }
    for n in 0..PROPS {
        let (key, value) = if n % 2 == 0 {
            (
                PropertyKey::Name,
                PropertyValue::text(format!("name {n}")).unwrap(),
            )
        } else {
            (
                PropertyKey::Email,
                PropertyValue::email(&format!("u{n}@corp.io")).unwrap(),
            )
        };
        let source = if n % 5 == 0 {
            SourceKind::UserInput
        } else {
            provider.clone()
        };
        payloads.push(EventPayload::PropertySet {
            entity: entity(rng.below(ENTITIES)),
            key,
            value: Some(value),
            provenance: prov(&source),
        });
    }
    for n in 0..RELATIONS {
        let (src, dst) = (rng.below(ENTITIES), rng.below(ENTITIES));
        payloads.push(EventPayload::RelationAdded {
            relation: RelationId::from_bytes(id(2, n)),
            src: entity(src),
            dst: entity(dst),
            kind: RelationKind::RelatedTo,
            provenance: prov(&provider),
        });
    }
    let evidence = MatchEvidence {
        features: Vec::new(),
        total: Confidence::CERTAIN,
        policy_version: 1,
    };
    for n in 0..MERGES {
        // Same-kind pairs (ids differing by a multiple of 3).
        let a = rng.below(ENTITIES - 3);
        payloads.push(EventPayload::EntitiesMerged {
            merge: MergeId::from_bytes(id(3, n)),
            a: entity(a),
            b: entity(a + 3),
            evidence: evidence.clone(),
            actor: MergeActor::User,
        });
    }
    for n in 0..SUPPRESSIONS {
        payloads.push(EventPayload::FactSuppressed {
            target: FactRef::Kind {
                entity: entity(rng.below(ENTITIES)),
            },
            suppression: SuppressionId::from_bytes(id(4, n)),
        });
    }
    let total = payloads.len();
    let mut events: Vec<Event> = payloads
        .into_iter()
        .enumerate()
        .map(|(i, payload)| {
            let i = u32::try_from(i).unwrap();
            Event::new(
                EventId::from_bytes(id(6, i)),
                owner,
                ReplicaId::from_bytes(id(5, i % 4)),
                Hlc::new(1_765_584_000_000 + u64::from(i), 0).unwrap(),
                payload,
            )
        })
        .collect();
    // Fisher–Yates with the LCG: arrival order differs from creation order.
    for i in (1..events.len()).rev() {
        let j = usize::try_from(rng.next() % (i as u64 + 1)).unwrap();
        events.swap(i, j);
    }

    let rss_before = rss_kib();
    let mut graph = Graph::new(owner);
    let t = Instant::now();
    for e in &events {
        graph.apply(e).unwrap();
    }
    let fold = t.elapsed();
    let rss_after = rss_kib();

    let t = Instant::now();
    let rep = graph.canonical(entity(0));
    let derive = t.elapsed();

    let mut q = Lcg(7);
    let t = Instant::now();
    let mut neighbor_total = 0usize;
    for _ in 0..QUERIES {
        neighbor_total += graph.neighbors(entity(q.below(ENTITIES)), Depth::One).len();
    }
    let neighbors = t.elapsed();

    let t = Instant::now();
    let mut fact_total = 0usize;
    for _ in 0..QUERIES {
        fact_total += graph.facts(entity(q.below(ENTITIES))).len();
    }
    let facts = t.elapsed();

    let t = Instant::now();
    let persons = graph.entities_of_kind(EntityKind::Person).count();
    let by_kind = t.elapsed();

    println!(
        "events applied           : {total} (graph holds {})",
        graph.event_count()
    );
    println!(
        "fold (apply all)         : {fold:?} ({:.2} µs/event)",
        fold.as_secs_f64() * 1e6 / total as f64
    );
    println!("first derive (components): {derive:?} (canonical(e0) = {rep:?})");
    println!(
        "neighbors x{QUERIES}           : {neighbors:?} ({:.2} µs/call, {neighbor_total} neighbors total)",
        neighbors.as_secs_f64() * 1e6 / f64::from(QUERIES)
    );
    println!(
        "facts x{QUERIES}               : {facts:?} ({:.2} µs/call, {fact_total} facts total)",
        facts.as_secs_f64() * 1e6 / f64::from(QUERIES)
    );
    println!("entities_of_kind(Person) : {by_kind:?} ({persons} views)");
    if let (Some(a), Some(b)) = (rss_before, rss_after) {
        println!(
            "RSS growth during fold   : {} KiB (VmRSS {a} → {b} KiB)",
            b.saturating_sub(a)
        );
    }
}
