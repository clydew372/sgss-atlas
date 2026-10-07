//! JSON error responses shared by every API handler.

use axum::Json;
use axum::http::StatusCode;
use axum::response::IntoResponse;
use serde::Serialize;

/// Deliberate JSON error returned by every API handler.
#[derive(Debug)]
#[expect(
    clippy::redundant_pub_crate,
    reason = "parent-only API visibility; pub is rejected by unreachable_pub"
)]
pub(super) enum ApiError {
    /// Request identifier or query parameters are malformed or inconsistent.
    BadRequest(&'static str),
    /// Selected dataset or area does not exist.
    NotFound(&'static str),
    /// Database is not configured, or history predates canonical projections.
    Unavailable,
    /// Dataset exists but has no current-v9 location projection.
    CanonicalLocationsUnavailable,
    /// Database contents or query failed unexpectedly.
    Internal,
}

impl IntoResponse for ApiError {
    fn into_response(self) -> axum::response::Response {
        let (status, message) = match self {
            Self::BadRequest(message) => (StatusCode::BAD_REQUEST, message),
            Self::NotFound(message) => (StatusCode::NOT_FOUND, message),
            Self::Unavailable => (
                StatusCode::SERVICE_UNAVAILABLE,
                "database is not configured",
            ),
            Self::CanonicalLocationsUnavailable => (
                StatusCode::SERVICE_UNAVAILABLE,
                "canonical locations require a v9 import",
            ),
            Self::Internal => (StatusCode::INTERNAL_SERVER_ERROR, "database request failed"),
        };
        (status, Json(ErrorBody { error: message })).into_response()
    }
}

/// Stable JSON body for an API error.
#[derive(Debug, Serialize)]
struct ErrorBody {
    /// Human-readable error safe to return to the client.
    error: &'static str,
}

/// Log a database failure at INFO and map it to the generic API error.
macro_rules! database_failure {
    ($error:expr, $message:literal) => {{
        let error = $error;
        tracing::info!(%error, $message);
        $crate::error::ApiError::Internal
    }};
}
pub(crate) use database_failure;

/// Return a JSON 404 for an unmatched API path instead of the SPA index page.
#[expect(
    clippy::redundant_pub_crate,
    reason = "parent-only API visibility; pub is rejected by unreachable_pub"
)]
pub(super) async fn api_not_found() -> impl IntoResponse {
    (
        StatusCode::NOT_FOUND,
        Json(ErrorBody {
            error: "API route not found",
        }),
    )
}
