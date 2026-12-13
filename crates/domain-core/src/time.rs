//! Time as plain data. Reading the current time is a port (`ports::Clock`), not a domain concern.

/// Milliseconds since the Unix epoch (UTC). Serialized as a JSON integer.
#[derive(
    Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, serde::Serialize, serde::Deserialize,
)]
#[serde(transparent)]
pub struct Timestamp(i64);

impl Timestamp {
    /// Creates a timestamp from Unix epoch milliseconds.
    #[must_use]
    pub const fn from_unix_millis(millis: i64) -> Self {
        Self(millis)
    }

    /// Unix epoch milliseconds.
    #[must_use]
    pub const fn unix_millis(self) -> i64 {
        self.0
    }
}

#[cfg(test)]
mod tests {
    use super::Timestamp;

    #[test]
    fn orders_by_time() {
        assert!(Timestamp::from_unix_millis(1) < Timestamp::from_unix_millis(2));
        assert_eq!(Timestamp::from_unix_millis(42).unix_millis(), 42);
    }
}
