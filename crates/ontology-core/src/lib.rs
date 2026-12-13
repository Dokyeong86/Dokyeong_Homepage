//! Personal Ontology core (AP-003, ADR-0012 — Proposed).
//!
//! A pure crate shared by server, desktop and browser (native + `wasm32-unknown-unknown`):
//! no I/O, no async runtime, no clock reads, no randomness. Time (`now_ms`) and ids come from
//! ports implemented by adapters and are passed in as values.
//!
//! - [`Event`]s carry a mandatory owner, a [`Hlc`] and a payload ([`EventPayload`]).
//! - [`Graph::apply`] folds events; the observable state is a function of the event **set**
//!   (order- and duplicate-independent), using LWW registers, OR-Sets and merge-edge components.
//! - [`Graph::plan`] validates a [`Command`] strictly before events are created.
//! - [`identity::score`] scores a candidate pair and records the evidence.
//!
//! Tenant isolation (SEC-20): a [`Graph`] holds exactly one [`OwnerId`]; events of another owner
//! are rejected and no public function takes two owners or two graphs.

mod command;
mod event;
mod graph;
mod hlc;
pub mod identity;
mod ids;
mod kind;
pub mod plan;
pub mod registers;
mod value;

pub use command::{Command, CommandError};
pub use domain_core::{Confidence, Provenance, ProviderId, SourceKind};
pub use event::{CURRENT_SCHEMA_VERSION, Event, EventPayload, FactRef, MergeActor, OrderKey};
pub use graph::{
    Applied, ApplyError, Depth, Diagnostic, Direction, EntityView, Fact, Graph, Neighbor,
    ResolvedProperty,
};
pub use hlc::{ClockError, DEFAULT_MAX_DRIFT_MS, Hlc, MAX_PHYSICAL_MS};
pub use identity::{MatchEvidence, MatchOutcome, MatchPolicy};
pub use ids::{
    EntityId, EventId, IdParseError, MergeId, OwnerId, RelationId, ReplicaId, SuppressionId,
};
pub use kind::{EntityKind, RelationKind};
pub use plan::{ChannelState, EventRow, Plan, RegisterOp, plan};
pub use registers::{Canonical, RegisterState, resolve_canonical};
pub use value::{
    BoundedText, EmailAddress, MAX_TEXT_BYTES, PropertyKey, PropertyValue, Timestamp, UrlText,
    ValueError,
};
