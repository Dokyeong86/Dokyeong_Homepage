//! Hybrid Logical Clock (AP-003 §3.3; Kulkarni et al., 2014).
//!
//! 64 bits: upper 48 = Unix milliseconds, lower 16 = logical counter. The core never reads a
//! clock: `now_ms` is passed in from the `Clock` port.

use std::borrow::Cow;
use std::fmt;

use serde::{Deserialize, Deserializer, Serialize, Serializer};

const LOGICAL_BITS: u32 = 16;
const LOGICAL_MASK: u64 = (1 << LOGICAL_BITS) - 1;
/// Largest physical time representable in 48 bits.
pub const MAX_PHYSICAL_MS: u64 = (1 << 48) - 1;
/// Default tolerated clock drift of a remote HLC: 5 minutes (AP-003 §3.3).
pub const DEFAULT_MAX_DRIFT_MS: i64 = 300_000;

/// HLC error. The caller decides what to do (retry after 1 ms, hold the event, warn the device).
#[derive(Debug, Clone, Copy, PartialEq, Eq, thiserror::Error)]
pub enum ClockError {
    /// The logical counter would pass 0xFFFF within one millisecond; retry after 1 ms.
    #[error("HLC logical counter overflow")]
    LogicalOverflow,
    /// A remote HLC is further ahead of `now` than the allowed drift.
    #[error("remote HLC exceeds the allowed clock drift")]
    DriftExceeded,
    /// `now_ms` is negative or does not fit in 48 bits.
    #[error("physical time out of range")]
    InvalidTime,
}

/// Hybrid Logical Clock timestamp. Ordered as a plain `u64`.
#[derive(Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Default)]
pub struct Hlc(u64);

impl Hlc {
    /// Builds an HLC from its parts.
    ///
    /// # Errors
    /// [`ClockError::InvalidTime`] if `physical_ms` does not fit in 48 bits.
    pub const fn new(physical_ms: u64, logical: u16) -> Result<Self, ClockError> {
        if physical_ms > MAX_PHYSICAL_MS {
            return Err(ClockError::InvalidTime);
        }
        Ok(Self((physical_ms << LOGICAL_BITS) | logical as u64))
    }

    /// Raw 64-bit value.
    #[must_use]
    pub const fn from_raw(raw: u64) -> Self {
        Self(raw)
    }

    /// Raw 64-bit value.
    #[must_use]
    pub const fn raw(self) -> u64 {
        self.0
    }

    /// Physical part (Unix ms).
    #[must_use]
    pub const fn physical_ms(self) -> u64 {
        self.0 >> LOGICAL_BITS
    }

    /// Logical part.
    #[must_use]
    pub const fn logical(self) -> u16 {
        // Masked to 16 bits, so the cast is lossless.
        (self.0 & LOGICAL_MASK) as u16
    }

    fn checked_now(now_ms: i64) -> Result<u64, ClockError> {
        u64::try_from(now_ms)
            .ok()
            .filter(|&n| n <= MAX_PHYSICAL_MS)
            .ok_or(ClockError::InvalidTime)
    }

    fn bump(physical: u64, logical: u16) -> Result<Self, ClockError> {
        let next = logical.checked_add(1).ok_or(ClockError::LogicalOverflow)?;
        Self::new(physical, next)
    }

    /// Timestamp for a local event, given the last HLC of this replica.
    ///
    /// # Errors
    /// [`ClockError::LogicalOverflow`], [`ClockError::InvalidTime`].
    pub fn tick(last: Self, now_ms: i64) -> Result<Self, ClockError> {
        let now = Self::checked_now(now_ms)?;
        if now > last.physical_ms() {
            Self::new(now, 0)
        } else {
            Self::bump(last.physical_ms(), last.logical())
        }
    }

    /// New local HLC after receiving `remote`. Rejects a remote clock more than `max_drift_ms`
    /// ahead of `now_ms`.
    ///
    /// # Errors
    /// [`ClockError::DriftExceeded`], [`ClockError::LogicalOverflow`], [`ClockError::InvalidTime`].
    pub fn recv(
        last: Self,
        remote: Self,
        now_ms: i64,
        max_drift_ms: i64,
    ) -> Result<Self, ClockError> {
        let now = Self::checked_now(now_ms)?;
        let drift = u64::try_from(max_drift_ms.max(0)).unwrap_or(0);
        if remote.physical_ms() > now.saturating_add(drift) {
            return Err(ClockError::DriftExceeded);
        }
        let (lp, rp) = (last.physical_ms(), remote.physical_ms());
        let physical = lp.max(rp).max(now);
        if physical == lp && physical == rp {
            Self::bump(physical, last.logical().max(remote.logical()))
        } else if physical == lp {
            Self::bump(physical, last.logical())
        } else if physical == rp {
            Self::bump(physical, remote.logical())
        } else {
            Self::new(physical, 0)
        }
    }
}

impl fmt::Debug for Hlc {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "Hlc({}.{})", self.physical_ms(), self.logical())
    }
}

/// Serialized as a decimal string: values exceed 2^53 (JSON number precision, AP-003 §7).
impl Serialize for Hlc {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.collect_str(&self.0)
    }
}

impl<'de> Deserialize<'de> for Hlc {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        let s = Cow::<'de, str>::deserialize(deserializer)?;
        let canonical = !s.is_empty()
            && s.bytes().all(|b| b.is_ascii_digit())
            && (s.len() == 1 || !s.starts_with('0'));
        if !canonical {
            return Err(serde::de::Error::custom(
                "hlc must be a canonical decimal string",
            ));
        }
        s.parse::<u64>().map(Self).map_err(serde::de::Error::custom)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn h(p: u64, l: u16) -> Hlc {
        Hlc::new(p, l).expect("valid")
    }

    #[test]
    fn layout() {
        let x = h(1_700_000_000_000, 7);
        assert_eq!(x.physical_ms(), 1_700_000_000_000);
        assert_eq!(x.logical(), 7);
        assert!(h(5, 0xFFFF) < h(6, 0));
        assert_eq!(
            Hlc::new(MAX_PHYSICAL_MS + 1, 0),
            Err(ClockError::InvalidTime)
        );
    }

    #[test]
    fn tick_is_strictly_monotonic() {
        let mut last = Hlc::default();
        // Clock goes forward, stalls, and goes backwards: HLC still increases.
        for now in [10, 10, 10, 12, 11, 5, 12, 13] {
            let next = Hlc::tick(last, now).expect("tick");
            assert!(next > last, "{next:?} > {last:?}");
            assert!(next.physical_ms() >= u64::try_from(now).expect("non-negative"));
            last = next;
        }
        assert_eq!(last, h(13, 0));
        assert_eq!(Hlc::tick(h(20, 3), 10), Ok(h(20, 4)));
    }

    #[test]
    fn tick_rejects_bad_time_and_overflow() {
        assert_eq!(Hlc::tick(Hlc::default(), -1), Err(ClockError::InvalidTime));
        assert_eq!(
            Hlc::tick(h(10, 0xFFFF), 10),
            Err(ClockError::LogicalOverflow)
        );
        // After 1 ms the overflow clears.
        assert_eq!(Hlc::tick(h(10, 0xFFFF), 11), Ok(h(11, 0)));
    }

    #[test]
    fn recv_follows_the_hlc_rules() {
        let d = DEFAULT_MAX_DRIFT_MS;
        // Local clock ahead of both: reset logical.
        assert_eq!(Hlc::recv(h(10, 3), h(9, 8), 20, d), Ok(h(20, 0)));
        // Remote ahead: adopt remote physical, remote logical + 1.
        assert_eq!(Hlc::recv(h(10, 3), h(15, 8), 12, d), Ok(h(15, 9)));
        // Last ahead.
        assert_eq!(Hlc::recv(h(15, 3), h(10, 8), 12, d), Ok(h(15, 4)));
        // Equal physical: max logical + 1.
        assert_eq!(Hlc::recv(h(15, 3), h(15, 8), 12, d), Ok(h(15, 9)));
        // Result is after both inputs.
        let r = Hlc::recv(h(15, 3), h(15, 8), 12, d).expect("recv");
        assert!(r > h(15, 3) && r > h(15, 8));
    }

    #[test]
    fn recv_rejects_drift_and_overflow() {
        let now = 1_000_000;
        let ahead = h(1_000_000 + 300_001, 0);
        assert_eq!(
            Hlc::recv(Hlc::default(), ahead, now, DEFAULT_MAX_DRIFT_MS),
            Err(ClockError::DriftExceeded)
        );
        let edge = h(1_000_000 + 300_000, 0);
        assert!(Hlc::recv(Hlc::default(), edge, now, DEFAULT_MAX_DRIFT_MS).is_ok());
        assert_eq!(
            Hlc::recv(h(5, 0xFFFF), h(5, 1), 5, DEFAULT_MAX_DRIFT_MS),
            Err(ClockError::LogicalOverflow)
        );
    }

    #[test]
    fn serde_is_a_decimal_string() {
        let x = h(MAX_PHYSICAL_MS, 0xFFFF);
        let json = serde_json::to_string(&x).expect("ser");
        assert_eq!(json, format!("\"{}\"", u64::MAX));
        assert_eq!(serde_json::from_str::<Hlc>(&json).expect("de"), x);
        for bad in [
            "1",
            "\"\"",
            "\"-1\"",
            "\"01\"",
            "\"1e3\"",
            "\"18446744073709551616\"",
        ] {
            assert!(serde_json::from_str::<Hlc>(bad).is_err(), "{bad}");
        }
    }
}
