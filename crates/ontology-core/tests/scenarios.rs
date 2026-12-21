//! Scenario tests for the fold semantics (AP-003 §3.5), the command layer (§3.4), tenant
//! isolation (§6, AC-O-07) and the matching policy (§5, U3).
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use common::*;
use ontology_core::identity::{Feature, MatchOutcome, MatchPolicy, score};
use ontology_core::{
    Applied, ApplyError, BoundedText, Command, CommandError, Depth, Diagnostic, Direction,
    EntityKind, Event, EventPayload, FactRef, Graph, Hlc, MergeActor, PropertyKey, RelationKind,
    SourceKind,
};

// ---------------------------------------------------------------------------------------------
// apply
// ---------------------------------------------------------------------------------------------

#[test]
fn apply_reports_new_duplicate_and_conflicting_duplicate() {
    let mut log = Log::new();
    let ev = log.push(assert_entity(0, EntityKind::Person, user()));
    let mut g = Graph::new(owner());
    assert_eq!(g.apply(&ev), Ok(Applied::New));
    assert_eq!(g.apply(&ev), Ok(Applied::Duplicate));
    let mut changed = ev.clone();
    changed.payload = assert_entity(0, EntityKind::Project, user());
    assert_eq!(g.apply(&changed), Err(ApplyError::ConflictingDuplicate));
    assert_eq!(
        g.entity(entity(0)).unwrap().kind(),
        Some(EntityKind::Person)
    );
}

#[test]
fn owner_mismatch_is_rejected_and_changes_nothing() {
    // AC-O-07 / T2: the only way to add data is `apply` on a single-owner graph.
    let mut g = Graph::new(owner());
    let ev = Event::new(
        event_id(1),
        other_owner(),
        replica(0),
        Hlc::new(1, 0).unwrap(),
        EventPayload::EntityAsserted {
            entity: entity(0),
            kind: EntityKind::Person,
            provenance: prov_for(other_owner(), SourceKind::UserInput, None),
        },
    );
    assert_eq!(g.apply(&ev), Err(ApplyError::OwnerMismatch));
    assert_eq!(g.event_count(), 0);
    assert!(g.entity(entity(0)).is_none());
    assert_eq!(g.owner(), owner());
}

#[test]
fn provenance_of_another_owner_is_invalid() {
    // T4.
    let mut g = Graph::new(owner());
    let ev = Event::new(
        event_id(1),
        owner(),
        replica(0),
        Hlc::new(1, 0).unwrap(),
        assert_entity(
            0,
            EntityKind::Person,
            prov_for(other_owner(), SourceKind::UserInput, None),
        ),
    );
    assert_eq!(g.apply(&ev), Err(ApplyError::InvalidPayload));
}

#[test]
fn schema_versions_and_opaque_events() {
    let mut g = Graph::new(owner());
    let mut newer = Event::new(
        event_id(1),
        owner(),
        replica(0),
        Hlc::new(1, 0).unwrap(),
        assert_entity(0, EntityKind::Person, user()),
    );
    newer.schema_version = 2;
    assert_eq!(g.apply(&newer), Err(ApplyError::SchemaTooNew));
    newer.schema_version = 0;
    assert_eq!(g.apply(&newer), Err(ApplyError::InvalidPayload));
    // The adapter wraps a newer event as Opaque: kept for re-sending, ignored by the fold.
    let opaque = Event {
        schema_version: 2,
        payload: EventPayload::Opaque {
            type_tag: BoundedText::new("entity_renamed").unwrap(),
            schema_version: 2,
            bytes: vec![1, 2, 3],
        },
        ..newer
    };
    assert_eq!(g.apply(&opaque), Ok(Applied::New));
    assert_eq!(g.event_count(), 1);
    assert_eq!(g.events().next(), Some(&opaque));
    assert!(g.entity(entity(0)).is_none());
}

#[test]
fn self_merge_and_self_reject_are_invalid_payloads() {
    let mut log = Log::new();
    let ev = log.push(EventPayload::MergeRejected {
        a: entity(0),
        b: entity(0),
    });
    assert_eq!(
        Graph::new(owner()).apply(&ev),
        Err(ApplyError::InvalidPayload)
    );
}

// ---------------------------------------------------------------------------------------------
// fold semantics
// ---------------------------------------------------------------------------------------------

#[test]
fn property_resolution_prefers_user_then_latest_provider_then_derived() {
    let mut log = Log::new();
    log.push(assert_entity(0, EntityKind::Person, github("p-1")));
    log.push(set_prop(
        0,
        PropertyKey::Name,
        Some(text("Derived")),
        prov(channel(3)),
    ));
    let g = log.graph();
    assert_eq!(
        g.entity(entity(0))
            .unwrap()
            .property(PropertyKey::Name)
            .unwrap()
            .value,
        &text("Derived")
    );
    log.push(set_prop(
        0,
        PropertyKey::Name,
        Some(text("Calendar")),
        prov(channel(2)),
    ));
    log.push(set_prop(
        0,
        PropertyKey::Name,
        Some(text("GitHub")),
        prov(channel(1)),
    ));
    assert_eq!(
        log.graph()
            .entity(entity(0))
            .unwrap()
            .property(PropertyKey::Name)
            .unwrap()
            .value,
        &text("GitHub"),
        "latest provider wins"
    );
    log.push(set_prop(0, PropertyKey::Name, Some(text("Mine")), user()));
    log.push(set_prop(
        0,
        PropertyKey::Name,
        Some(text("GitHub 2")),
        prov(channel(1)),
    ));
    let g = log.graph();
    let p = g
        .entity(entity(0))
        .unwrap()
        .property(PropertyKey::Name)
        .unwrap();
    assert_eq!(
        p.value,
        &text("Mine"),
        "user input beats a later provider value"
    );
    assert_eq!(p.provenance.source(), &SourceKind::UserInput);
    // Clearing the user channel falls back to the provider.
    log.push(set_prop(0, PropertyKey::Name, None, user()));
    assert_eq!(
        log.graph()
            .entity(entity(0))
            .unwrap()
            .property(PropertyKey::Name)
            .unwrap()
            .value,
        &text("GitHub 2")
    );
    // All channels stay visible as facts with their provenance.
    let facts = log.graph().facts(entity(0)).len();
    assert_eq!(facts, 1 + 3, "1 kind + 3 non-empty property channels");
}

#[test]
fn user_deletion_beats_provider_reassertion_until_restored() {
    let mut log = Log::new();
    log.push(assert_entity(0, EntityKind::Person, github("p-1")));
    log.push(EventPayload::EntityTombstoned {
        entity: entity(0),
        provenance: user(),
    });
    log.push(assert_entity(0, EntityKind::Person, github("p-1"))); // connector re-sync
    let g = log.graph();
    assert!(g.entity(entity(0)).is_none());
    assert!(g.is_user_deleted(entity(0)));
    log.push(EventPayload::EntityRestored { entity: entity(0) });
    assert!(log.graph().entity(entity(0)).is_some());
}

#[test]
fn provider_deletion_is_lww_within_its_channel_only() {
    let mut log = Log::new();
    log.push(assert_entity(0, EntityKind::Person, github("p-1")));
    log.push(EventPayload::EntityTombstoned {
        entity: entity(0),
        provenance: github("p-1"),
    });
    assert!(
        log.graph().entity(entity(0)).is_none(),
        "deleted at the source"
    );
    log.push(assert_entity(0, EntityKind::Person, github("p-1")));
    assert!(
        log.graph().entity(entity(0)).is_some(),
        "re-created at the source"
    );
    // Another channel keeps the entity alive when one source deletes it.
    log.push(assert_entity(0, EntityKind::Person, prov(channel(2))));
    log.push(EventPayload::EntityTombstoned {
        entity: entity(0),
        provenance: github("p-1"),
    });
    assert!(log.graph().entity(entity(0)).is_some());
}

#[test]
fn relations_are_add_wins_and_suppression_hides_readded_facts() {
    let mut log = Log::new();
    log.push(assert_entity(0, EntityKind::Person, user()));
    log.push(assert_entity(1, EntityKind::Event, user()));
    log.push(EventPayload::RelationAdded {
        relation: relation(0),
        src: entity(0),
        dst: entity(1),
        kind: RelationKind::Attends,
        provenance: github("r-1"),
    });
    let g = log.graph();
    let nb = g.neighbors(entity(0), Depth::One);
    assert_eq!(nb.len(), 1);
    assert_eq!(
        (nb[0].neighbor, nb[0].direction),
        (entity(1), Direction::Out)
    );
    assert_eq!(
        g.neighbors(entity(1), Depth::One)[0].direction,
        Direction::In
    );
    // Removal observed tag 0 only; a concurrent re-add under tag 1 survives (add-wins).
    log.push(EventPayload::RelationRemoved {
        relations: vec![relation(0)],
    });
    log.push(EventPayload::RelationAdded {
        relation: relation(1),
        src: entity(0),
        dst: entity(1),
        kind: RelationKind::Attends,
        provenance: github("r-1"),
    });
    assert_eq!(
        log.graph().neighbors(entity(0), Depth::One)[0].relation,
        relation(1)
    );
    // The user hides the fact by content: a connector re-adding it with a new tag stays hidden.
    log.push(EventPayload::FactSuppressed {
        target: FactRef::Relation {
            src: entity(0),
            dst: entity(1),
            kind: RelationKind::Attends,
        },
        suppression: suppression(0),
    });
    log.push(EventPayload::RelationAdded {
        relation: relation(2),
        src: entity(0),
        dst: entity(1),
        kind: RelationKind::Attends,
        provenance: github("r-1"),
    });
    let g = log.graph();
    assert!(g.neighbors(entity(0), Depth::One).is_empty());
    assert!(g.facts(entity(0)).iter().any(|f| matches!(
        f,
        ontology_core::Fact::Relation {
            suppressed: true,
            ..
        }
    )));
    log.push(EventPayload::SuppressionLifted {
        suppressions: vec![suppression(0)],
    });
    assert_eq!(log.graph().neighbors(entity(0), Depth::One).len(), 2);
}

#[test]
fn merge_view_unions_members_and_revert_restores_exactly() {
    let mut log = Log::new();
    log.push(assert_entity(0, EntityKind::Person, github("p-1")));
    log.push(assert_entity(1, EntityKind::Person, prov(channel(2))));
    log.push(assert_entity(2, EntityKind::Organization, user()));
    log.push(set_prop(
        1,
        PropertyKey::Name,
        Some(text("Ada")),
        prov(channel(2)),
    ));
    log.push(EventPayload::RelationAdded {
        relation: relation(0),
        src: entity(1),
        dst: entity(2),
        kind: RelationKind::MemberOf,
        provenance: user(),
    });
    let before = dump(&log.graph());
    log.push(EventPayload::EntitiesMerged {
        merge: merge(0),
        a: entity(1),
        b: entity(0),
        evidence: evidence(),
        actor: MergeActor::User,
    });
    let g = log.graph();
    assert_eq!(
        g.canonical(entity(1)),
        entity(0),
        "representative = smallest id"
    );
    let v = g.entity(entity(1)).unwrap();
    assert_eq!(v.id(), entity(0));
    assert_eq!(v.members(), &[entity(0), entity(1)]);
    assert_eq!(v.property(PropertyKey::Name).unwrap().entity, entity(1));
    let nb = g.neighbors(entity(0), Depth::One);
    assert_eq!((nb.len(), nb[0].neighbor), (1, entity(2)));
    assert_eq!(g.neighbors(entity(2), Depth::One)[0].neighbor, entity(0));
    assert_eq!(g.merge_evidence(merge(0)), Some(&evidence()));
    log.push(EventPayload::MergeReverted {
        merges: vec![merge(0)],
    });
    assert_eq!(dump(&log.graph()), before);
}

#[test]
fn rejected_pair_disables_auto_merge_but_not_user_merge() {
    let mut log = Log::new();
    log.push(assert_entity(0, EntityKind::Person, user()));
    log.push(assert_entity(1, EntityKind::Person, user()));
    log.push(EventPayload::MergeRejected {
        a: entity(1),
        b: entity(0),
    });
    log.push(EventPayload::EntitiesMerged {
        merge: merge(0),
        a: entity(0),
        b: entity(1),
        evidence: evidence(),
        actor: MergeActor::Auto { policy_version: 1 },
    });
    let g = log.graph();
    assert_eq!(g.canonical(entity(1)), entity(1));
    assert!(
        g.diagnostics()
            .contains(&Diagnostic::AutoMergeRejected { merge: merge(0) })
    );
    log.push(EventPayload::EntitiesMerged {
        merge: merge(1),
        a: entity(0),
        b: entity(1),
        evidence: evidence(),
        actor: MergeActor::User,
    });
    assert_eq!(log.graph().canonical(entity(1)), entity(0));
}

#[test]
fn diagnostics_report_kind_conflicts_and_pending_references() {
    let mut log = Log::new();
    log.push(assert_entity(0, EntityKind::Person, github("p-1")));
    log.push(assert_entity(0, EntityKind::Organization, prov(channel(2))));
    log.push(EventPayload::RelationAdded {
        relation: relation(0),
        src: entity(0),
        dst: entity(5),
        kind: RelationKind::RelatedTo,
        provenance: user(),
    });
    log.push(set_prop(6, PropertyKey::Name, Some(text("ghost")), user()));
    let g = log.graph();
    assert_eq!(
        g.entity(entity(0)).unwrap().kind(),
        Some(EntityKind::Organization)
    );
    let d = g.diagnostics();
    assert!(d.contains(&Diagnostic::KindConflict {
        entity: entity(0),
        kinds: vec![EntityKind::Person, EntityKind::Organization],
    }));
    assert!(d.contains(&Diagnostic::PendingRelation {
        relation: relation(0),
        missing: entity(5),
    }));
    assert!(d.contains(&Diagnostic::PendingProperties { entity: entity(6) }));
    assert!(g.entity(entity(6)).is_none());
    assert!(g.neighbors(entity(0), Depth::One).is_empty());
    // The pending relation becomes visible once its endpoint arrives (order-independent).
    log.push(assert_entity(5, EntityKind::Topic, user()));
    assert_eq!(log.graph().neighbors(entity(0), Depth::One).len(), 1);
}

#[test]
fn kind_suppression_hides_the_entity_from_kind_listings() {
    let mut log = Log::new();
    log.push(assert_entity(0, EntityKind::Person, github("p-1")));
    assert_eq!(log.graph().entities_of_kind(EntityKind::Person).count(), 1);
    log.push(EventPayload::FactSuppressed {
        target: FactRef::Kind { entity: entity(0) },
        suppression: suppression(0),
    });
    let g = log.graph();
    assert_eq!(g.entities_of_kind(EntityKind::Person).count(), 0);
    assert_eq!(g.entity(entity(0)).unwrap().kind(), None);
}

// ---------------------------------------------------------------------------------------------
// command layer
// ---------------------------------------------------------------------------------------------

fn base() -> Log {
    let mut log = Log::new();
    log.push(assert_entity(0, EntityKind::Person, user()));
    log.push(assert_entity(1, EntityKind::Event, user()));
    log.push(assert_entity(2, EntityKind::Person, github("p-2")));
    log
}

#[test]
fn commands_validate_strictly() {
    let g = base().graph();
    let rel = |src, dst, kind| Command::AddRelation {
        relation: relation(0),
        src: entity(src),
        dst: entity(dst),
        kind,
        provenance: user(),
    };
    assert!(g.plan(&rel(0, 1, RelationKind::Attends)).is_ok());
    assert_eq!(
        g.plan(&rel(1, 0, RelationKind::Attends)),
        Err(CommandError::DomainRange)
    );
    assert_eq!(
        g.plan(&rel(0, 7, RelationKind::RelatedTo)),
        Err(CommandError::UnknownEntity)
    );
    assert_eq!(
        g.plan(&rel(0, 0, RelationKind::RelatedTo)),
        Err(CommandError::SelfReference)
    );
    assert_eq!(
        g.plan(&Command::AssertEntity {
            entity: entity(3),
            kind: EntityKind::Task,
            provenance: prov_for(other_owner(), SourceKind::UserInput, None),
        }),
        Err(CommandError::CrossOwner)
    );
    assert_eq!(
        g.plan(&Command::SetProperty {
            entity: entity(0),
            key: PropertyKey::Email,
            value: Some(text("not an email value")),
            provenance: user(),
        }),
        Err(CommandError::ValueKindMismatch)
    );
    let merge_cmd = |a, b, actor| Command::MergeEntities {
        merge: merge(0),
        a: entity(a),
        b: entity(b),
        evidence: evidence(),
        actor,
    };
    let auto = MergeActor::Auto { policy_version: 1 };
    assert_eq!(
        g.plan(&merge_cmd(0, 0, auto)),
        Err(CommandError::SelfReference)
    );
    assert_eq!(
        g.plan(&merge_cmd(0, 1, auto)),
        Err(CommandError::KindMismatch)
    );
    assert!(
        g.plan(&merge_cmd(0, 1, MergeActor::User)).is_ok(),
        "user may merge kinds"
    );
    assert!(g.plan(&merge_cmd(0, 2, auto)).is_ok());
    assert_eq!(
        g.plan(&Command::RevertMerges { merges: vec![] }),
        Err(CommandError::Empty)
    );
    assert_eq!(
        g.plan(&Command::RevertMerges {
            merges: vec![merge(5)]
        }),
        Err(CommandError::UnknownMerge)
    );
    assert_eq!(
        g.plan(&Command::Restore { entity: entity(0) }),
        Err(CommandError::NotDeleted)
    );
    assert_eq!(
        g.plan(&Command::Suppress {
            target: FactRef::Property {
                entity: entity(0),
                key: PropertyKey::Name,
                source: SourceKind::UserInput,
            },
            suppression: suppression(0),
        }),
        Err(CommandError::UnknownFact)
    );
}

#[test]
fn commands_after_state_changes() {
    let mut log = base();
    log.push(EventPayload::MergeRejected {
        a: entity(0),
        b: entity(2),
    });
    log.push(EventPayload::EntitiesMerged {
        merge: merge(1),
        a: entity(0),
        b: entity(2),
        evidence: evidence(),
        actor: MergeActor::User,
    });
    let g = log.graph();
    let auto = Command::MergeEntities {
        merge: merge(2),
        a: entity(0),
        b: entity(2),
        evidence: evidence(),
        actor: MergeActor::Auto { policy_version: 1 },
    };
    assert_eq!(g.plan(&auto), Err(CommandError::AlreadyMerged));
    assert!(
        g.plan(&Command::RevertMerges {
            merges: vec![merge(1)]
        })
        .is_ok()
    );
    log.push(EventPayload::MergeReverted {
        merges: vec![merge(1)],
    });
    assert_eq!(log.graph().plan(&auto), Err(CommandError::MergeRejected));
    log.push(EventPayload::EntityTombstoned {
        entity: entity(0),
        provenance: user(),
    });
    let g = log.graph();
    assert_eq!(
        g.plan(&Command::Restore { entity: entity(0) }),
        Ok(vec![EventPayload::EntityRestored { entity: entity(0) }])
    );
    assert_eq!(
        g.plan(&Command::Tombstone {
            entity: entity(0),
            provenance: user(),
        }),
        Err(CommandError::UnknownEntity)
    );
}

// ---------------------------------------------------------------------------------------------
// identity resolution (U3)
// ---------------------------------------------------------------------------------------------

fn two_people(setup: impl FnOnce(&mut Log)) -> Graph {
    let mut log = Log::new();
    log.push(assert_entity(0, EntityKind::Person, github("u-1")));
    log.push(assert_entity(1, EntityKind::Person, github("u-2")));
    setup(&mut log);
    log.graph()
}

fn outcome(g: &Graph, policy: &MatchPolicy) -> MatchOutcome {
    score(
        &g.entity(entity(0)).unwrap(),
        &g.entity(entity(1)).unwrap(),
        policy,
    )
}

#[test]
fn name_only_match_never_auto_merges() {
    let g = two_people(|log| {
        log.push(set_prop(
            0,
            PropertyKey::Name,
            Some(text("Ada Lovelace")),
            user(),
        ));
        log.push(set_prop(
            1,
            PropertyKey::Name,
            Some(text("ada  lovelace.")),
            user(),
        ));
    });
    let mut policy = MatchPolicy::default();
    policy.weights.name_similarity = 1_000;
    policy.auto_threshold = ontology_core::Confidence::new(1).unwrap();
    assert!(matches!(outcome(&g, &policy), MatchOutcome::Suggest(_)));
}

/// Two people asserted by the user (no source ids, so `SameSourceId` is not applicable).
fn two_users(setup: impl FnOnce(&mut Log)) -> Graph {
    let mut log = Log::new();
    log.push(assert_entity(0, EntityKind::Person, user()));
    log.push(assert_entity(1, EntityKind::Person, user()));
    setup(&mut log);
    log.graph()
}

fn evidence_of(outcome: &MatchOutcome) -> &ontology_core::MatchEvidence {
    match outcome {
        MatchOutcome::AutoMerge(e) | MatchOutcome::Suggest(e) => e,
        MatchOutcome::NoMatch => panic!("expected evidence, got NoMatch"),
    }
}

fn applicable(e: &ontology_core::MatchEvidence) -> Vec<(Feature, bool)> {
    e.features
        .iter()
        .map(|f| (f.feature, f.applicable))
        .collect()
}

// REVIEW-HP-022 §4 Q1 examples with the default weights 6/6/1/3. Name pairs chosen so the integer
// Jaro-Winkler is exactly 9,000 / 3,000 / 9,500 basis points (see identity::jaro_winkler_bp).

#[test]
fn m1_email_only_scores_10000_and_auto_merges() {
    let g = two_users(|log| {
        for n in [0, 1] {
            log.push(set_prop(
                n,
                PropertyKey::Email,
                Some(email("ada@gmail.com")),
                user(),
            ));
        }
    });
    let out = outcome(&g, &MatchPolicy::default());
    assert!(matches!(out, MatchOutcome::AutoMerge(_)), "{out:?}");
    let e = evidence_of(&out);
    assert_eq!(e.total.basis_points(), 10_000);
    assert_eq!(
        applicable(e),
        vec![
            (Feature::EmailExact, true),
            (Feature::EmailDomain, false), // public domain only
            (Feature::NameSimilarity, false),
            (Feature::SameSourceId, false),
        ]
    );
}

#[test]
fn m1_email_name_090_company_domain_scores_9700_and_auto_merges() {
    assert_eq!(
        ontology_core::identity::jaro_winkler_bp("facb", "fhacib"),
        9_000
    );
    let g = two_users(|log| {
        for n in [0, 1] {
            log.push(set_prop(
                n,
                PropertyKey::Email,
                Some(email("ada@corp.io")),
                user(),
            ));
        }
        log.push(set_prop(0, PropertyKey::Name, Some(text("facb")), user()));
        log.push(set_prop(1, PropertyKey::Name, Some(text("fhacib")), user()));
    });
    let out = outcome(&g, &MatchPolicy::default());
    assert!(matches!(out, MatchOutcome::AutoMerge(_)), "{out:?}");
    // (10000·6 + 10000·1 + 9000·3) / 10 = 9700
    assert_eq!(evidence_of(&out).total.basis_points(), 9_700);
}

#[test]
fn m1_shared_mailbox_email_name_030_scores_7900_and_suggests() {
    assert_eq!(
        ontology_core::identity::jaro_winkler_bp("abcdefghij", "baklmnopqr"),
        3_000
    );
    let g = two_users(|log| {
        for n in [0, 1] {
            log.push(set_prop(
                n,
                PropertyKey::Email,
                Some(email("team@corp.io")),
                user(),
            ));
        }
        log.push(set_prop(
            0,
            PropertyKey::Name,
            Some(text("abcdefghij")),
            user(),
        ));
        log.push(set_prop(
            1,
            PropertyKey::Name,
            Some(text("baklmnopqr")),
            user(),
        ));
    });
    let out = outcome(&g, &MatchPolicy::default());
    assert!(matches!(out, MatchOutcome::Suggest(_)), "{out:?}");
    // (10000·6 + 10000·1 + 3000·3) / 10 = 7900
    assert_eq!(evidence_of(&out).total.basis_points(), 7_900);
}

#[test]
fn m1_name_only_095_suggests_without_strong_identifier() {
    assert_eq!(
        ontology_core::identity::jaro_winkler_bp("abcdefgh", "abcdefgx"),
        9_500
    );
    let g = two_users(|log| {
        log.push(set_prop(
            0,
            PropertyKey::Name,
            Some(text("abcdefgh")),
            user(),
        ));
        log.push(set_prop(
            1,
            PropertyKey::Name,
            Some(text("abcdefgx")),
            user(),
        ));
    });
    let out = outcome(&g, &MatchPolicy::default());
    assert!(matches!(out, MatchOutcome::Suggest(_)), "{out:?}");
    assert_eq!(evidence_of(&out).total.basis_points(), 9_500);
}

#[test]
fn m1_no_applicable_feature_is_no_match() {
    let g = two_users(|_| {});
    assert_eq!(outcome(&g, &MatchPolicy::default()), MatchOutcome::NoMatch);
    // Only one side has an email: still nothing comparable.
    let g = two_users(|log| {
        log.push(set_prop(
            0,
            PropertyKey::Email,
            Some(email("ada@corp.io")),
            user(),
        ));
    });
    assert_eq!(outcome(&g, &MatchPolicy::default()), MatchOutcome::NoMatch);
}

#[test]
fn m1_same_provider_without_same_source_id_counts_as_mismatch() {
    // Both from GitHub with different records: SameSourceId applicable, score 0.
    // Email exact: (10000·6 + 0·6) / 12 = 5000 → below the suggestion threshold.
    let g = two_people(|log| {
        for n in [0, 1] {
            log.push(set_prop(
                n,
                PropertyKey::Email,
                Some(email("ada@gmail.com")),
                user(),
            ));
        }
    });
    let policy = MatchPolicy {
        suggest_threshold: ontology_core::Confidence::ZERO,
        ..MatchPolicy::default()
    };
    let out = outcome(&g, &policy);
    let e = evidence_of(&out);
    assert_eq!(e.total.basis_points(), 5_000);
    assert!(e.features.iter().any(|f| f.feature == Feature::SameSourceId
        && f.applicable
        && f.score.basis_points() == 0));
    assert_eq!(outcome(&g, &MatchPolicy::default()), MatchOutcome::NoMatch);
}

#[test]
fn m1_evidence_without_applicable_field_reads_as_applicable() {
    let legacy = r#"{"feature":"email_exact","score":10000,"weight":6}"#;
    let f: ontology_core::identity::FeatureScore = serde_json::from_str(legacy).unwrap();
    assert!(f.applicable);
}

#[test]
fn public_domain_scores_zero_and_rejected_pair_is_never_matched() {
    let policy = MatchPolicy::default();
    let shared_domain = |domain: &str| {
        let domain = domain.to_owned();
        two_people(move |log| {
            log.push(set_prop(
                0,
                PropertyKey::Email,
                Some(email(&format!("a@{domain}"))),
                user(),
            ));
            log.push(set_prop(
                1,
                PropertyKey::Email,
                Some(email(&format!("b@{domain}"))),
                user(),
            ));
        })
    };
    let domain_score = |g: &Graph| {
        let e = match score(
            &g.entity(entity(0)).unwrap(),
            &g.entity(entity(1)).unwrap(),
            &MatchPolicy {
                suggest_threshold: ontology_core::Confidence::ZERO,
                ..policy.clone()
            },
        ) {
            MatchOutcome::Suggest(e) => e,
            other => panic!("{other:?}"),
        };
        let f = e
            .features
            .iter()
            .find(|f| f.feature == Feature::EmailDomain)
            .unwrap();
        (f.applicable, f.score.basis_points())
    };
    assert_eq!(domain_score(&shared_domain("gmail.com")), (false, 0));
    assert_eq!(domain_score(&shared_domain("corp.io")), (true, 10_000));

    let g = two_people(|log| {
        for n in [0, 1] {
            log.push(set_prop(
                n,
                PropertyKey::Email,
                Some(email("ada@corp.io")),
                user(),
            ));
            log.push(set_prop(n, PropertyKey::Name, Some(text("Ada")), user()));
        }
        log.push(assert_entity(1, EntityKind::Person, github("u-1")));
        log.push(EventPayload::MergeRejected {
            a: entity(0),
            b: entity(1),
        });
    });
    assert_eq!(outcome(&g, &policy), MatchOutcome::NoMatch);
}

#[test]
fn different_kinds_never_auto_merge() {
    let mut log = Log::new();
    log.push(assert_entity(0, EntityKind::Person, github("u-1")));
    log.push(assert_entity(1, EntityKind::Organization, github("u-1")));
    for n in [0, 1] {
        log.push(set_prop(
            n,
            PropertyKey::Email,
            Some(email("ada@corp.io")),
            user(),
        ));
        log.push(set_prop(n, PropertyKey::Name, Some(text("Ada")), user()));
    }
    let g = log.graph();
    assert!(matches!(
        outcome(&g, &MatchPolicy::default()),
        MatchOutcome::Suggest(_)
    ));
}

#[test]
fn m2_rejection_disables_every_auto_edge_of_the_component() {
    // A–B rejected on one replica; another replica merges B–C (user) and C–A (auto).
    let mut log = Log::new();
    for n in [0, 1, 2] {
        log.push(assert_entity(n, EntityKind::Person, user()));
    }
    log.push(EventPayload::MergeRejected {
        a: entity(0),
        b: entity(1),
    });
    log.push(EventPayload::EntitiesMerged {
        merge: merge(0),
        a: entity(1),
        b: entity(2),
        evidence: evidence(),
        actor: MergeActor::User,
    });
    log.push(EventPayload::EntitiesMerged {
        merge: merge(1),
        a: entity(2),
        b: entity(0),
        evidence: evidence(),
        actor: MergeActor::Auto { policy_version: 1 },
    });
    let g = log.graph();
    assert_ne!(
        g.canonical(entity(0)),
        g.canonical(entity(1)),
        "rejection must hold"
    );
    assert_eq!(g.canonical(entity(2)), entity(1), "the user edge stays");
    assert!(!g.is_merge_active(merge(1)));
    assert!(g.is_merge_active(merge(0)));
    assert!(
        g.diagnostics()
            .contains(&Diagnostic::AutoMergeRejected { merge: merge(1) })
    );
    // An explicit user merge of the rejected pair wins over the rejection.
    log.push(EventPayload::EntitiesMerged {
        merge: merge(2),
        a: entity(0),
        b: entity(1),
        evidence: evidence(),
        actor: MergeActor::User,
    });
    let g = log.graph();
    assert_eq!(g.canonical(entity(1)), entity(0));
    assert!(
        g.is_merge_active(merge(1)),
        "the rejection is overridden, the auto edge is back"
    );
}

#[test]
fn m2_auto_edges_outside_the_tainted_component_stay_active() {
    let mut log = Log::new();
    for n in 0..5 {
        log.push(assert_entity(n, EntityKind::Person, user()));
    }
    log.push(EventPayload::MergeRejected {
        a: entity(0),
        b: entity(1),
    });
    for (m, a, b) in [(0, 0, 2), (1, 2, 1), (2, 3, 4)] {
        log.push(EventPayload::EntitiesMerged {
            merge: merge(m),
            a: entity(a),
            b: entity(b),
            evidence: evidence(),
            actor: MergeActor::Auto { policy_version: 1 },
        });
    }
    let g = log.graph();
    assert!(!g.is_merge_active(merge(0)) && !g.is_merge_active(merge(1)));
    assert!(g.is_merge_active(merge(2)));
    assert_eq!(g.canonical(entity(4)), entity(3));
    assert_eq!(g.canonical(entity(2)), entity(2));
}
