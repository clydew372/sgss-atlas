//! HTTP API for SGSS Atlas.
//!
//! Routes for liveness, readiness, dataset browsing, and binary identity, with static-asset fallback.

mod area;
mod error;

use std::env;
use std::net::SocketAddr;
use std::path::PathBuf;
use std::time::Duration;

use anyhow::Context as _;
use axum::extract::State;
use axum::http::StatusCode;
use axum::routing::get;
use axum::{Json, Router};
use serde_json::{Value, json};
use sgss_domain::ServiceIdentity;
use sqlx::PgPool;
use sqlx::postgres::PgPoolOptions;
use tokio::net::TcpListener;
use tower_http::services::{ServeDir, ServeFile};
use tower_http::trace::TraceLayer;
use tracing::info;
use tracing_subscriber::EnvFilter;
use tracing_subscriber::layer::SubscriberExt as _;
use tracing_subscriber::util::SubscriberInitExt as _;

/// Static asset root used when `SGSS_STATIC_DIR` is unset. This is where
/// `vite build` writes, per `vite.config.ts`.
pub const DEFAULT_STATIC_DIR: &str = "dist";

/// Shared state handed to every handler.
#[derive(Debug, Clone)]
pub struct AppState {
    /// PostgreSQL pool, or `None` when no database is configured. Liveness
    /// remains available without a database; readiness does not.
    pub pool: Option<PgPool>,
}

impl AppState {
    /// Require PostgreSQL for data routes without making health depend on it.
    pub(crate) fn require_pool(&self) -> Result<&PgPool, error::ApiError> {
        self.pool
            .as_ref()
            .ok_or(error::ApiError::Unavailable("database is not configured"))
    }
}

/// Build the application router.
///
/// `static_dir` is served as a fallback so a single container can host the
/// built frontend beside the API.
pub fn router(state: AppState, static_dir: &PathBuf) -> Router {
    let api = Router::new()
        .route("/health", get(|| async { Json(json!({ "status": "ok" })) }))
        .route("/version", get(version))
        .route("/ready", get(ready))
        .route("/datasets", get(area::list_datasets))
        .route("/areas/{id}", get(area::area_detail))
        .route("/locations", get(area::location::location_index))
        .route("/locations/{page_id}", get(area::location::location_detail))
        .fallback(error::api_not_found)
        .with_state(state);

    let index = static_dir.join("index.html");
    Router::new()
        .nest("/api", api)
        .fallback_service(ServeDir::new(static_dir).fallback(ServeFile::new(index)))
        .layer(TraceLayer::new_for_http())
}

/// Report the version and commit of the running binary.
async fn version() -> Json<ServiceIdentity> {
    Json(ServiceIdentity::current())
}

/// Report readiness only when the database answers a probe query.
async fn ready(State(state): State<AppState>) -> (StatusCode, Json<Value>) {
    let Some(pool) = state.pool.as_ref() else {
        let body = json!({ "status": "unconfigured", "database": "absent" });
        return (StatusCode::SERVICE_UNAVAILABLE, Json(body));
    };
    match sqlx::query("SELECT 1").execute(pool).await {
        Ok(_) => {
            let body = json!({ "status": "ok", "database": "reachable" });
            (StatusCode::OK, Json(body))
        }
        Err(error) => {
            info!(%error, "readiness probe failed");
            let body = json!({ "status": "degraded", "database": "unreachable" });
            (StatusCode::SERVICE_UNAVAILABLE, Json(body))
        }
    }
}

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    tracing_subscriber::registry()
        .with(EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new("info")))
        .with(tracing_subscriber::fmt::layer().json())
        .init();

    let bind_address = env::var("SGSS_BIND").unwrap_or_else(|_| "127.0.0.1:8080".to_owned());
    let address: SocketAddr = bind_address
        .parse()
        .with_context(|| format!("SGSS_BIND is not a socket address: {bind_address}"))?;
    let static_dir = env::var("SGSS_STATIC_DIR").unwrap_or_else(|_| DEFAULT_STATIC_DIR.to_owned());

    let pool = if let Ok(database_url) = env::var("DATABASE_URL") {
        let pool = PgPoolOptions::new()
            .max_connections(8)
            .acquire_timeout(Duration::from_secs(5))
            .connect(&database_url)
            .await
            .context("connecting to PostgreSQL")?;
        sgss_api::migrate_database(&pool)
            .await
            .context("applying Atlas database migrations")?;
        Some(pool)
    } else {
        info!("DATABASE_URL unset; starting without a database");
        None
    };
    let app = router(AppState { pool }, &PathBuf::from(static_dir));

    let listener = TcpListener::bind(address)
        .await
        .with_context(|| format!("binding {address}"))?;
    info!(addr = %address, "listening");
    axum::serve(listener, app)
        .with_graceful_shutdown(shutdown_signal())
        .await
        .context("serving")
}

/// Wait for SIGINT or, on Unix, SIGTERM. Registration failure also ends the wait.
async fn shutdown_signal() {
    #[cfg(unix)]
    let terminate = async {
        use tokio::signal::unix::{SignalKind, signal};
        match signal(SignalKind::terminate()) {
            Ok(mut stream) => {
                stream.recv().await;
            }
            Err(error) => info!(%error, "SIGTERM handler failed"),
        }
    };
    #[cfg(not(unix))]
    let terminate = std::future::pending::<()>();

    tokio::select! {
        result = tokio::signal::ctrl_c() => {
            if let Err(error) = result {
                info!(%error, "SIGINT handler failed");
            }
        }
        () = terminate => {}
    }
    info!("shutdown signal received");
}

#[cfg(test)]
mod tests;
