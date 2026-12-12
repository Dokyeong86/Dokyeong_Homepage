//! Identity service. Phase 0: health endpoint only — no auth, no data, no secrets.
//!
//! Layering: axum (adapter) -> application state holding port implementations (`ports::Clock`)
//! -> domain types (`domain_core`). Framework types never leak into the domain crates.

use std::sync::Arc;
use std::time::{SystemTime, UNIX_EPOCH};

use axum::extract::State;
use axum::http::{HeaderValue, header};
use axum::response::{IntoResponse, Response};
use axum::routing::get;
use axum::{Json, Router};
use domain_core::Timestamp;
use ports::Clock;
use serde::Serialize;

/// Service name reported by `/healthz`.
pub const SERVICE_NAME: &str = "identity";

/// Shared application state: port implementations injected at startup.
#[derive(Clone)]
pub struct AppState {
    clock: Arc<dyn Clock>,
}

impl std::fmt::Debug for AppState {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("AppState").finish_non_exhaustive()
    }
}

impl AppState {
    /// Builds state from port implementations.
    #[must_use]
    pub fn new(clock: Arc<dyn Clock>) -> Self {
        Self { clock }
    }
}

/// System clock adapter (platform-neutral; works on Cloudflare Containers and AWS alike).
#[derive(Debug, Default, Clone, Copy)]
pub struct SystemClock;

impl Clock for SystemClock {
    fn now(&self) -> Timestamp {
        let millis = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_or(0, |d| i64::try_from(d.as_millis()).unwrap_or(i64::MAX));
        Timestamp::from_unix_millis(millis)
    }
}

#[derive(Debug, Serialize, PartialEq, Eq)]
struct Health {
    status: &'static str,
    service: &'static str,
    checked_at_ms: i64,
}

async fn healthz(State(state): State<AppState>) -> Response {
    let body = Health {
        status: "ok",
        service: SERVICE_NAME,
        checked_at_ms: state.clock.now().unix_millis(),
    };
    let mut res = Json(body).into_response();
    res.headers_mut()
        .insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    res.headers_mut().insert(
        header::X_CONTENT_TYPE_OPTIONS,
        HeaderValue::from_static("nosniff"),
    );
    res
}

/// HTTP router. Unknown paths fall through to axum's default 404; non-GET methods get 405.
pub fn router(state: AppState) -> Router {
    Router::new()
        .route("/healthz", get(healthz))
        .with_state(state)
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::body::{Body, to_bytes};
    use axum::http::{Request, StatusCode};
    use tower::ServiceExt;

    struct FixedClock;
    impl Clock for FixedClock {
        fn now(&self) -> Timestamp {
            Timestamp::from_unix_millis(1_234)
        }
    }

    fn app() -> Router {
        router(AppState::new(Arc::new(FixedClock)))
    }

    async fn send(method: &str, uri: &str) -> Response {
        let req = Request::builder()
            .method(method)
            .uri(uri)
            .body(Body::empty())
            .expect("request");
        app().oneshot(req).await.expect("infallible")
    }

    #[tokio::test]
    async fn healthz_returns_ok_json() {
        let res = send("GET", "/healthz").await;
        assert_eq!(res.status(), StatusCode::OK);
        assert_eq!(res.headers()[header::CACHE_CONTROL], "no-store");
        assert_eq!(res.headers()[header::X_CONTENT_TYPE_OPTIONS], "nosniff");
        let body = to_bytes(res.into_body(), 1024).await.expect("body");
        assert_eq!(
            body.as_ref(),
            br#"{"status":"ok","service":"identity","checked_at_ms":1234}"#
        );
    }

    #[tokio::test]
    async fn unknown_path_is_404_and_wrong_method_is_405() {
        assert_eq!(send("GET", "/nope").await.status(), StatusCode::NOT_FOUND);
        assert_eq!(
            send("POST", "/healthz").await.status(),
            StatusCode::METHOD_NOT_ALLOWED
        );
    }

    #[test]
    fn system_clock_is_after_2020() {
        assert!(SystemClock.now().unix_millis() > 1_577_836_800_000);
    }
}
