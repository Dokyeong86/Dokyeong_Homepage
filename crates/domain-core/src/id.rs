//! Globally unique identifiers (UUID newtypes, canonical hyphenated text form).
//!
//! `UserId` and `EntityId` are distinct types so a user id can never be passed where an entity id
//! is expected (and vice versa) — the tenant key (`userId`, SEC-20) is type-checked. Generating new
//! ids (UUIDv7) is an adapter concern behind a port; the domain only parses and formats them.

use std::fmt;
use std::str::FromStr;

use uuid::Uuid;

/// Error returned when an identifier is not a canonical hyphenated UUID (8-4-4-4-12 hex).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct IdParseError;

impl fmt::Display for IdParseError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("identifier must be a hyphenated UUID (8-4-4-4-12)")
    }
}

impl std::error::Error for IdParseError {}

/// Only the canonical hyphenated form is accepted at boundaries (no braces/urn/simple forms).
fn parse_canonical(input: &str) -> Result<Uuid, IdParseError> {
    if input.len() != 36 {
        return Err(IdParseError);
    }
    Uuid::try_parse(input).map_err(|_| IdParseError)
}

macro_rules! id_type {
    ($(#[$meta:meta])* $name:ident) => {
        $(#[$meta])*
        #[derive(Clone, Copy, PartialEq, Eq, Hash, PartialOrd, Ord)]
        pub struct $name(Uuid);

        impl $name {
            /// Wraps a UUID (e.g. produced by an id-generator adapter).
            #[must_use]
            pub const fn from_uuid(id: Uuid) -> Self {
                Self(id)
            }

            /// Builds an id from raw bytes.
            #[must_use]
            pub const fn from_bytes(bytes: [u8; 16]) -> Self {
                Self(Uuid::from_bytes(bytes))
            }

            /// Underlying UUID.
            #[must_use]
            pub const fn as_uuid(&self) -> &Uuid {
                &self.0
            }
        }

        impl FromStr for $name {
            type Err = IdParseError;

            fn from_str(s: &str) -> Result<Self, Self::Err> {
                parse_canonical(s).map(Self)
            }
        }

        impl fmt::Display for $name {
            fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
                fmt::Display::fmt(&self.0.hyphenated(), f)
            }
        }

        impl fmt::Debug for $name {
            fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
                write!(f, "{}({})", stringify!($name), self.0.hyphenated())
            }
        }
    };
}

id_type!(
    /// Tenant identifier. Every user-data access must be scoped by a `UserId` (SEC-20).
    UserId
);
id_type!(
    /// Identifier of an Ontology entity (person, event, document, ...).
    EntityId
);

#[cfg(test)]
mod tests {
    use super::*;

    const SAMPLE: &str = "0190f3a2-7b1c-7d3e-9f00-1234567890ab";

    #[test]
    fn round_trips_canonical_form() {
        let id: UserId = SAMPLE.parse().expect("valid id");
        assert_eq!(id.to_string(), SAMPLE);
        assert_eq!(format!("{id:?}"), format!("UserId({SAMPLE})"));
    }

    #[test]
    fn normalizes_uppercase_to_lowercase() {
        let id: EntityId = SAMPLE.to_uppercase().parse().expect("valid id");
        assert_eq!(id.to_string(), SAMPLE);
    }

    #[test]
    fn rejects_malformed_and_non_canonical_input() {
        for bad in [
            "",
            "not-an-id",
            "0190f3a27b1c7d3e9f001234567890ab",
            "{0190f3a2-7b1c-7d3e-9f00-1234567890ab}",
            "urn:uuid:0190f3a2-7b1c-7d3e-9f00-1234567890ab",
            "0190f3a2-7b1c-7d3e-9f00-1234567890a",
            "0190f3a2-7b1c-7d3e-9f00-1234567890abc",
            "0190f3a2-7b1c-7d3e-9f001-234567890ab",
            "0190f3a2-7b1c-7d3e-9f00-1234567890ag",
            "0190f3a2+7b1c-7d3e-9f00-1234567890ab",
        ] {
            assert_eq!(bad.parse::<UserId>(), Err(IdParseError), "{bad:?}");
        }
    }

    #[test]
    fn bytes_round_trip() {
        let bytes = [7u8; 16];
        assert_eq!(*EntityId::from_bytes(bytes).as_uuid().as_bytes(), bytes);
    }
}
