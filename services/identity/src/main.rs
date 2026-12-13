//! Identity service binary.
//!
//! `IDENTITY_ADDR` sets the listen address (default `127.0.0.1:8080`; containers set
//! `0.0.0.0:8080`). No secrets are read in Phase 0.
//!
//! Shutdown: SIGTERM (container stop) or SIGINT (Ctrl-C) stops accepting connections and drains
//! in-flight requests, then exits 0. Handlers are installed before binding, so the binary also
//! behaves correctly as PID 1 in a container (see `svc_identity::shutdown`).

use std::net::SocketAddr;
use std::sync::Arc;

use svc_identity::shutdown::ShutdownSignals;
use svc_identity::{AppState, SystemClock, router, serve};

const DEFAULT_ADDR: &str = "127.0.0.1:8080";

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let signals = ShutdownSignals::install()?;
    let addr: SocketAddr = std::env::var("IDENTITY_ADDR")
        .unwrap_or_else(|_| DEFAULT_ADDR.to_owned())
        .parse()?;
    let app = router(AppState::new(Arc::new(SystemClock)));
    let listener = tokio::net::TcpListener::bind(addr).await?;
    eprintln!("identity listening on {}", listener.local_addr()?);
    serve(listener, app, async move {
        let signal = signals.recv().await;
        eprintln!(
            "identity received {}; draining in-flight requests",
            signal.name()
        );
    })
    .await?;
    eprintln!("identity stopped");
    Ok(())
}
