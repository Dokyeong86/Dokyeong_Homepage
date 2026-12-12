//! Tenant scope (ADR-0003 §3.3, SEC-20).

use crate::UserId;

/// Proof that the current operation runs on behalf of exactly one authenticated user.
///
/// Repository ports take a `&UserScope` instead of a bare `UserId`, so data access cannot be
/// written without a tenant scope. The constructor is crate-private on purpose: the only creation
/// path will be the authentication adapter (session/OIDC verification), defined in Phase 2.
/// Until then no code outside this crate can mint a scope.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct UserScope {
    user: UserId,
}

impl UserScope {
    /// Crate-private constructor. Phase 2 replaces this with the auth-adapter-only creation path.
    #[cfg_attr(
        not(test),
        expect(
            dead_code,
            reason = "creation path is defined with the auth adapter in Phase 2"
        )
    )]
    pub(crate) const fn new(user: UserId) -> Self {
        Self { user }
    }

    /// The user this scope is bound to.
    #[must_use]
    pub const fn user_id(&self) -> UserId {
        self.user
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn exposes_bound_user() {
        let user = UserId::from_bytes([1; 16]);
        assert_eq!(UserScope::new(user).user_id(), user);
    }
}
