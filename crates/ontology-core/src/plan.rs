//! Event → register operations for the server write path (AP-003 appendix A, HP-033 ③).
//!
//! Workers must not load a user's whole [`crate::Graph`] (128 MB per isolate, REVIEW-HP-022 Q3).
//! Instead every event becomes a small list of [`RegisterOp`]s that PostgreSQL applies with
//! monotone, commutative SQL (LWW = only a larger [`OrderKey`] overwrites, sets = insert only), so
//! concurrent application in any order gives the same state as the in-memory fold.
//!
//! `plan` is a pure function with exactly the acceptance rules of [`crate::Graph::apply`]. The
//! canonical payload JSON and its hash are produced by the adapter (serde_json is not a normal
//! dependency of this crate, AC-O-03); [`EventRow`] carries everything else for the `events` row.

use crate::event::{Event, EventPayload, FactRef, MergeActor, OrderKey};
use crate::graph::{ApplyError, validate_event};
use crate::identity::MatchEvidence;
use crate::{
    EntityId, EntityKind, EventId, Hlc, MergeId, OwnerId, PropertyKey, PropertyValue, Provenance,
    RelationId, RelationKind, ReplicaId, SourceKind, SuppressionId,
};

/// Columns of the `events` row (appendix A §3) except `payload` and `content_hash`, which the
/// adapter derives from the canonical serde JSON of [`Event::payload`].
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct EventRow {
    /// Owner (`user_id`).
    pub owner: OwnerId,
    /// Event id.
    pub id: EventId,
    /// Replica.
    pub replica: ReplicaId,
    /// HLC (`bigint`; always < 2^63).
    pub hlc: Hlc,
    /// Schema version.
    pub schema_version: u16,
    /// Payload type tag — the serde `type` of the payload (e.g. `"property_set"`).
    pub type_tag: &'static str,
}

/// Entity channel state (LWW between assertion and deletion at the source).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ChannelState {
    /// Asserted with this kind.
    Asserted {
        /// Kind.
        kind: EntityKind,
    },
    /// Deleted at the source.
    Tombstoned,
}

/// One register update (appendix A §2). Every variant except [`RegisterOp::RefreshCanonical`] is
/// idempotent, commutative and monotone.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum RegisterOp {
    /// `entity_channel` LWW (and `entity_kind_last` LWW when asserted).
    EntityChannel {
        /// Entity.
        entity: EntityId,
        /// Channel.
        channel: SourceKind,
        /// Order key.
        ok: OrderKey,
        /// Asserted / tombstoned.
        state: ChannelState,
        /// Origin.
        provenance: Provenance,
    },
    /// `user_tombstone` set insert.
    UserTombstone {
        /// Entity.
        entity: EntityId,
        /// Order key.
        ok: OrderKey,
    },
    /// `user_restore` max register.
    UserRestore {
        /// Entity.
        entity: EntityId,
        /// Order key.
        ok: OrderKey,
    },
    /// `property_register` LWW (`value = None` clears the channel).
    Property {
        /// Entity.
        entity: EntityId,
        /// Key.
        key: PropertyKey,
        /// Channel.
        channel: SourceKind,
        /// Order key.
        ok: OrderKey,
        /// Value.
        value: Option<PropertyValue>,
        /// Origin.
        provenance: Provenance,
    },
    /// `relation_add` (LWW per relation id).
    RelationAdd {
        /// Tag.
        relation: RelationId,
        /// Source.
        src: EntityId,
        /// Destination.
        dst: EntityId,
        /// Kind.
        kind: RelationKind,
        /// Order key.
        ok: OrderKey,
        /// Origin.
        provenance: Provenance,
    },
    /// `relation_removed` set insert.
    RelationRemove {
        /// Tag.
        relation: RelationId,
    },
    /// `merge_edge` (LWW per merge id).
    MergeAdd {
        /// Edge.
        merge: MergeId,
        /// One end.
        a: EntityId,
        /// Other end.
        b: EntityId,
        /// Creator.
        actor: MergeActor,
        /// Evidence.
        evidence: MatchEvidence,
        /// Order key.
        ok: OrderKey,
    },
    /// `merge_reverted` set insert.
    MergeRevert {
        /// Edge.
        merge: MergeId,
    },
    /// `merge_rejected` set insert, normalized `a < b`.
    MergeReject {
        /// Smaller id.
        a: EntityId,
        /// Larger id.
        b: EntityId,
    },
    /// `suppression` (LWW per suppression id), with the indexable `target_key`.
    SuppressionAdd {
        /// Suppression.
        suppression: SuppressionId,
        /// Fact.
        target: FactRef,
        /// [`target_key`] of the fact.
        target_key: String,
        /// Order key.
        ok: OrderKey,
    },
    /// `suppression_lifted` set insert.
    SuppressionLift {
        /// Suppression.
        suppression: SuppressionId,
    },
    /// Recompute merge representatives under the user's advisory lock (the only non-monotone
    /// step). Emitted once, last, when the plan touches merges.
    RefreshCanonical,
}

/// Register-update plan of one event.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Plan {
    /// `events` row.
    pub event: EventRow,
    /// Operations, in order (`RefreshCanonical` last if present).
    pub ops: Vec<RegisterOp>,
}

/// Channel text used in PostgreSQL: `user` / `p:<provider_id>` / `derived`.
#[must_use]
pub fn channel_text(channel: &SourceKind) -> String {
    match channel {
        SourceKind::UserInput => "user".to_owned(),
        SourceKind::Provider(p) => format!("p:{}", p.as_str()),
        SourceKind::Derived => "derived".to_owned(),
    }
}

/// Canonical string of a fact for the suppression index: `p|<entity>|<key>|<channel>`,
/// `r|<src>|<dst>|<kind>` or `k|<entity>` (appendix A §3). Ids are canonical hyphenated UUIDs and
/// names are wire names, so the key is unambiguous (`|` cannot occur in any part).
#[must_use]
pub fn target_key(fact: &FactRef) -> String {
    match fact {
        FactRef::Property {
            entity,
            key,
            source,
        } => format!("p|{entity}|{}|{}", key.as_str(), channel_text(source)),
        FactRef::Relation { src, dst, kind } => format!("r|{src}|{dst}|{}", kind.as_str()),
        FactRef::Kind { entity } => format!("k|{entity}"),
    }
}

/// Serde `type` tag of a payload.
#[must_use]
pub const fn type_tag(payload: &EventPayload) -> &'static str {
    match payload {
        EventPayload::EntityAsserted { .. } => "entity_asserted",
        EventPayload::PropertySet { .. } => "property_set",
        EventPayload::RelationAdded { .. } => "relation_added",
        EventPayload::RelationRemoved { .. } => "relation_removed",
        EventPayload::EntitiesMerged { .. } => "entities_merged",
        EventPayload::MergeReverted { .. } => "merge_reverted",
        EventPayload::MergeRejected { .. } => "merge_rejected",
        EventPayload::EntityTombstoned { .. } => "entity_tombstoned",
        EventPayload::EntityRestored { .. } => "entity_restored",
        EventPayload::FactSuppressed { .. } => "fact_suppressed",
        EventPayload::SuppressionLifted { .. } => "suppression_lifted",
        EventPayload::Opaque { .. } => "opaque",
    }
}

/// Plans the register updates of `event` for a graph owned by `owner` (appendix A §2.1).
///
/// # Errors
/// The same [`ApplyError`]s as [`crate::Graph::apply`] for the same event and owner
/// (`ConflictingDuplicate` is detected by the `events` primary key instead).
pub fn plan(owner: OwnerId, event: &Event) -> Result<Plan, ApplyError> {
    validate_event(owner, event)?;
    let ok = event.order_key();
    let mut ops = Vec::new();
    let mut touches_merges = false;
    match &event.payload {
        EventPayload::EntityAsserted {
            entity,
            kind,
            provenance,
        } => ops.push(RegisterOp::EntityChannel {
            entity: *entity,
            channel: provenance.source().clone(),
            ok,
            state: ChannelState::Asserted { kind: *kind },
            provenance: provenance.clone(),
        }),
        EventPayload::EntityTombstoned { entity, provenance } => {
            if *provenance.source() == SourceKind::UserInput {
                ops.push(RegisterOp::UserTombstone {
                    entity: *entity,
                    ok,
                });
            } else {
                ops.push(RegisterOp::EntityChannel {
                    entity: *entity,
                    channel: provenance.source().clone(),
                    ok,
                    state: ChannelState::Tombstoned,
                    provenance: provenance.clone(),
                });
            }
        }
        EventPayload::EntityRestored { entity } => ops.push(RegisterOp::UserRestore {
            entity: *entity,
            ok,
        }),
        EventPayload::PropertySet {
            entity,
            key,
            value,
            provenance,
        } => ops.push(RegisterOp::Property {
            entity: *entity,
            key: *key,
            channel: provenance.source().clone(),
            ok,
            value: value.clone(),
            provenance: provenance.clone(),
        }),
        EventPayload::RelationAdded {
            relation,
            src,
            dst,
            kind,
            provenance,
        } => ops.push(RegisterOp::RelationAdd {
            relation: *relation,
            src: *src,
            dst: *dst,
            kind: *kind,
            ok,
            provenance: provenance.clone(),
        }),
        EventPayload::RelationRemoved { relations } => {
            ops.extend(
                relations
                    .iter()
                    .map(|r| RegisterOp::RelationRemove { relation: *r }),
            );
        }
        EventPayload::EntitiesMerged {
            merge,
            a,
            b,
            evidence,
            actor,
        } => {
            touches_merges = true;
            ops.push(RegisterOp::MergeAdd {
                merge: *merge,
                a: *a,
                b: *b,
                actor: *actor,
                evidence: evidence.clone(),
                ok,
            });
        }
        EventPayload::MergeReverted { merges } => {
            touches_merges = !merges.is_empty();
            ops.extend(merges.iter().map(|m| RegisterOp::MergeRevert { merge: *m }));
        }
        EventPayload::MergeRejected { a, b } => {
            touches_merges = true;
            let (a, b) = if a < b { (*a, *b) } else { (*b, *a) };
            ops.push(RegisterOp::MergeReject { a, b });
        }
        EventPayload::FactSuppressed {
            target,
            suppression,
        } => ops.push(RegisterOp::SuppressionAdd {
            suppression: *suppression,
            target: target.clone(),
            target_key: target_key(target),
            ok,
        }),
        EventPayload::SuppressionLifted { suppressions } => {
            ops.extend(
                suppressions
                    .iter()
                    .map(|s| RegisterOp::SuppressionLift { suppression: *s }),
            );
        }
        EventPayload::Opaque { .. } => {}
    }
    if touches_merges {
        ops.push(RegisterOp::RefreshCanonical);
    }
    Ok(Plan {
        event: EventRow {
            owner: event.owner,
            id: event.id,
            replica: event.replica,
            hlc: event.hlc,
            schema_version: event.schema_version,
            type_tag: type_tag(&event.payload),
        },
        ops,
    })
}
