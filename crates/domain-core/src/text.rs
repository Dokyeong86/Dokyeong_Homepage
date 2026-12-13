//! Validated value types shared by Provenance and the Ontology core (AP-003 §2.3, §2.4).
//!
//! Every type validates on construction and on deserialization, so an invalid value cannot exist
//! in memory (untrusted remote events are parsed through the same checks).

use std::borrow::Cow;
use std::fmt;

use serde::{Deserialize, Deserializer, Serialize, Serializer};

/// Maximum size of free text in a property value: 16 KiB (AP-003 §2.3 `MAX_TEXT_BYTES`).
pub const MAX_TEXT_BYTES: usize = 16 * 1024;

/// Validation failure of a value type. Messages never include the rejected input (it may be PII).
#[derive(Debug, Clone, Copy, PartialEq, Eq, thiserror::Error)]
pub enum ValueError {
    /// Text longer than the type's byte limit.
    #[error("text exceeds {max} bytes")]
    TooLong {
        /// Byte limit of the type.
        max: usize,
    },
    /// Text contains a control character (other than tab, LF, CR).
    #[error("text contains a control character")]
    ControlCharacter,
    /// Confidence outside 0..=10000 basis points.
    #[error("confidence must be 0..=10000 basis points")]
    ConfidenceOutOfRange,
    /// Provider id is not `[a-z0-9-]{1,32}`.
    #[error("provider id must match [a-z0-9-]{{1,32}}")]
    InvalidProviderId,
    /// Email address is not `local@domain` (minimal rule, AP-003 §2.3).
    #[error("email must be local@domain")]
    InvalidEmail,
    /// URL scheme is not http, https or mailto.
    #[error("url must use http, https or mailto")]
    InvalidUrl,
}

/// UTF-8 text of at most `MAX` bytes without control characters (tab, LF and CR are allowed).
/// The input is assumed to be NFC already — Unicode normalization is an adapter concern.
#[derive(Clone, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct BoundedText<const MAX: usize = MAX_TEXT_BYTES>(String);

impl<const MAX: usize> BoundedText<MAX> {
    /// Validates and wraps `text`.
    ///
    /// # Errors
    /// [`ValueError::TooLong`] or [`ValueError::ControlCharacter`].
    pub fn new(text: impl Into<String>) -> Result<Self, ValueError> {
        let text = text.into();
        if text.len() > MAX {
            return Err(ValueError::TooLong { max: MAX });
        }
        if text
            .chars()
            .any(|c| c.is_control() && !matches!(c, '\t' | '\n' | '\r'))
        {
            return Err(ValueError::ControlCharacter);
        }
        Ok(Self(text))
    }

    /// The text.
    #[must_use]
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

impl<const MAX: usize> fmt::Debug for BoundedText<MAX> {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        fmt::Debug::fmt(&self.0, f)
    }
}

impl<const MAX: usize> Serialize for BoundedText<MAX> {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(&self.0)
    }
}

impl<'de, const MAX: usize> Deserialize<'de> for BoundedText<MAX> {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        let s = Cow::<'de, str>::deserialize(deserializer)?;
        Self::new(s.into_owned()).map_err(serde::de::Error::custom)
    }
}

/// Confidence in basis points, `0..=10000` (10000 = certain). Integer on purpose: no floating
/// point in state or serialization (AP-003 §2.4, AC-O-06).
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize)]
#[serde(transparent)]
pub struct Confidence(u16);

impl Confidence {
    /// 10000 basis points — original provider data.
    pub const CERTAIN: Self = Self(10_000);
    /// 0 basis points.
    pub const ZERO: Self = Self(0);

    /// Validates `basis_points`.
    ///
    /// # Errors
    /// [`ValueError::ConfidenceOutOfRange`] above 10000.
    pub const fn new(basis_points: u16) -> Result<Self, ValueError> {
        if basis_points > 10_000 {
            return Err(ValueError::ConfidenceOutOfRange);
        }
        Ok(Self(basis_points))
    }

    /// Basis points.
    #[must_use]
    pub const fn basis_points(self) -> u16 {
        self.0
    }
}

impl<'de> Deserialize<'de> for Confidence {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        Self::new(u16::deserialize(deserializer)?).map_err(serde::de::Error::custom)
    }
}

/// Identifier of a third-party provider (`"github"`, `"google-calendar"`): `[a-z0-9-]{1,32}`.
#[derive(Clone, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct ProviderId(String);

impl ProviderId {
    /// Validates `id`.
    ///
    /// # Errors
    /// [`ValueError::InvalidProviderId`].
    pub fn new(id: impl Into<String>) -> Result<Self, ValueError> {
        let id = id.into();
        let ok = (1..=32).contains(&id.len())
            && id
                .bytes()
                .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-');
        if ok {
            Ok(Self(id))
        } else {
            Err(ValueError::InvalidProviderId)
        }
    }

    /// The id.
    #[must_use]
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

impl fmt::Debug for ProviderId {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "ProviderId({})", self.0)
    }
}

impl fmt::Display for ProviderId {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.0)
    }
}

impl Serialize for ProviderId {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(&self.0)
    }
}

impl<'de> Deserialize<'de> for ProviderId {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        let s = Cow::<'de, str>::deserialize(deserializer)?;
        Self::new(s.into_owned()).map_err(serde::de::Error::custom)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn bounded_text_enforces_byte_limit_and_control_characters() {
        assert!(BoundedText::<4>::new("abcd").is_ok());
        assert_eq!(
            BoundedText::<4>::new("abcde"),
            Err(ValueError::TooLong { max: 4 })
        );
        // Limit is in bytes, not chars: "가" is 3 bytes.
        assert!(BoundedText::<4>::new("가나").is_err());
        assert!(BoundedText::<16>::new("a\tb\nc\r").is_ok());
        assert_eq!(
            BoundedText::<16>::new("a\u{0}b"),
            Err(ValueError::ControlCharacter)
        );
        let max = "x".repeat(MAX_TEXT_BYTES);
        assert!(BoundedText::<MAX_TEXT_BYTES>::new(max.clone()).is_ok());
        assert!(BoundedText::<MAX_TEXT_BYTES>::new(max + "x").is_err());
    }

    #[test]
    fn bounded_text_deserialization_validates() {
        let t: BoundedText<8> = serde_json::from_str("\"hello\"").expect("valid");
        assert_eq!(t.as_str(), "hello");
        assert!(serde_json::from_str::<BoundedText<4>>("\"hello\"").is_err());
        assert!(serde_json::from_str::<BoundedText<8>>("\"a\\u0007\"").is_err());
    }

    #[test]
    fn confidence_range() {
        assert_eq!(Confidence::new(10_000), Ok(Confidence::CERTAIN));
        assert_eq!(
            Confidence::new(10_001),
            Err(ValueError::ConfidenceOutOfRange)
        );
        assert_eq!(
            serde_json::to_string(&Confidence::CERTAIN).expect("ser"),
            "10000"
        );
        assert!(serde_json::from_str::<Confidence>("10001").is_err());
        assert!(serde_json::from_str::<Confidence>("-1").is_err());
    }

    #[test]
    fn provider_id_pattern() {
        for ok in ["github", "google-calendar", "a", &"z".repeat(32), "x9-"] {
            assert!(ProviderId::new(ok).is_ok(), "{ok}");
        }
        for bad in [
            "",
            "GitHub",
            "git hub",
            "git_hub",
            &"z".repeat(33),
            "깃허브",
        ] {
            assert_eq!(
                ProviderId::new(bad),
                Err(ValueError::InvalidProviderId),
                "{bad}"
            );
        }
        assert!(serde_json::from_str::<ProviderId>("\"Bad\"").is_err());
    }
}
