//! Property keys and values (AP-003 §2.3). No floating point (determinism, AC-O-06).

use std::borrow::Cow;
use std::fmt;

use serde::{Deserialize, Deserializer, Serialize, Serializer};

pub use domain_core::{BoundedText, MAX_TEXT_BYTES, Timestamp, ValueError};

/// Property key. Serialized with the schema.org property name (camelCase).
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[non_exhaustive]
pub enum PropertyKey {
    /// `schema:name`.
    Name,
    /// `schema:givenName`.
    GivenName,
    /// `schema:familyName`.
    FamilyName,
    /// `schema:email`.
    Email,
    /// `schema:telephone`.
    Telephone,
    /// `schema:url`.
    Url,
    /// `schema:description`.
    Description,
    /// `schema:startDate`.
    StartDate,
    /// `schema:endDate`.
    EndDate,
    /// `schema:location`.
    Location,
    /// `schema:jobTitle`.
    JobTitle,
    /// `schema:identifier`.
    Identifier,
    /// `schema:dateCreated`.
    DateCreated,
    /// `schema:dateModified`.
    DateModified,
    /// Status (`schema:eventStatus` / `schema:actionStatus` family).
    Status,
}

impl PropertyKey {
    /// Every key, in declaration order.
    pub const ALL: [Self; 15] = [
        Self::Name,
        Self::GivenName,
        Self::FamilyName,
        Self::Email,
        Self::Telephone,
        Self::Url,
        Self::Description,
        Self::StartDate,
        Self::EndDate,
        Self::Location,
        Self::JobTitle,
        Self::Identifier,
        Self::DateCreated,
        Self::DateModified,
        Self::Status,
    ];

    /// Wire name (same as the serde name — the schema.org property), e.g. `"startDate"`.
    #[must_use]
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Name => "name",
            Self::GivenName => "givenName",
            Self::FamilyName => "familyName",
            Self::Email => "email",
            Self::Telephone => "telephone",
            Self::Url => "url",
            Self::Description => "description",
            Self::StartDate => "startDate",
            Self::EndDate => "endDate",
            Self::Location => "location",
            Self::JobTitle => "jobTitle",
            Self::Identifier => "identifier",
            Self::DateCreated => "dateCreated",
            Self::DateModified => "dateModified",
            Self::Status => "status",
        }
    }

    /// Value types the command layer accepts for this key (apply is tolerant, AP-003 §3.4).
    #[must_use]
    pub const fn accepts(self, value: &PropertyValue) -> bool {
        use PropertyValue as V;
        match self {
            Self::Email => matches!(value, V::Email(_)),
            Self::Url => matches!(value, V::Url(_)),
            Self::StartDate | Self::EndDate | Self::DateCreated | Self::DateModified => {
                matches!(value, V::Instant(_))
            }
            Self::Identifier => matches!(value, V::Text(_) | V::Integer(_)),
            Self::Status => matches!(value, V::Text(_) | V::Integer(_) | V::Boolean(_)),
            Self::Name
            | Self::GivenName
            | Self::FamilyName
            | Self::Telephone
            | Self::Description
            | Self::Location
            | Self::JobTitle => matches!(value, V::Text(_)),
        }
    }
}

/// Email address, lower-cased and trimmed. Minimal `local@domain` rule, not full RFC 5322
/// (AP-003 §2.3): one `@`, non-empty local part, a dot inside the domain, no whitespace,
/// at most 254 bytes. Provider alias rules (dots, `+tag`) are NOT applied.
#[derive(Clone, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct EmailAddress(String);

impl EmailAddress {
    /// Normalizes and validates `input`.
    ///
    /// # Errors
    /// [`ValueError::InvalidEmail`].
    pub fn new(input: &str) -> Result<Self, ValueError> {
        let s = input.trim().to_lowercase();
        let valid = s.len() <= 254
            && !s.chars().any(|c| c.is_whitespace() || c.is_control())
            && s.matches('@').count() == 1
            && s.split_once('@').is_some_and(|(local, domain)| {
                !local.is_empty()
                    && domain.contains('.')
                    && !domain.starts_with('.')
                    && !domain.ends_with('.')
                    && !domain.contains("..")
            });
        if valid {
            Ok(Self(s))
        } else {
            Err(ValueError::InvalidEmail)
        }
    }

    /// The normalized address.
    #[must_use]
    pub fn as_str(&self) -> &str {
        &self.0
    }

    /// The domain part (after `@`).
    #[must_use]
    pub fn domain(&self) -> &str {
        self.0.split_once('@').map_or("", |(_, d)| d)
    }
}

impl fmt::Debug for EmailAddress {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "EmailAddress({})", self.0)
    }
}

impl Serialize for EmailAddress {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(&self.0)
    }
}

impl<'de> Deserialize<'de> for EmailAddress {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        let s = Cow::<'de, str>::deserialize(deserializer)?;
        let email = Self::new(&s).map_err(serde::de::Error::custom)?;
        // Only the normalized form is accepted on the wire (one representation per value).
        if email.0 != s {
            return Err(serde::de::Error::custom("email must be normalized"));
        }
        Ok(email)
    }
}

/// URL text limited to the `http`, `https` and `mailto` schemes (AP-003 §2.3 `Url(BoundedText)`;
/// a newtype so an unchecked `BoundedText` cannot be used as a URL).
#[derive(Clone, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct UrlText(BoundedText);

impl UrlText {
    /// Validates `input` (scheme check is case-insensitive; no whitespace).
    ///
    /// # Errors
    /// [`ValueError::InvalidUrl`], or the [`BoundedText`] errors.
    pub fn new(input: impl Into<String>) -> Result<Self, ValueError> {
        let text = BoundedText::new(input)?;
        let s = text.as_str();
        let lower = s.get(..8).unwrap_or(s).to_ascii_lowercase();
        let scheme_ok = ["https://", "http://", "mailto:"]
            .iter()
            .any(|p| lower.starts_with(p) && s.len() > p.len());
        if scheme_ok && !s.chars().any(char::is_whitespace) {
            Ok(Self(text))
        } else {
            Err(ValueError::InvalidUrl)
        }
    }

    /// The URL.
    #[must_use]
    pub fn as_str(&self) -> &str {
        self.0.as_str()
    }
}

impl fmt::Debug for UrlText {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "UrlText({})", self.0.as_str())
    }
}

impl Serialize for UrlText {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(self.0.as_str())
    }
}

impl<'de> Deserialize<'de> for UrlText {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        let s = Cow::<'de, str>::deserialize(deserializer)?;
        Self::new(s.into_owned()).map_err(serde::de::Error::custom)
    }
}

/// Property value. Immutable after validated construction.
#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[serde(tag = "type", content = "value", rename_all = "snake_case")]
pub enum PropertyValue {
    /// UTF-8 text, at most [`MAX_TEXT_BYTES`].
    Text(BoundedText),
    /// Integer (use integer + unit instead of floating point).
    Integer(i64),
    /// Boolean.
    Boolean(bool),
    /// Point in time (Unix ms).
    Instant(Timestamp),
    /// Normalized email address.
    Email(EmailAddress),
    /// URL (http/https/mailto).
    Url(UrlText),
}

impl PropertyValue {
    /// Text value.
    ///
    /// # Errors
    /// [`BoundedText`] errors.
    pub fn text(s: impl Into<String>) -> Result<Self, ValueError> {
        BoundedText::new(s).map(Self::Text)
    }

    /// Email value.
    ///
    /// # Errors
    /// [`ValueError::InvalidEmail`].
    pub fn email(s: &str) -> Result<Self, ValueError> {
        EmailAddress::new(s).map(Self::Email)
    }

    /// URL value.
    ///
    /// # Errors
    /// [`ValueError::InvalidUrl`] or [`BoundedText`] errors.
    pub fn url(s: impl Into<String>) -> Result<Self, ValueError> {
        UrlText::new(s).map(Self::Url)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn email_normalization_and_rules() {
        let e = EmailAddress::new("  Ada.Lovelace+x@Example.COM ").expect("valid");
        assert_eq!(e.as_str(), "ada.lovelace+x@example.com");
        assert_eq!(e.domain(), "example.com");
        for bad in [
            "",
            "ada",
            "@example.com",
            "ada@",
            "ada@example",
            "ada@@example.com",
            "a da@example.com",
            "ada@.example.com",
            "ada@example..com",
            "ada@example.com.",
        ] {
            assert_eq!(
                EmailAddress::new(bad),
                Err(ValueError::InvalidEmail),
                "{bad}"
            );
        }
        assert!(serde_json::from_str::<EmailAddress>("\"Ada@example.com\"").is_err());
    }

    #[test]
    fn url_schemes() {
        for ok in ["https://example.com", "HTTP://x.y/z", "mailto:a@b.c"] {
            assert!(UrlText::new(ok).is_ok(), "{ok}");
        }
        for bad in [
            "ftp://x",
            "javascript:alert(1)",
            "https://",
            "https://a b",
            "example.com",
        ] {
            assert!(UrlText::new(bad).is_err(), "{bad}");
        }
    }

    #[test]
    fn key_as_str_matches_serde() {
        for k in PropertyKey::ALL {
            assert_eq!(
                serde_json::to_string(&k).expect("ser"),
                format!("\"{}\"", k.as_str())
            );
        }
    }

    #[test]
    fn key_value_compatibility() {
        let text = PropertyValue::text("Ada").expect("valid");
        let email = PropertyValue::email("ada@example.com").expect("valid");
        let when = PropertyValue::Instant(Timestamp::from_unix_millis(1));
        assert!(PropertyKey::Name.accepts(&text));
        assert!(!PropertyKey::Name.accepts(&email));
        assert!(PropertyKey::Email.accepts(&email));
        assert!(!PropertyKey::Email.accepts(&text));
        assert!(PropertyKey::StartDate.accepts(&when));
        assert!(!PropertyKey::StartDate.accepts(&text));
        assert!(PropertyKey::Status.accepts(&PropertyValue::Boolean(true)));
    }

    #[test]
    fn value_serde_shape() {
        let v = PropertyValue::text("Ada").expect("valid");
        assert_eq!(
            serde_json::to_string(&v).expect("ser"),
            r#"{"type":"text","value":"Ada"}"#
        );
        let key = serde_json::to_string(&PropertyKey::StartDate).expect("ser");
        assert_eq!(key, "\"startDate\"");
        assert!(
            serde_json::from_str::<PropertyValue>(r#"{"type":"url","value":"ftp://x"}"#).is_err()
        );
    }
}
