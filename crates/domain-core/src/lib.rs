//! Platform-agnostic domain types shared by every service (and, later, the desktop core).
//!
//! Rules (AP-002 §1.3, ADR-0011 §5): no I/O, no async runtime, no web framework. Allowed external
//! crates: serde, thiserror, uuid, tracing (facade) — enforced by scripts/check-domain-deps.sh.
//! Cloudflare/AWS specifics live in adapters that implement `ports` traits.

mod id;
mod provenance;
mod scope;
mod time;

pub use id::{EntityId, IdParseError, UserId};
pub use provenance::{Provenance, SourceKind};
pub use scope::UserScope;
pub use time::Timestamp;
