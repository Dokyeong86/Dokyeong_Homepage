//! Globally unique identifiers (UUID newtypes, canonical hyphenated text form).
//!
//! `UserId` and `EntityId` are distinct types so a user id can never be passed where an entity id
//! is expected (and vice versa) — the tenant key (`userId`, SEC-20) is type-checked. Generating new
//! ids (UUIDv7) is an adapter concern behind a port; the domain only parses and formats them.

use std::fmt;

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
#[doc(hidden)]
pub fn parse_canonical(input: &str) -> Result<Uuid, IdParseError> {
    if input.len() != 36 {
        return Err(IdParseError);
    }
    Uuid::try_parse(input).map_err(|_| IdParseError)
}

/// Defines a UUID newtype identifier with the same rules as [`UserId`] / [`EntityId`]: canonical
/// hyphenated text form only, `Display`/`FromStr`, and serde as that string (AP-003 §2.1, §7).
///
/// ```
/// domain_core::define_id!(
///     /// Example identifier.
///     WidgetId
/// );
/// let id: WidgetId = "0190f3a2-7b1c-7d3e-9f00-1234567890ab".parse().unwrap();
/// assert_eq!(id.to_string(), "0190f3a2-7b1c-7d3e-9f00-1234567890ab");
/// ```
#[macro_export]
macro_rules! define_id {
    ($(#[$meta:meta])* $name:ident) => {
        $(#[$meta])*
        #[derive(Clone, Copy, PartialEq, Eq, Hash, PartialOrd, Ord)]
        pub struct $name($crate::__private::Uuid);

        impl $name {
            /// Wraps a UUID (e.g. produced by an id-generator adapter).
            #[must_use]
            pub const fn from_uuid(id: $crate::__private::Uuid) -> Self {
                Self(id)
            }

            /// Builds an id from raw bytes.
            #[must_use]
            pub const fn from_bytes(bytes: [u8; 16]) -> Self {
                Self($crate::__private::Uuid::from_bytes(bytes))
            }

            /// Underlying UUID.
            #[must_use]
            pub const fn as_uuid(&self) -> &$crate::__private::Uuid {
                &self.0
            }
        }

        impl ::core::str::FromStr for $name {
            type Err = $crate::IdParseError;

            fn from_str(s: &str) -> ::core::result::Result<Self, Self::Err> {
                $crate::__private::parse_canonical(s).map(Self)
            }
        }

        impl ::core::fmt::Display for $name {
            fn fmt(&self, f: &mut ::core::fmt::Formatter<'_>) -> ::core::fmt::Result {
                ::core::fmt::Display::fmt(&self.0.hyphenated(), f)
            }
        }

        impl ::core::fmt::Debug for $name {
            fn fmt(&self, f: &mut ::core::fmt::Formatter<'_>) -> ::core::fmt::Result {
                write!(f, "{}({})", stringify!($name), self.0.hyphenated())
            }
        }

        impl $crate::__private::serde::Serialize for $name {
            fn serialize<S: $crate::__private::serde::Serializer>(
                &self,
                serializer: S,
            ) -> ::core::result::Result<S::Ok, S::Error> {
                serializer.collect_str(&self.0.hyphenated())
            }
        }

        impl<'de> $crate::__private::serde::Deserialize<'de> for $name {
            fn deserialize<D: $crate::__private::serde::Deserializer<'de>>(
                deserializer: D,
            ) -> ::core::result::Result<Self, D::Error> {
                let s = <::std::borrow::Cow<'de, str> as $crate::__private::serde::Deserialize>::deserialize(deserializer)?;
                $crate::__private::parse_canonical(&s)
                    .map(Self)
                    .map_err(<D::Error as $crate::__private::serde::de::Error>::custom)
            }
        }
    };
}

define_id!(
    /// Tenant identifier. Every user-data access must be scoped by a `UserId` (SEC-20).
    UserId
);
define_id!(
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
    fn serde_uses_the_canonical_string_and_rejects_other_forms() {
        let id: EntityId = SAMPLE.parse().expect("valid id");
        let json = serde_json::to_string(&id).expect("serialize");
        assert_eq!(json, format!("\"{SAMPLE}\""));
        assert_eq!(
            serde_json::from_str::<EntityId>(&json).expect("deserialize"),
            id
        );
        assert!(serde_json::from_str::<EntityId>("\"0190f3a27b1c7d3e9f001234567890ab\"").is_err());
        assert!(serde_json::from_str::<EntityId>("42").is_err());
    }

    #[test]
    fn bytes_round_trip() {
        let bytes = [7u8; 16];
        assert_eq!(*EntityId::from_bytes(bytes).as_uuid().as_bytes(), bytes);
    }
}
