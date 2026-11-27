//! JSON error responses shared by every API handler.

use axum::Json;
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use serde_json::json;

/// Deliberate JSON error returned by every API handler.
#[derive(Debug)]
pub(super) enum ApiError {
    /// Request identifier or query parameters are malformed or inconsistent.
    BadRequest(&'static str),
    /// Selected dataset, area or page, or the API route, does not exist.
    NotFound(&'static str),
    /// No database is configured, or the history predates canonical locations.
    Unavailable(&'static str),
    /// Database contents or query failed unexpectedly.
    Internal,
}

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        let (status, message) = match self {
            Self::BadRequest(message) => (StatusCode::BAD_REQUEST, message),
            Self::NotFound(message) => (StatusCode::NOT_FOUND, message),
            Self::Unavailable(message) => (StatusCode::SERVICE_UNAVAILABLE, message),
            Self::Internal => (StatusCode::INTERNAL_SERVER_ERROR, "database request failed"),
        };
        (status, Json(json!({ "error": message }))).into_response()
    }
}

/// Log a database failure and hide its details behind the generic 500.
impl From<sqlx::Error> for ApiError {
    fn from(error: sqlx::Error) -> Self {
        tracing::info!(%error, "database request failed");
        Self::Internal
    }
}

/// Return a JSON 404 for an unmatched API path instead of the SPA index page.
pub(super) async fn api_not_found() -> ApiError {
    ApiError::NotFound("API route not found")
}
