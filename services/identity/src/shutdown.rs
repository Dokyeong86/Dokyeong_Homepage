//! Graceful shutdown (RUN-03 C2-8, REVIEW-RUN03 M1).
//!
//! Container runtimes (Cloudflare Containers, ECS, Kubernetes) ask a container to stop with
//! **SIGTERM**, then SIGKILL after a grace period; interactive runs use SIGINT (Ctrl-C). The
//! service waits for either, stops accepting connections, and lets in-flight requests finish
//! (see [`crate::serve`]). Draining is bounded by the runtime's grace period, not by this code.
//!
//! PID 1: the kernel applies no default action to signals sent to PID 1 unless the process has
//! installed a handler. [`ShutdownSignals::install`] installs the handlers eagerly at startup, so
//! the binary handles SIGTERM correctly as PID 1 without an init shim. It spawns no child
//! processes, so there are no zombies to reap (see `docs/dev/SCAFFOLD.md` §8).

use std::future::Future;

/// Which signal triggered shutdown.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ShutdownSignal {
    /// SIGINT / Ctrl-C.
    Interrupt,
    /// SIGTERM (Unix only): the container runtime's stop request.
    Terminate,
}

impl ShutdownSignal {
    /// Conventional signal name, for logs.
    #[must_use]
    pub const fn name(self) -> &'static str {
        match self {
            Self::Interrupt => "SIGINT",
            Self::Terminate => "SIGTERM",
        }
    }
}

/// Resolves with whichever of `interrupt` / `terminate` completes first.
///
/// Split out from [`ShutdownSignals::recv`] so the composition is unit-testable without
/// delivering real signals.
pub async fn first_signal<I, T>(interrupt: I, terminate: T) -> ShutdownSignal
where
    I: Future<Output = ()>,
    T: Future<Output = ()>,
{
    tokio::select! {
        () = interrupt => ShutdownSignal::Interrupt,
        () = terminate => ShutdownSignal::Terminate,
    }
}

/// Signal handlers installed at startup (before the listener is bound), so a stop request that
/// arrives during startup is not lost and never falls back to the default disposition.
#[derive(Debug)]
pub struct ShutdownSignals {
    #[cfg(unix)]
    interrupt: tokio::signal::unix::Signal,
    #[cfg(unix)]
    terminate: tokio::signal::unix::Signal,
}

impl ShutdownSignals {
    /// Installs SIGINT and SIGTERM handlers (Unix) or the Ctrl-C handler (other platforms).
    ///
    /// # Errors
    /// Returns the OS error if a handler cannot be installed; callers should fail startup rather
    /// than run without a working stop signal.
    #[cfg(unix)]
    pub fn install() -> std::io::Result<Self> {
        use tokio::signal::unix::{SignalKind, signal};
        Ok(Self {
            interrupt: signal(SignalKind::interrupt())?,
            terminate: signal(SignalKind::terminate())?,
        })
    }

    /// Installs SIGINT and SIGTERM handlers (Unix) or the Ctrl-C handler (other platforms).
    ///
    /// # Errors
    /// Never fails on non-Unix platforms; the Ctrl-C handler is installed on first poll.
    #[cfg(not(unix))]
    pub fn install() -> std::io::Result<Self> {
        Ok(Self {})
    }

    /// Waits for the first shutdown signal.
    #[cfg(unix)]
    pub async fn recv(self) -> ShutdownSignal {
        let Self {
            mut interrupt,
            mut terminate,
        } = self;
        // `recv` yields `None` only if the driver is gone; treat that as a stop request too.
        let interrupt = async move {
            let _ = interrupt.recv().await;
        };
        let terminate = async move {
            let _ = terminate.recv().await;
        };
        first_signal(interrupt, terminate).await
    }

    /// Waits for the first shutdown signal.
    #[cfg(not(unix))]
    pub async fn recv(self) -> ShutdownSignal {
        let interrupt = async {
            if let Err(err) = tokio::signal::ctrl_c().await {
                // Without a working handler, never trigger a spurious shutdown.
                eprintln!("identity: Ctrl-C handler unavailable: {err}");
                std::future::pending::<()>().await;
            }
        };
        first_signal(interrupt, std::future::pending::<()>()).await
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::future::{pending, ready};

    #[tokio::test]
    async fn terminate_alone_triggers_shutdown() {
        assert_eq!(
            first_signal(pending::<()>(), ready(())).await,
            ShutdownSignal::Terminate
        );
    }

    #[tokio::test]
    async fn interrupt_alone_triggers_shutdown() {
        assert_eq!(
            first_signal(ready(()), pending::<()>()).await,
            ShutdownSignal::Interrupt
        );
    }

    #[test]
    fn signal_names_for_logs() {
        assert_eq!(ShutdownSignal::Interrupt.name(), "SIGINT");
        assert_eq!(ShutdownSignal::Terminate.name(), "SIGTERM");
    }
}
