//! Property-based tests P1–P5 (AP-003 §8) and AC-O-08.
//! Case count: proptest default 256; CI pins PROPTEST_CASES=256. Failures are persisted to
//! `proptest-regressions/` (commit them).
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use common::*;
use ontology_core::identity::{MatchOutcome, MatchPolicy, Weights, score};
use ontology_core::{
    ApplyError, Confidence, EntityKind, Event, EventPayload, Graph, Hlc, MergeActor, PropertyKey,
};
use proptest::prelude::*;

proptest! {
    /// P1: any permutation of the same event set gives the same observable state.
    #[test]
    fn p1_order_independent(
        (events, shuffled) in arb_events(64).prop_flat_map(|ev| (Just(ev.clone()), Just(ev).prop_shuffle()))
    ) {
        prop_assert_eq!(dump(&build(&events)), dump(&build(&shuffled)));
    }

    /// P2: S ∪ {merge m} ∪ {revert m} observes exactly like S (exact undo, no rewrite).
    #[test]
    fn p2_merge_then_revert_restores(
        events in arb_events(48),
        a in 0..POOL,
        b in 0..POOL,
        auto in any::<bool>(),
        seed in any::<u64>(),
        hlc_m in 0u64..16,
        hlc_r in 0u64..16,
    ) {
        prop_assume!(a != b);
        let base = build(&events);
        let m = merge(99);
        let merge_ev = Event::new(event_id(10_001), owner(), replica(1), Hlc::new(hlc_m, 0).unwrap(),
            EventPayload::EntitiesMerged {
                merge: m, a: entity(a), b: entity(b), evidence: evidence(),
                actor: if auto { MergeActor::Auto { policy_version: 1 } } else { MergeActor::User },
            });
        let revert_ev = Event::new(event_id(10_002), owner(), replica(2), Hlc::new(hlc_r, 1).unwrap(),
            EventPayload::MergeReverted { merges: vec![m] });
        let mut all = events.clone();
        // Insert the two events at seed-dependent positions (order must not matter).
        let len = all.len();
        all.insert(usize::try_from(seed % (len as u64 + 1)).unwrap(), merge_ev);
        let len = all.len();
        all.insert(usize::try_from((seed >> 8) % (len as u64 + 1)).unwrap(), revert_ev);
        prop_assert_eq!(dump(&build(&all)), dump(&base));
    }

    /// P3: applying each event 1–3 times (interleaved) changes nothing.
    #[test]
    fn p3_idempotent(
        events in arb_events(64),
        repeats in prop::collection::vec(1usize..=3, 64),
        seed in any::<u64>(),
    ) {
        let mut doubled: Vec<Event> = Vec::new();
        for (i, e) in events.iter().enumerate() {
            for _ in 0..repeats[i] {
                doubled.push(e.clone());
            }
        }
        // Deterministic interleave.
        let n = doubled.len();
        if n > 1 {
            for i in 0..n {
                let j = usize::try_from((seed.wrapping_mul(i as u64 + 1)) % n as u64).unwrap();
                doubled.swap(i, j);
            }
        }
        let mut g = Graph::new(owner());
        for e in &doubled {
            g.apply(e).unwrap();
        }
        prop_assert_eq!(g.event_count(), events.len());
        prop_assert_eq!(dump(&g), dump(&build(&events)));
    }

    /// P4: two replicas apply disjoint halves, then exchange: they converge to the same state,
    /// equal to applying everything once.
    #[test]
    fn p4_convergence(
        events in arb_events(64),
        mask in prop::collection::vec(any::<bool>(), 64),
    ) {
        let (left, right): (Vec<_>, Vec<_>) =
            events.iter().cloned().enumerate().partition(|(i, _)| mask[*i]);
        let left: Vec<Event> = left.into_iter().map(|(_, e)| e).collect();
        let right: Vec<Event> = right.into_iter().map(|(_, e)| e).collect();
        let mut a = build(&left);
        let mut b = build(&right);
        for e in &right { a.apply(e).unwrap(); }
        for e in &left { b.apply(e).unwrap(); }
        let full = dump(&build(&events));
        prop_assert_eq!(dump(&a), dump(&b));
        prop_assert_eq!(dump(&a), full);
    }

    /// P5: events of another owner — or with a provenance of another owner — are always rejected
    /// and leave the state unchanged.
    #[test]
    fn p5_cross_owner_rejected(events in arb_events(48), payload in arb_payload(), p in 0u64..16) {
        let mut g = build(&events);
        let before = (dump(&g), g.event_count());
        let foreign = Event::new(event_id(20_001), other_owner(), replica(0), Hlc::new(p, 0).unwrap(), payload.clone());
        prop_assert_eq!(g.apply(&foreign), Err(ApplyError::OwnerMismatch));
        // Same id as an existing event, other owner: still OwnerMismatch, never a duplicate.
        if let Some(first) = events.first() {
            let mut clash = first.clone();
            clash.owner = other_owner();
            prop_assert_eq!(g.apply(&clash), Err(ApplyError::OwnerMismatch));
        }
        if payload.provenance().is_some() {
            let mut bad = payload;
            match &mut bad {
                EventPayload::EntityAsserted { provenance, .. }
                | EventPayload::PropertySet { provenance, .. }
                | EventPayload::RelationAdded { provenance, .. }
                | EventPayload::EntityTombstoned { provenance, .. } => {
                    *provenance = prov_for(other_owner(), provenance.source().clone(), None);
                }
                _ => unreachable!(),
            }
            let ev = Event::new(event_id(20_002), owner(), replica(0), Hlc::new(p, 0).unwrap(), bad);
            prop_assert_eq!(g.apply(&ev), Err(ApplyError::InvalidPayload));
        }
        prop_assert_eq!((dump(&g), g.event_count()), before);
    }

    /// AC-O-08: a pair that matches only by name never auto-merges, whatever the policy.
    #[test]
    fn ac_o_08_name_only_never_auto_merges(
        name_a in "[a-zA-Z가-힣 ]{1,12}",
        same in any::<bool>(),
        name_b in "[a-zA-Z가-힣 ]{1,12}",
        w in (0u16..100, 0u16..100, 0u16..100, 0u16..100),
        auto in 0u16..=10_000,
        suggest in 0u16..=10_000,
        domain in prop::sample::select(vec!["corp.io", "gmail.com"]),
    ) {
        let mut log = Log::new();
        log.push(assert_entity(0, EntityKind::Person, user()));
        log.push(assert_entity(1, EntityKind::Person, user()));
        log.push(set_prop(0, PropertyKey::Name, Some(text(&name_a)), user()));
        let other = if same { name_a.clone() } else { name_b };
        log.push(set_prop(1, PropertyKey::Name, Some(text(&other)), user()));
        // Different addresses on a possibly shared domain: still no strong identifier.
        log.push(set_prop(0, PropertyKey::Email, Some(email(&format!("a@{domain}"))), user()));
        log.push(set_prop(1, PropertyKey::Email, Some(email(&format!("b@{domain}"))), user()));
        let g = log.graph();
        let policy = MatchPolicy {
            weights: Weights { email_exact: w.0, same_source_id: w.1, email_domain: w.2, name_similarity: w.3 },
            auto_threshold: Confidence::new(auto).unwrap(),
            suggest_threshold: Confidence::new(suggest).unwrap(),
            ..MatchPolicy::default()
        };
        let outcome = score(&g.entity(entity(0)).unwrap(), &g.entity(entity(1)).unwrap(), &policy);
        prop_assert!(!matches!(outcome, MatchOutcome::AutoMerge(_)), "{outcome:?}");
    }
}
