//! Ports (AP-002 §2.3). Only traits live here — no implementations, no runtime, no SDKs.
//!
//! | Port          | Cloudflare adapter (now)        | AWS adapter (later) |
//! |---------------|---------------------------------|---------------------|
//! | `Clock`       | system clock                    | system clock        |
//! | `IdSource`    | UUIDv7 generator                | UUIDv7 generator    |
//! | `KeyProvider` | Secrets Store / external KMS    | AWS KMS             |
//! | `Queue`       | Cloudflare Queues               | SQS / Kafka         |
//!
//! Async methods return `impl Future + Send` so adapters can run on a multi-threaded runtime.

use std::fmt;
use std::future::Future;

use domain_core::{EntityId, Timestamp};
use ontology_core::{EventId, MergeId, RelationId, SuppressionId};

/// Error surfaced by an adapter. The message must not contain secrets, tokens or PII (SEC-13).
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum PortError {
    /// The backing service is unreachable or timed out; the caller may retry.
    Unavailable(String),
    /// The request was rejected (permissions, unknown key, invalid input); do not retry.
    Rejected(String),
}

impl fmt::Display for PortError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Unavailable(m) => write!(f, "unavailable: {m}"),
            Self::Rejected(m) => write!(f, "rejected: {m}"),
        }
    }
}

impl std::error::Error for PortError {}

/// Source of the current time. Inject a fixed clock in tests.
pub trait Clock: Send + Sync {
    /// Current time.
    fn now(&self) -> Timestamp;
}

/// Source of new identifiers (UUIDv7, RFC 9562) for the Ontology core (AP-003 §1). The core
/// never generates ids or reads randomness; adapters implement this (deterministic in tests).
pub trait IdSource {
    /// New event id.
    fn new_event_id(&mut self) -> EventId;
    /// New entity id.
    fn new_entity_id(&mut self) -> EntityId;
    /// New relation id (connectors should derive it deterministically from
    /// `(provider, source_id, kind)` — scheme decided in the connector ADR, AP-003 §11).
    fn new_relation_id(&mut self) -> RelationId;
    /// New merge edge id.
    fn new_merge_id(&mut self) -> MergeId;
    /// New suppression id.
    fn new_suppression_id(&mut self) -> SuppressionId;
}

/// Opaque identifier of a key-encryption key (KEK) managed by the key provider.
#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub struct KeyId(pub String);

/// Envelope-encryption key operations (SEC-21). Plaintext KEKs never leave the provider.
pub trait KeyProvider: Send + Sync {
    /// Encrypts (wraps) a data-encryption key with the KEK `key`.
    fn wrap_key(
        &self,
        key: &KeyId,
        plaintext_dek: &[u8],
    ) -> impl Future<Output = Result<Vec<u8>, PortError>> + Send;

    /// Decrypts (unwraps) a data-encryption key previously wrapped with `key`.
    fn unwrap_key(
        &self,
        key: &KeyId,
        wrapped_dek: &[u8],
    ) -> impl Future<Output = Result<Vec<u8>, PortError>> + Send;
}

/// Asynchronous message queue (at-least-once delivery; consumers must be idempotent).
pub trait Queue: Send + Sync {
    /// Publishes `payload` to `topic`.
    fn publish(
        &self,
        topic: &str,
        payload: Vec<u8>,
    ) -> impl Future<Output = Result<(), PortError>> + Send;
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::pin::pin;
    use std::sync::Mutex;
    use std::task::{Context, Poll, Waker};

    /// Polls a future that is expected to be immediately ready (test doubles never await I/O).
    fn ready<F: Future>(fut: F) -> F::Output {
        let mut fut = pin!(fut);
        let mut cx = Context::from_waker(Waker::noop());
        match fut.as_mut().poll(&mut cx) {
            Poll::Ready(v) => v,
            Poll::Pending => panic!("test double future was not ready"),
        }
    }

    struct FixedClock(Timestamp);
    impl Clock for FixedClock {
        fn now(&self) -> Timestamp {
            self.0
        }
    }

    struct XorKeys;
    impl KeyProvider for XorKeys {
        async fn wrap_key(&self, key: &KeyId, dek: &[u8]) -> Result<Vec<u8>, PortError> {
            if key.0 != "kek-1" {
                return Err(PortError::Rejected("unknown key".to_owned()));
            }
            Ok(dek.iter().map(|b| b ^ 0x5a).collect())
        }
        async fn unwrap_key(&self, key: &KeyId, wrapped: &[u8]) -> Result<Vec<u8>, PortError> {
            self.wrap_key(key, wrapped).await
        }
    }

    #[derive(Default)]
    struct MemoryQueue(Mutex<Vec<(String, Vec<u8>)>>);
    impl Queue for MemoryQueue {
        async fn publish(&self, topic: &str, payload: Vec<u8>) -> Result<(), PortError> {
            self.0
                .lock()
                .map_err(|_| PortError::Unavailable("poisoned".to_owned()))?
                .push((topic.to_owned(), payload));
            Ok(())
        }
    }

    /// Counter-based ids: deterministic, unique per instance.
    struct SeqIds(u128);
    impl SeqIds {
        fn next(&mut self) -> [u8; 16] {
            self.0 += 1;
            self.0.to_be_bytes()
        }
    }
    impl IdSource for SeqIds {
        fn new_event_id(&mut self) -> EventId {
            EventId::from_bytes(self.next())
        }
        fn new_entity_id(&mut self) -> EntityId {
            EntityId::from_bytes(self.next())
        }
        fn new_relation_id(&mut self) -> RelationId {
            RelationId::from_bytes(self.next())
        }
        fn new_merge_id(&mut self) -> MergeId {
            MergeId::from_bytes(self.next())
        }
        fn new_suppression_id(&mut self) -> SuppressionId {
            SuppressionId::from_bytes(self.next())
        }
    }

    #[test]
    fn id_source_port_is_object_safe_and_injectable() {
        let mut ids: Box<dyn IdSource> = Box::new(SeqIds(0));
        let a = ids.new_entity_id();
        let b = ids.new_entity_id();
        assert_ne!(a, b);
        assert_ne!(ids.new_event_id().as_uuid(), a.as_uuid());
    }

    #[test]
    fn clock_port_is_object_safe_and_injectable() {
        let clock: Box<dyn Clock> = Box::new(FixedClock(Timestamp::from_unix_millis(7)));
        assert_eq!(clock.now().unix_millis(), 7);
    }

    #[test]
    fn key_provider_round_trips_and_rejects_unknown_keys() {
        let kp = XorKeys;
        let kek = KeyId("kek-1".to_owned());
        let wrapped = ready(kp.wrap_key(&kek, b"dek")).expect("wrap");
        assert_ne!(wrapped, b"dek");
        assert_eq!(
            ready(kp.unwrap_key(&kek, &wrapped)).expect("unwrap"),
            b"dek"
        );
        assert_eq!(
            ready(kp.wrap_key(&KeyId("other".to_owned()), b"dek")),
            Err(PortError::Rejected("unknown key".to_owned()))
        );
    }

    #[test]
    fn queue_port_publishes() {
        let q = MemoryQueue::default();
        ready(q.publish("sync.requested", b"{}".to_vec())).expect("publish");
        let sent = q.0.lock().expect("lock");
        assert_eq!(
            sent.as_slice(),
            &[("sync.requested".to_owned(), b"{}".to_vec())]
        );
    }
}
