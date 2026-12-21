//! Platform-agnostic domain types shared by every service (and, later, the desktop core).
//!
//! Rules (AP-002 §1.3, ADR-0011 §5): no I/O, no async runtime, no web framework. Allowed external
//! crates: serde, thiserror, uuid, tracing (facade) — enforced by scripts/check-domain-deps.sh.
//! Cloudflare/AWS specifics live in adapters that implement `ports` traits.

mod id;
mod provenance;
mod scope;
mod text;
mod time;

pub use id::{EntityId, IdParseError, UserId};
pub use provenance::{MAX_SCOPE_BYTES, MAX_SOURCE_ID_BYTES, Provenance, SourceKind};
pub use scope::UserScope;
pub use text::{BoundedText, Confidence, MAX_TEXT_BYTES, ProviderId, ValueError};
pub use time::Timestamp;

/// Support items for [`define_id!`]. Not part of the public API.
#[doc(hidden)]
pub mod __private {
    pub use crate::id::parse_canonical;
    pub use serde;
    pub use uuid::Uuid;
}
