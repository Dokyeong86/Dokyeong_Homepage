//! Provenance: where a piece of Ontology data came from (AP-002 §3.1 "Provenance 필수",
//! AP-003 §2.4).

use serde::{Deserialize, Serialize};

use crate::{BoundedText, Confidence, ProviderId, Timestamp, UserId, UserScope};

/// Byte limit of a source-system record id (AP-003 §2.4).
pub const MAX_SOURCE_ID_BYTES: usize = 512;
/// Byte limit of the OAuth scope string recorded at fetch time (AP-003 §2.4).
pub const MAX_SCOPE_BYTES: usize = 256;

/// Origin system of a record. Also the "channel" of an Ontology property register (AP-003 §3.5).
#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[serde(tag = "type", content = "provider", rename_all = "snake_case")]
pub enum SourceKind {
    /// Entered directly by the user in this product.
    UserInput,
    /// Imported from a connected third-party provider (e.g. `github`, `google-calendar`).
    Provider(ProviderId),
    /// Derived by the system from other records (e.g. entity resolution).
    Derived,
}

/// Provenance of a record. Always carries its owning tenant so it cannot be detached from the
/// `userId` scope (SEC-20).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Provenance {
    owner: UserId,
    source: SourceKind,
    /// Identifier of the record in the source system, if any. Treated as opaque data.
    source_id: Option<BoundedText<MAX_SOURCE_ID_BYTES>>,
    fetched_at: Timestamp,
    /// OAuth scope the data was fetched with (same string the consent screen shows, SEC-22).
    scope: Option<BoundedText<MAX_SCOPE_BYTES>>,
    confidence: Confidence,
    /// Version of the connector transform that produced the record (ADR-0003 §3.2).
    transform_version: u16,
}

impl Provenance {
    /// Creates a provenance record with `confidence = 10000`, no scope and transform version 0.
    /// Use the `with_*` methods for the other fields.
    #[must_use]
    pub fn new(
        owner: UserId,
        source: SourceKind,
        source_id: Option<BoundedText<MAX_SOURCE_ID_BYTES>>,
        fetched_at: Timestamp,
    ) -> Self {
        Self {
            owner,
            source,
            source_id,
            fetched_at,
            scope: None,
            confidence: Confidence::CERTAIN,
            transform_version: 0,
        }
    }

    /// Sets the OAuth scope.
    #[must_use]
    pub fn with_scope(mut self, scope: BoundedText<MAX_SCOPE_BYTES>) -> Self {
        self.scope = Some(scope);
        self
    }

    /// Sets the confidence.
    #[must_use]
    pub const fn with_confidence(mut self, confidence: Confidence) -> Self {
        self.confidence = confidence;
        self
    }

    /// Sets the connector transform version.
    #[must_use]
    pub const fn with_transform_version(mut self, version: u16) -> Self {
        self.transform_version = version;
        self
    }

    /// Owning tenant.
    #[must_use]
    pub const fn owner(&self) -> UserId {
        self.owner
    }

    /// Origin system.
    #[must_use]
    pub const fn source(&self) -> &SourceKind {
        &self.source
    }

    /// Source-system identifier, if any.
    #[must_use]
    pub fn source_id(&self) -> Option<&str> {
        self.source_id.as_ref().map(BoundedText::as_str)
    }

    /// When the data was fetched/observed.
    #[must_use]
    pub const fn fetched_at(&self) -> Timestamp {
        self.fetched_at
    }

    /// OAuth scope at fetch time, if recorded.
    #[must_use]
    pub fn scope(&self) -> Option<&str> {
        self.scope.as_ref().map(BoundedText::as_str)
    }

    /// Confidence.
    #[must_use]
    pub const fn confidence(&self) -> Confidence {
        self.confidence
    }

    /// Connector transform version.
    #[must_use]
    pub const fn transform_version(&self) -> u16 {
        self.transform_version
    }

    /// True only when the record belongs to `user`.
    #[must_use]
    pub fn is_owned_by(&self, user: UserId) -> bool {
        self.owner == user
    }

    /// Tenant-scope guard: true only when the record belongs to the scope's user.
    #[must_use]
    pub fn is_visible_in(&self, scope: &UserScope) -> bool {
        self.is_owned_by(scope.user_id())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn user(n: u8) -> UserId {
        UserId::from_bytes([n; 16])
    }

    fn github() -> SourceKind {
        SourceKind::Provider(ProviderId::new("github").expect("valid"))
    }

    #[test]
    fn keeps_owner_and_source() {
        let p = Provenance::new(
            user(1),
            github(),
            Some(BoundedText::new("issue/42").expect("valid")),
            Timestamp::from_unix_millis(1_700_000_000_000),
        );
        assert_eq!(p.owner(), user(1));
        assert_eq!(p.source(), &github());
        assert_eq!(p.source_id(), Some("issue/42"));
        assert_eq!(p.fetched_at().unix_millis(), 1_700_000_000_000);
    }

    #[test]
    fn ownership_check_is_tenant_scoped() {
        let p = Provenance::new(
            user(1),
            SourceKind::UserInput,
            None,
            Timestamp::from_unix_millis(0),
        );
        assert!(p.is_owned_by(user(1)));
        assert!(!p.is_owned_by(user(2)));
        assert!(p.is_visible_in(&UserScope::new(user(1))));
        assert!(!p.is_visible_in(&UserScope::new(user(2))));
    }

    #[test]
    fn new_fields_default_and_builders() {
        let p = Provenance::new(user(1), github(), None, Timestamp::from_unix_millis(5));
        assert_eq!(p.scope(), None);
        assert_eq!(p.confidence(), Confidence::CERTAIN);
        assert_eq!(p.transform_version(), 0);
        let p = p
            .with_scope(BoundedText::new("repo:read").expect("valid"))
            .with_confidence(Confidence::new(7_500).expect("valid"))
            .with_transform_version(3);
        assert_eq!(p.scope(), Some("repo:read"));
        assert_eq!(p.confidence().basis_points(), 7_500);
        assert_eq!(p.transform_version(), 3);
    }

    #[test]
    fn source_id_and_scope_limits() {
        let long = "x".repeat(MAX_SOURCE_ID_BYTES + 1);
        assert!(BoundedText::<MAX_SOURCE_ID_BYTES>::new(long).is_err());
        let long = "x".repeat(MAX_SCOPE_BYTES + 1);
        assert!(BoundedText::<MAX_SCOPE_BYTES>::new(long).is_err());
    }

    #[test]
    fn serde_round_trip() {
        let p = Provenance::new(
            user(1),
            github(),
            Some(BoundedText::new("issue/42").expect("valid")),
            Timestamp::from_unix_millis(9),
        )
        .with_confidence(Confidence::new(9_000).expect("valid"));
        let json = serde_json::to_string(&p).expect("serialize");
        assert!(
            json.contains(r#""source":{"type":"provider","provider":"github"}"#),
            "{json}"
        );
        let back: Provenance = serde_json::from_str(&json).expect("deserialize");
        assert_eq!(back, p);
        let user_input = serde_json::to_string(&SourceKind::UserInput).expect("serialize");
        assert_eq!(user_input, r#"{"type":"user_input"}"#);
    }
}
