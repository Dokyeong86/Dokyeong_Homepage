//! Identity service binary.
//!
//! `IDENTITY_ADDR` sets the listen address (default `127.0.0.1:8080`; containers set
//! `0.0.0.0:8080`). No secrets are read in Phase 0.

use std::net::SocketAddr;
use std::sync::Arc;

use svc_identity::{AppState, SystemClock, router};

const DEFAULT_ADDR: &str = "127.0.0.1:8080";

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let addr: SocketAddr = std::env::var("IDENTITY_ADDR")
        .unwrap_or_else(|_| DEFAULT_ADDR.to_owned())
        .parse()?;
    let app = router(AppState::new(Arc::new(SystemClock)));
    let listener = tokio::net::TcpListener::bind(addr).await?;
    eprintln!("identity listening on {}", listener.local_addr()?);
    axum::serve(listener, app)
        .with_graceful_shutdown(async {
            let _ = tokio::signal::ctrl_c().await;
        })
        .await?;
    Ok(())
}
