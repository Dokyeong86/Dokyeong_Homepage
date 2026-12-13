//! PG differential test, HP-033 ③ (AP-003 appendix A §6, decision (a)).
//! Needs `PGDIFF_DATABASE_URL` (PostgreSQL 17 superuser); fails without it — never skips.
#![allow(clippy::unwrap_used, clippy::expect_used)]

#[path = "../../ontology-core/tests/common/mod.rs"]
mod common;
mod support;

use std::sync::Mutex;

use common::*;
use ontology_core::{Event, EventId, EventPayload, Graph, Hlc, OrderKey, ReplicaId};
use proptest::prelude::*;
use proptest::test_runner::{Config, TestRunner};
use support::{Applied, Db, apply, assert_runtime_role, events_check, hlc_i64, snapshot};

/// Tests share one database; run them one at a time (each also uses its own schema).
static SERIAL: Mutex<()> = Mutex::new(());

fn runtime() -> tokio::runtime::Runtime {
    tokio::runtime::Builder::new_multi_thread()
        .worker_threads(4)
        .enable_all()
        .build()
        .unwrap()
}

/// Events in arrival order: a shuffle of `events` plus some re-deliveries (duplicates).
fn arrivals() -> impl Strategy<Value = (Vec<Event>, Vec<Event>)> {
    arb_events(48).prop_flat_map(|events| {
        let n = events.len();
        (
            Just(events.clone()),
            Just(events).prop_shuffle(),
            prop::collection::vec(any::<prop::sample::Index>(), 0..8),
        )
            .prop_map(move |(events, mut shuffled, dups)| {
                if n > 0 {
                    let extra: Vec<Event> =
                        dups.iter().map(|i| shuffled[i.index(n)].clone()).collect();
                    shuffled.extend(extra);
                }
                (events, shuffled)
            })
    })
}

/// Compares the PG state with the fold: registers, canonical rows, views, events rows.
async fn assert_same(
    db_client: &mut tokio_postgres::Client,
    events: &[Event],
) -> Result<(), TestCaseError> {
    let g = build(events);
    let (reg, canonical) = snapshot(db_client, owner()).await;
    prop_assert_eq!(&reg, g.registers(), "register tables");
    prop_assert_eq!(&canonical, g.canonical_rows(), "entity_canonical");
    let from_pg = Graph::from_registers(owner(), reg);
    prop_assert_eq!(
        dump_views(&from_pg),
        dump_views(&g),
        "views (facts, neighbors, canonical, entities_of_kind)"
    );
    let problems = events_check(db_client, owner(), events).await;
    prop_assert!(problems.is_empty(), "{problems:?}");
    Ok(())
}

/// P-D1: any arrival order with duplicates → same registers and views as the in-memory fold.
#[test]
fn pd1_sql_projection_equals_the_fold() {
    let _guard = SERIAL.lock().unwrap_or_else(|e| e.into_inner());
    let rt = runtime();
    let db = rt.block_on(Db::setup("pgdiff_pd1"));
    let client = tokio::sync::Mutex::new(rt.block_on(db.runtime()));
    let mut runner = TestRunner::new(Config::default());
    runner
        .run(&arrivals(), |(events, arrival)| {
            rt.block_on(async {
                db.truncate().await;
                let mut client = client.lock().await;
                for e in &arrival {
                    let a = apply(&mut client, owner(), e).await;
                    prop_assert!(a == Applied::New || a == Applied::Duplicate, "{a:?}");
                }
                assert_same(&mut client, &events).await
            })
        })
        .unwrap();
}

/// P-D3: the same events applied by 2–4 concurrent sessions (overlapping) → same result.
#[test]
fn pd3_concurrent_transactions_converge() {
    let _guard = SERIAL.lock().unwrap_or_else(|e| e.into_inner());
    let rt = runtime();
    let db = rt.block_on(Db::setup("pgdiff_pd3"));
    let check = tokio::sync::Mutex::new(rt.block_on(db.runtime()));
    let mut runner = TestRunner::new(Config::default());
    let strategy = (arrivals(), 2usize..=4, prop::collection::vec(0usize..4, 64));
    runner
        .run(&strategy, |((events, arrival), sessions, assign)| {
            rt.block_on(async {
                db.truncate().await;
                let mut lanes: Vec<Vec<Event>> = vec![Vec::new(); sessions];
                for (i, e) in arrival.iter().enumerate() {
                    lanes[assign[i % assign.len()] % sessions].push(e.clone());
                }
                // Every event also goes to the next lane: concurrent duplicates on purpose.
                if let Some(first) = arrival.first() {
                    lanes[1 % sessions].push(first.clone());
                }
                let mut tasks = Vec::new();
                for lane in lanes {
                    let mut c = db.runtime().await;
                    tasks.push(tokio::spawn(async move {
                        for e in &lane {
                            let a = apply(&mut c, owner(), e).await;
                            assert!(a == Applied::New || a == Applied::Duplicate, "{a:?}");
                        }
                    }));
                }
                for t in tasks {
                    t.await.unwrap();
                }
                assert_same(&mut *check.lock().await, &events).await
            })
        })
        .unwrap();
}

/// P-D2: PG row comparison of `(hlc bigint, replica uuid, event uuid)` orders like Rust `OrderKey`.
#[test]
fn pd2_order_key_comparison_matches_rust() {
    let _guard = SERIAL.lock().unwrap_or_else(|e| e.into_inner());
    let rt = runtime();
    let db = rt.block_on(Db::setup("pgdiff_pd2"));
    let client = rt.block_on(db.runtime());
    let key = || {
        (
            0u64..(1 << 62),
            any::<[u8; 16]>(),
            any::<[u8; 16]>(),
            any::<bool>(),
        )
            .prop_map(|(h, r, e, small)| OrderKey {
                // Many equal HLCs/replicas so the uuid columns decide.
                hlc: Hlc::from_raw(if small { h % 3 } else { h }),
                replica: ReplicaId::from_bytes(if small { [r[0] % 2; 16] } else { r }),
                id: EventId::from_bytes(e),
            })
    };
    let mut runner = TestRunner::new(Config {
        cases: Config::default().cases.max(256),
        ..Config::default()
    });
    runner
        .run(&(key(), key()), |(a, b)| {
            rt.block_on(async {
                let row = client
                    .query_one(
                        "SELECT ($1::bigint, $2::text::uuid, $3::text::uuid) < ($4::bigint, $5::text::uuid, $6::text::uuid),
                                ($1::bigint, $2::text::uuid, $3::text::uuid) = ($4::bigint, $5::text::uuid, $6::text::uuid)",
                        &[
                            &hlc_i64(a.hlc),
                            &a.replica.to_string(),
                            &a.id.to_string(),
                            &hlc_i64(b.hlc),
                            &b.replica.to_string(),
                            &b.id.to_string(),
                        ],
                    )
                    .await
                    .unwrap();
                let (lt, eq): (bool, bool) = (row.get(0), row.get(1));
                prop_assert_eq!(lt, a < b);
                prop_assert_eq!(eq, a == b);
                Ok(())
            })
        })
        .unwrap();
}

/// P-D4: same event id with different content → rolled back, state unchanged.
#[test]
fn pd4_conflicting_duplicate_is_rolled_back() {
    let _guard = SERIAL.lock().unwrap_or_else(|e| e.into_inner());
    let rt = runtime();
    rt.block_on(async {
        let db = Db::setup("pgdiff_pd4").await;
        let mut c = db.runtime().await;
        let mut log = Log::new();
        let first = log.push(assert_entity(0, ontology_core::EntityKind::Person, user()));
        log.push(set_prop(
            0,
            ontology_core::PropertyKey::Name,
            Some(text("Ada")),
            user(),
        ));
        for e in &log.events {
            assert_eq!(apply(&mut c, owner(), e).await, Applied::New);
        }
        let before = snapshot(&mut c, owner()).await;
        let mut clash = first.clone();
        clash.payload = assert_entity(0, ontology_core::EntityKind::Project, user());
        assert_eq!(
            apply(&mut c, owner(), &clash).await,
            Applied::ConflictingDuplicate
        );
        assert_eq!(apply(&mut c, owner(), &first).await, Applied::Duplicate);
        assert_eq!(snapshot(&mut c, owner()).await, before);
        assert_eq!(Graph::new(owner()).apply(&clash).map(|_| ()), Ok(()));
        let g = log.graph();
        assert_eq!(&before.0, g.registers());
    });
}

/// P-D5: RLS — another scope sees 0 rows, no scope is an error (42501), cross-owner writes fail.
#[test]
fn pd5_rls_isolates_owners() {
    let _guard = SERIAL.lock().unwrap_or_else(|e| e.into_inner());
    let rt = runtime();
    rt.block_on(async {
        let db = Db::setup("pgdiff_pd5").await;
        let mut c = db.runtime().await;
        // m1: the RLS assertions below are only meaningful as the non-bypass runtime role.
        assert_runtime_role(&c).await;
        let mut log = Log::new();
        log.push(assert_entity(0, ontology_core::EntityKind::Person, user()));
        log.push(EventPayload::RelationAdded {
            relation: relation(0),
            src: entity(0),
            dst: entity(1),
            kind: ontology_core::RelationKind::RelatedTo,
            provenance: user(),
        });
        log.push(EventPayload::EntitiesMerged {
            merge: merge(0),
            a: entity(0),
            b: entity(1),
            evidence: evidence(),
            actor: ontology_core::MergeActor::User,
        });
        for e in &log.events {
            assert_eq!(apply(&mut c, owner(), e).await, Applied::New);
        }
        // Another owner's scope: every table empty.
        let (reg, canonical) = snapshot(&mut c, other_owner()).await;
        assert_eq!(reg, ontology_core::RegisterState::default());
        assert!(canonical.is_empty());
        // No scope: loud error, not zero rows.
        let err = c.query("SELECT count(*) FROM events", &[]).await.unwrap_err();
        assert_eq!(err.code().map(|s| s.code()), Some("42501"), "{err:?}");
        // Empty scope after a committed SET LOCAL (pooled connection case): also 42501.
        let tx = c.transaction().await.unwrap();
        tx.execute("SELECT set_config('app.user_id', '', true)", &[]).await.unwrap();
        let err = tx.query("SELECT count(*) FROM entity_channel", &[]).await.unwrap_err();
        assert_eq!(err.code().map(|s| s.code()), Some("42501"));
        drop(tx);
        // Writing another owner's row inside my scope: WITH CHECK violation.
        let tx = c.transaction().await.unwrap();
        tx.execute("SELECT set_config('app.user_id', $1::text, true)", &[&owner().to_string()]).await.unwrap();
        let err = tx
            .execute(
                "INSERT INTO relation_removed (user_id, relation_id) VALUES ($1::text::uuid, $2::text::uuid)",
                &[&other_owner().to_string(), &relation(9).to_string()],
            )
            .await
            .unwrap_err();
        assert_eq!(err.code().map(|s| s.code()), Some("42501"), "{err:?}");
        drop(tx);
        // Still the runtime role after the rolled-back transactions (no RESET ROLE slipped in).
        assert_runtime_role(&c).await;
        // The owner still sees everything.
        let (reg, _) = snapshot(&mut c, owner()).await;
        assert_eq!(&reg, log.graph().registers());
    });
}
