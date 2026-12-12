//! Provenance: where a piece of Ontology data came from (AP-002 §3.1 "Provenance 필수").

use crate::{Timestamp, UserId, UserScope};

/// Origin system of a record.
#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub enum SourceKind {
    /// Entered directly by the user in this product.
    UserInput,
    /// Imported from a connected third-party provider (e.g. `"github"`, `"google-calendar"`).
    Provider(String),
    /// Derived by the system from other records (e.g. entity resolution).
    Derived,
}

/// Provenance of a record. Always carries its owning tenant so it cannot be detached from the
/// `userId` scope (SEC-20).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Provenance {
    owner: UserId,
    source: SourceKind,
    /// Identifier of the record in the source system, if any. Treated as opaque data.
    source_ref: Option<String>,
    observed_at: Timestamp,
}

impl Provenance {
    /// Creates a provenance record.
    #[must_use]
    pub fn new(
        owner: UserId,
        source: SourceKind,
        source_ref: Option<String>,
        observed_at: Timestamp,
    ) -> Self {
        Self {
            owner,
            source,
            source_ref,
            observed_at,
        }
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
    pub fn source_ref(&self) -> Option<&str> {
        self.source_ref.as_deref()
    }

    /// When the data was observed/fetched.
    #[must_use]
    pub const fn observed_at(&self) -> Timestamp {
        self.observed_at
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

    #[test]
    fn keeps_owner_and_source() {
        let p = Provenance::new(
            user(1),
            SourceKind::Provider("github".to_owned()),
            Some("issue/42".to_owned()),
            Timestamp::from_unix_millis(1_700_000_000_000),
        );
        assert_eq!(p.owner(), user(1));
        assert_eq!(p.source(), &SourceKind::Provider("github".to_owned()));
        assert_eq!(p.source_ref(), Some("issue/42"));
        assert_eq!(p.observed_at().unix_millis(), 1_700_000_000_000);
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
}
