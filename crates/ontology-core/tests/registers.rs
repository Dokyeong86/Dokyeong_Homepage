//! HP-033 ③: the in-memory fold is exactly "apply the plan's register operations", and views
//! computed from register state alone equal the fold's views (basis of the PG differential test).
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use common::*;
use ontology_core::{Event, Graph, RegisterState, plan, resolve_canonical};
use proptest::prelude::*;

/// Applies every event's plan to a bare `RegisterState`, in the given order, duplicates included.
fn fold_registers(events: &[Event]) -> RegisterState {
    let mut reg = RegisterState::default();
    for e in events {
        for op in &plan(owner(), e).unwrap().ops {
            reg.apply(op);
        }
    }
    reg
}

proptest! {
    #[test]
    fn plan_ops_on_registers_equal_the_graph_fold(
        (events, shuffled) in arb_events(64).prop_flat_map(|ev| (Just(ev.clone()), Just(ev).prop_shuffle())),
        dup in prop::collection::vec(any::<prop::sample::Index>(), 0..16),
    ) {
        let g = build(&events);
        let mut replay = shuffled.clone();
        if !shuffled.is_empty() {
            replay.extend(dup.iter().map(|i| shuffled[i.index(shuffled.len())].clone()));
        }
        prop_assert_eq!(&fold_registers(&replay), g.registers());
    }

    #[test]
    fn views_from_registers_equal_the_fold(events in arb_events(64)) {
        let g = build(&events);
        let back = Graph::from_registers(owner(), g.registers().clone());
        prop_assert_eq!(dump_views(&back), dump_views(&g));
        prop_assert_eq!(back.canonical_rows(), g.canonical_rows());
    }

    #[test]
    fn canonical_rows_come_from_resolve_canonical(events in arb_events(64)) {
        let g = build(&events);
        let r = g.registers();
        let c = resolve_canonical(&r.merge_edge, &r.merge_reverted, &r.merge_rejected);
        prop_assert_eq!(&c.rep, g.canonical_rows());
        for (member, rep) in &c.rep {
            prop_assert_eq!(g.canonical(*member), *rep);
            prop_assert!(rep <= member, "representative is the smallest id");
        }
    }
}
