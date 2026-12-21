//! Change records (AP-003 §3.1, §3.2).

use serde::{Deserialize, Serialize};

use crate::identity::MatchEvidence;
use crate::{
    BoundedText, EntityId, EntityKind, EventId, Hlc, MergeId, OwnerId, PropertyKey, PropertyValue,
    Provenance, RelationId, RelationKind, ReplicaId, SourceKind, SuppressionId,
};

/// Schema version written by this crate.
pub const CURRENT_SCHEMA_VERSION: u16 = 1;

/// Event envelope. `owner` is mandatory on every event (SEC-20, AP-003 §6 T1).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Event {
    /// Idempotency key.
    pub id: EventId,
    /// Owning tenant.
    pub owner: OwnerId,
    /// Replica that created the event.
    pub replica: ReplicaId,
    /// Causal timestamp.
    pub hlc: Hlc,
    /// Payload schema version (currently [`CURRENT_SCHEMA_VERSION`]).
    pub schema_version: u16,
    /// Change.
    pub payload: EventPayload,
}

impl Event {
    /// Event with the current schema version.
    #[must_use]
    pub const fn new(
        id: EventId,
        owner: OwnerId,
        replica: ReplicaId,
        hlc: Hlc,
        payload: EventPayload,
    ) -> Self {
        Self {
            id,
            owner,
            replica,
            hlc,
            schema_version: CURRENT_SCHEMA_VERSION,
            payload,
        }
    }

    /// Total-order key used for every last-writer-wins comparison.
    #[must_use]
    pub const fn order_key(&self) -> OrderKey {
        OrderKey {
            hlc: self.hlc,
            replica: self.replica,
            id: self.id,
        }
    }
}

/// Total order `(hlc, replica, id)` (AP-003 §3.1). Ties are impossible for distinct events.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
pub struct OrderKey {
    /// Causal timestamp.
    pub hlc: Hlc,
    /// Creating replica.
    pub replica: ReplicaId,
    /// Event id.
    pub id: EventId,
}

impl OrderKey {
    /// Smallest key (range bounds).
    pub const MIN: Self = Self {
        hlc: Hlc::from_raw(0),
        replica: ReplicaId::from_bytes([0; 16]),
        id: EventId::from_bytes([0; 16]),
    };
    /// Largest key (range bounds).
    pub const MAX: Self = Self {
        hlc: Hlc::from_raw(u64::MAX),
        replica: ReplicaId::from_bytes([0xFF; 16]),
        id: EventId::from_bytes([0xFF; 16]),
    };
}

/// Who created a merge edge.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case", deny_unknown_fields)]
pub enum MergeActor {
    /// Identity resolution under the given policy version.
    Auto {
        /// `MatchPolicy::version` used.
        policy_version: u16,
    },
    /// The user.
    User,
}

/// Identity of a fact for suppression. Matches by content, so a connector re-adding the same
/// fact under a new id is still hidden (AP-003 §3.2).
#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case", deny_unknown_fields)]
pub enum FactRef {
    /// A property value from one channel.
    Property {
        /// Entity the value is attached to (not the merge representative).
        entity: EntityId,
        /// Key.
        key: PropertyKey,
        /// Channel.
        source: SourceKind,
    },
    /// A relation between two entities.
    Relation {
        /// Source entity.
        src: EntityId,
        /// Destination entity.
        dst: EntityId,
        /// Kind.
        kind: RelationKind,
    },
    /// The kind assertion of an entity.
    Kind {
        /// Entity.
        entity: EntityId,
    },
}

/// Event payload (AP-003 §3.2).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case", deny_unknown_fields)]
pub enum EventPayload {
    /// The entity exists with this kind (from this source).
    EntityAsserted {
        /// Entity.
        entity: EntityId,
        /// Kind.
        kind: EntityKind,
        /// Origin.
        provenance: Provenance,
    },
    /// Sets (`Some`) or clears (`None`) the value of `key` in the provenance's channel.
    PropertySet {
        /// Entity.
        entity: EntityId,
        /// Key.
        key: PropertyKey,
        /// Value; `None` removes the channel's value.
        value: Option<PropertyValue>,
        /// Origin; its source is the channel.
        provenance: Provenance,
    },
    /// Adds a relation; `relation` is the OR-Set tag.
    RelationAdded {
        /// Tag.
        relation: RelationId,
        /// Source entity.
        src: EntityId,
        /// Destination entity.
        dst: EntityId,
        /// Kind.
        kind: RelationKind,
        /// Origin.
        provenance: Provenance,
    },
    /// Removes the observed relation tags (add-wins).
    RelationRemoved {
        /// Observed tags.
        relations: Vec<RelationId>,
    },
    /// Adds a merge edge.
    EntitiesMerged {
        /// Edge id.
        merge: MergeId,
        /// One end.
        a: EntityId,
        /// Other end.
        b: EntityId,
        /// Match evidence shown to the user.
        evidence: MatchEvidence,
        /// Creator.
        actor: MergeActor,
    },
    /// Removes merge edges.
    MergeReverted {
        /// Edges.
        merges: Vec<MergeId>,
    },
    /// The user says `a` and `b` are different: no automatic merge of this pair.
    MergeRejected {
        /// One entity.
        a: EntityId,
        /// Other entity.
        b: EntityId,
    },
    /// Deletion. A user deletion wins over provider re-assertions until restored.
    EntityTombstoned {
        /// Entity.
        entity: EntityId,
        /// Origin; `UserInput` = user deletion, otherwise "deleted at the source".
        provenance: Provenance,
    },
    /// Lifts the user deletions it has observed (those with a smaller order key).
    EntityRestored {
        /// Entity.
        entity: EntityId,
    },
    /// Hides a fact (user correction).
    FactSuppressed {
        /// Fact.
        target: FactRef,
        /// Suppression id (OR-Set tag).
        suppression: SuppressionId,
    },
    /// Lifts suppressions.
    SuppressionLifted {
        /// Suppressions.
        suppressions: Vec<SuppressionId>,
    },
    /// Event of a newer schema, kept and re-sent unchanged, ignored by the fold.
    Opaque {
        /// Original type tag.
        type_tag: BoundedText,
        /// Original schema version.
        schema_version: u16,
        /// Original bytes.
        bytes: Vec<u8>,
    },
}

impl EventPayload {
    /// Provenance carried by the payload, if any.
    #[must_use]
    pub const fn provenance(&self) -> Option<&Provenance> {
        match self {
            Self::EntityAsserted { provenance, .. }
            | Self::PropertySet { provenance, .. }
            | Self::RelationAdded { provenance, .. }
            | Self::EntityTombstoned { provenance, .. } => Some(provenance),
            _ => None,
        }
    }
}
