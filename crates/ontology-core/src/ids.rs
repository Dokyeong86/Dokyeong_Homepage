//! Identifiers (AP-003 §2.1). All are UUIDs (v7 expected, version bits not checked) in canonical
//! hyphenated form. Ordering carries no time meaning — causal order is always the [`crate::Hlc`].

pub use domain_core::{EntityId, IdParseError};

/// Tenant key. Same type as `domain_core::UserId` (one tenant type, SEC-20).
pub type OwnerId = domain_core::UserId;

domain_core::define_id!(
    /// Identifier of a relation; also its OR-Set tag (AP-003 §3.5).
    RelationId
);
domain_core::define_id!(
    /// Identifier of an event; the idempotency key.
    EventId
);
domain_core::define_id!(
    /// Identifier of a replica (device or server instance). Created once per device, never reused.
    ReplicaId
);
domain_core::define_id!(
    /// Identifier of a merge edge (AP-003 §3.5).
    MergeId
);
domain_core::define_id!(
    /// Identifier of a fact suppression (user correction, AP-003 §3.2).
    SuppressionId
);
