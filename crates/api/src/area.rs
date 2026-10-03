//! Dataset listing and area/encounter HTTP handlers.

use axum::Json;
use axum::extract::rejection::{PathRejection, QueryRejection};
use axum::extract::{Path, Query, State};
use axum::http::StatusCode;
use axum::response::IntoResponse;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sgss_data::model::{Hack, Region};
use sgss_data::scalars::{AreaId, FormId, Level, RateBasisPoints, SlotIndex, SpeciesId};
use sqlx::types::Json as SqlJson;
use sqlx::{FromRow, PgPool};
use tracing::info;
use uuid::Uuid;

use super::AppState;

/// Database identity used to scope every read to one complete producer dataset.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
struct DatasetId(Uuid);

/// Query parameters shared by the dataset-scoped area list.
#[derive(Debug, Deserialize)]
#[expect(
    clippy::redundant_pub_crate,
    reason = "parent-only API visibility; pub is rejected by unreachable_pub"
)]
pub(super) struct AreaListQuery {
    /// Exact dataset row returned by `/api/datasets`.
    dataset_id: Option<Uuid>,
    /// Hack selection, checked against the selected dataset identity.
    hack: Option<Hack>,
    /// Optional producer region, applied in PostgreSQL rather than post-filtered.
    region: Option<Region>,
    /// Requests the optional encounter-presence fact.
    fields: Option<String>,
}

/// Query parameters for a dataset list request.
#[derive(Debug, Deserialize)]
#[expect(
    clippy::redundant_pub_crate,
    reason = "parent-only API visibility; pub is rejected by unreachable_pub"
)]
pub(super) struct DatasetListQuery {
    /// Restrict results to the server-owned publication pointer.
    published: Option<bool>,
}

/// Query parameters for an area detail request.
#[derive(Debug, Deserialize)]
#[expect(
    clippy::redundant_pub_crate,
    reason = "parent-only API visibility; pub is rejected by unreachable_pub"
)]
pub(super) struct AreaDetailQuery {
    /// Exact dataset row returned by `/api/datasets`.
    dataset_id: Option<Uuid>,
    /// Hack selection, checked against the selected dataset identity.
    hack: Option<Hack>,
    /// Explicit request for the published encounter slot group.
    fields: Option<String>,
}

/// One row returned by `/api/datasets`.
#[derive(Debug, FromRow)]
struct DatasetRow {
    /// Database identity.
    id: Uuid,
    /// Producer schema version.
    schema_version: String,
    /// Producer binary or pipeline name.
    producer_name: String,
    /// Producer version.
    producer_version: String,
    /// Hack enum spelling.
    hack: String,
    /// Hack release.
    hack_version: String,
    /// ROM title from the producer dataset.
    rom_title: String,
    /// Four-character ROM game code.
    game_code: String,
}

/// Public producer/game identity returned to a dataset selector.
#[derive(Debug, Serialize)]
struct DatasetView {
    /// Stable selected database identity.
    id: Uuid,
    /// Schema version.
    schema_version: String,
    /// Producer identity.
    producer: ProducerView,
    /// Game identity.
    game: GameView,
}

/// Producer name and version.
#[derive(Debug, Serialize)]
struct ProducerView {
    /// Producer binary or pipeline.
    name: String,
    /// Producer release.
    version: String,
}

/// Hack and source-ROM identity.
#[derive(Debug, Serialize)]
struct GameView {
    /// Hack selected by the producer.
    hack: Hack,
    /// Hack release.
    hack_version: String,
    /// ROM title.
    rom_title: String,
    /// Four-character game code.
    game_code: String,
}

/// Dataset list response.
#[derive(Debug, Serialize)]
#[expect(
    clippy::redundant_pub_crate,
    reason = "parent-only API visibility; pub is rejected by unreachable_pub"
)]
pub(super) struct DatasetList {
    /// Dataset identities; no row count or ordering is promised.
    datasets: Vec<DatasetView>,
}

/// One area available in the selected dataset.
#[derive(Debug, Serialize)]
struct AreaListItem {
    /// Zone-table area identity.
    id: AreaId,
    /// Producer display name; not an identifier.
    name: String,
    /// Producer region classification.
    region: Region,
    /// Whether one or more encounter slots were published, when requested.
    #[serde(skip_serializing_if = "Option::is_none")]
    has_encounters: Option<bool>,
}

/// Area list response.
#[derive(Debug, Serialize)]
#[expect(
    clippy::redundant_pub_crate,
    reason = "parent-only API visibility; pub is rejected by unreachable_pub"
)]
pub(super) struct AreaList {
    /// Matching areas; the service does not promise an order.
    areas: Vec<AreaListItem>,
}

/// One area with the source provenance attached to its name and region.
#[derive(Debug, Serialize)]
struct AreaView {
    /// Zone-table area identity.
    id: AreaId,
    /// Producer display name.
    name: String,
    /// Producer region classification.
    region: Region,
    /// Full producer provenance for the area fact groups.
    provenance: Value,
}

/// One named species/form used by an encounter slot.
#[derive(Debug, Serialize)]
struct SpeciesView {
    /// National Pokédex identity.
    id: SpeciesId,
    /// Producer form id; the v4 schema publishes no separate form-name field.
    form: FormId,
    /// Producer species/form display string.
    name: String,
    /// Provenance for the displayed name.
    provenance: Value,
}

/// One encounter slot exactly as published by the producer.
#[derive(Debug, Serialize)]
struct SlotView {
    /// Source slot identity within its method table.
    slot: SlotIndex,
    /// Producer encounter method.
    method: String,
    /// Producer time-of-day grouping.
    time_of_day: String,
    /// Slot share in integer basis points, not encounter frequency.
    rate_bp: RateBasisPoints,
    /// Species and form identity/name.
    species: SpeciesView,
    /// Minimum published level.
    min_level: Level,
    /// Maximum published level.
    max_level: Level,
}

/// One published encounter table and all of its slot facts.
#[derive(Debug, Serialize)]
struct EncounterTableView {
    /// Producer provenance for the slot group.
    provenance: Value,
    /// Slots retain their source distinctions; no order is promised.
    slots: Vec<SlotView>,
}

/// Area detail response. `None` means the producer published no table for it.
#[derive(Debug, Serialize)]
#[expect(
    clippy::redundant_pub_crate,
    reason = "parent-only API visibility; pub is rejected by unreachable_pub"
)]
pub(super) struct AreaDetail {
    /// Area identity and display facts.
    area: AreaView,
    /// `null` means no encounter record was published; it does not mean none are
    /// possible in the game.
    encounters: Option<EncounterTableView>,
}

/// Dataset list query row.
#[derive(Debug, FromRow)]
struct AreaListRow {
    /// Selected dataset's hack spelling.
    dataset_hack: String,
    /// Optional area id from the left join.
    area_id: Option<i32>,
    /// Optional area display name from the left join.
    name: Option<String>,
    /// Optional region spelling from the left join.
    region: Option<String>,
    /// Whether at least one slot exists when presence was requested.
    has_encounters: bool,
}

/// Joined area, table, slot, and species row for one constant-query detail read.
#[derive(Debug, FromRow)]
struct AreaDetailRow {
    /// Selected dataset's hack spelling.
    dataset_hack: String,
    /// Optional zone id; absent means this dataset does not contain the area.
    area_id: Option<i32>,
    /// Optional display name.
    area_name: Option<String>,
    /// Optional region spelling.
    area_region: Option<String>,
    /// Complete area provenance array.
    area_provenance: Option<SqlJson<Value>>,
    /// Complete encounter-table provenance array, if a table was published.
    encounter_provenance: Option<SqlJson<Value>>,
    /// Slot identity, absent on the left-join marker row.
    slot_index: Option<i16>,
    /// Method spelling.
    method: Option<String>,
    /// Time-of-day spelling.
    time_of_day: Option<String>,
    /// Integer slot share in basis points.
    rate_bp: Option<i16>,
    /// National Pokédex id.
    species_id: Option<i16>,
    /// Producer form id.
    form_id: Option<i16>,
    /// Lowest level.
    min_level: Option<i16>,
    /// Highest level.
    max_level: Option<i16>,
    /// Species/form display name.
    species_name: Option<String>,
    /// Producer provenance for the displayed species name.
    species_provenance: Option<SqlJson<Value>>,
}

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
    /// Database is not configured.
    Unavailable,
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

/// List imported identities, optionally restricted to each hack's publication.
#[expect(
    clippy::redundant_pub_crate,
    reason = "parent-only API visibility; pub is rejected by unreachable_pub"
)]
pub(super) async fn list_datasets(
    State(state): State<AppState>,
    query: Result<Query<DatasetListQuery>, QueryRejection>,
) -> Result<Json<DatasetList>, ApiError> {
    let Query(query) =
        query.map_err(|_| ApiError::BadRequest("invalid dataset query parameters"))?;
    let pool = require_pool(&state)?;
    let rows = if query.published == Some(true) {
        sqlx::query_as::<_, DatasetRow>(
            "SELECT d.id, d.schema_version, d.producer_name, d.producer_version, d.hack,
                    d.hack_version, d.rom_title, d.game_code
             FROM published_datasets p
             JOIN datasets d ON d.id = p.dataset_id AND d.hack = p.hack",
        )
        .fetch_all(pool)
        .await
    } else {
        sqlx::query_as::<_, DatasetRow>(
            "SELECT id, schema_version, producer_name, producer_version, hack,
                    hack_version, rom_title, game_code
             FROM datasets",
        )
        .fetch_all(pool)
        .await
    }
    .map_err(|error| {
        info!(%error, "dataset list query failed");
        ApiError::Internal
    })?;

    let datasets = rows
        .into_iter()
        .map(|row| {
            Ok(DatasetView {
                id: row.id,
                schema_version: row.schema_version,
                producer: ProducerView {
                    name: row.producer_name,
                    version: row.producer_version,
                },
                game: GameView {
                    hack: parse_hack(&row.hack)?,
                    hack_version: row.hack_version,
                    rom_title: row.rom_title,
                    game_code: row.game_code,
                },
            })
        })
        .collect::<Result<Vec<_>, ApiError>>()?;

    Ok(Json(DatasetList { datasets }))
}

/// List areas for one explicit dataset/hack pair, filtering the region in SQL.
#[expect(
    clippy::redundant_pub_crate,
    reason = "parent-only API visibility; pub is rejected by unreachable_pub"
)]
pub(super) async fn list_areas(
    State(state): State<AppState>,
    query: Result<Query<AreaListQuery>, QueryRejection>,
) -> Result<Json<AreaList>, ApiError> {
    let Query(query) = query.map_err(|_| ApiError::BadRequest("invalid area query parameters"))?;
    let dataset_id = DatasetId(
        query
            .dataset_id
            .ok_or(ApiError::BadRequest("dataset_id is required"))?,
    );
    let hack = query.hack.ok_or(ApiError::BadRequest("hack is required"))?;
    let include_encounter_presence = match query.fields.as_deref() {
        None => false,
        Some("encounter_presence") => true,
        Some(_) => return Err(ApiError::BadRequest("unsupported area fields")),
    };
    let pool = require_pool(&state)?;

    let rows = match query.region {
        Some(region) => {
            sqlx::query_as::<_, AreaListRow>(
                "SELECT d.hack AS dataset_hack, a.area_id, a.name, a.region,
                        CASE WHEN $3 THEN EXISTS (
                            SELECT 1 FROM encounter_slots s
                            WHERE s.dataset_id = d.id AND s.area_id = a.area_id
                        ) ELSE FALSE END AS has_encounters
                 FROM datasets d
                 LEFT JOIN areas a
                   ON a.dataset_id = d.id AND a.region = $2
                 WHERE d.id = $1",
            )
            .bind(dataset_id.0)
            .bind(region_text(region))
            .bind(include_encounter_presence)
            .fetch_all(pool)
            .await
        }
        None => {
            sqlx::query_as::<_, AreaListRow>(
                "SELECT d.hack AS dataset_hack, a.area_id, a.name, a.region,
                        CASE WHEN $2 THEN EXISTS (
                            SELECT 1 FROM encounter_slots s
                            WHERE s.dataset_id = d.id AND s.area_id = a.area_id
                        ) ELSE FALSE END AS has_encounters
                 FROM datasets d
                 LEFT JOIN areas a ON a.dataset_id = d.id
                 WHERE d.id = $1",
            )
            .bind(dataset_id.0)
            .bind(include_encounter_presence)
            .fetch_all(pool)
            .await
        }
    }
    .map_err(|error| {
        info!(%error, "area list query failed");
        ApiError::Internal
    })?;

    let Some(first) = rows.first() else {
        return Err(ApiError::NotFound("dataset not found"));
    };
    let selected_hack = first.dataset_hack.clone();
    require_matching_hack(&selected_hack, hack)?;

    let mut areas = Vec::with_capacity(rows.len());
    for row in rows {
        if row.dataset_hack != selected_hack {
            return Err(ApiError::Internal);
        }
        match (row.area_id, row.name, row.region) {
            (Some(area_id), Some(name), Some(region)) => areas.push(AreaListItem {
                id: area_id_from_database(area_id)?,
                name,
                region: parse_region(&region)?,
                has_encounters: include_encounter_presence.then_some(row.has_encounters),
            }),
            (None, None, None) => {}
            _ => return Err(ApiError::Internal),
        }
    }

    Ok(Json(AreaList { areas }))
}

/// Read one area's slots with a fixed joined query and explicit slot intent.
#[expect(
    clippy::redundant_pub_crate,
    reason = "parent-only API visibility; pub is rejected by unreachable_pub"
)]
pub(super) async fn area_detail(
    State(state): State<AppState>,
    path: Result<Path<String>, PathRejection>,
    query: Result<Query<AreaDetailQuery>, QueryRejection>,
) -> Result<Json<AreaDetail>, ApiError> {
    let Path(raw_area_id) = path.map_err(|_| ApiError::BadRequest("invalid area id"))?;
    let numeric_area_id = raw_area_id
        .parse::<u16>()
        .map_err(|_| ApiError::BadRequest("area id must be an integer from 0 to 65535"))?;
    let area_id = AreaId::try_from(u64::from(numeric_area_id))
        .map_err(|_| ApiError::BadRequest("area id is outside the producer schema range"))?;
    let Query(query) = query.map_err(|_| ApiError::BadRequest("invalid area query parameters"))?;
    let dataset_id = DatasetId(
        query
            .dataset_id
            .ok_or(ApiError::BadRequest("dataset_id is required"))?,
    );
    let hack = query.hack.ok_or(ApiError::BadRequest("hack is required"))?;
    if query.fields.as_deref() != Some("slots") {
        return Err(ApiError::BadRequest("fields=slots is required"));
    }
    let pool = require_pool(&state)?;

    let rows = sqlx::query_as::<_, AreaDetailRow>(
        "SELECT d.hack AS dataset_hack,
                a.area_id, a.name AS area_name, a.region AS area_region,
                a.provenance AS area_provenance,
                t.provenance AS encounter_provenance,
                s.slot_index, s.method, s.time_of_day, s.rate_bp,
                s.species_id, s.form_id, s.min_level, s.max_level,
                sp.name AS species_name, sp.name_provenance AS species_provenance
         FROM datasets d
         LEFT JOIN areas a
           ON a.dataset_id = d.id AND a.area_id = $2
         LEFT JOIN encounter_tables t
           ON t.dataset_id = a.dataset_id AND t.area_id = a.area_id
         LEFT JOIN encounter_slots s
           ON s.dataset_id = t.dataset_id AND s.area_id = t.area_id
         LEFT JOIN species_forms sp
           ON sp.dataset_id = s.dataset_id
          AND sp.species_id = s.species_id AND sp.form_id = s.form_id
         WHERE d.id = $1",
    )
    .bind(dataset_id.0)
    .bind(i32::from(area_id.get()))
    .fetch_all(pool)
    .await
    .map_err(|error| {
        info!(%error, "area detail query failed");
        ApiError::Internal
    })?;

    let row_count = rows.len();
    let mut rows = rows.into_iter();
    let Some(mut first) = rows.next() else {
        return Err(ApiError::NotFound("dataset not found"));
    };
    require_matching_hack(&first.dataset_hack, hack)?;
    let area = area_from_row(&mut first)?;
    let encounter_provenance = first
        .encounter_provenance
        .take()
        .map(|provenance| provenance.0);

    let mut slots = Vec::with_capacity(row_count);
    if let Some(slot) = slot_from_row(first)? {
        slots.push(slot);
    }
    for row in rows {
        if row.dataset_hack != hack.as_str() || row.area_id != Some(i32::from(area.id.get())) {
            return Err(ApiError::Internal);
        }
        if let Some(slot) = slot_from_row(row)? {
            slots.push(slot);
        }
    }

    let encounters =
        encounter_provenance.map(|provenance| EncounterTableView { provenance, slots });
    Ok(Json(AreaDetail { area, encounters }))
}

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

/// Require PostgreSQL for data routes without making health depend on it.
fn require_pool(state: &AppState) -> Result<&PgPool, ApiError> {
    state.pool.as_ref().ok_or(ApiError::Unavailable)
}

/// Convert the producer hack identity spelling read from PostgreSQL.
fn parse_hack(value: &str) -> Result<Hack, ApiError> {
    match value {
        "sacred_gold" => Ok(Hack::SacredGold),
        "storm_silver" => Ok(Hack::StormSilver),
        _ => Err(ApiError::Internal),
    }
}

/// Convert the producer region spelling read from PostgreSQL.
fn parse_region(value: &str) -> Result<Region, ApiError> {
    match value {
        "johto" => Ok(Region::Johto),
        "kanto" => Ok(Region::Kanto),
        "postgame" => Ok(Region::Postgame),
        _ => Err(ApiError::Internal),
    }
}

/// Return a producer enum's SQL spelling without allocating a formatted string.
const fn region_text(region: Region) -> &'static str {
    match region {
        Region::Johto => "johto",
        Region::Kanto => "kanto",
        Region::Postgame => "postgame",
    }
}

/// Reject a dataset/hack pair that selects different producer identities.
fn require_matching_hack(value: &str, selected: Hack) -> Result<(), ApiError> {
    if value == selected.as_str() {
        Ok(())
    } else {
        Err(ApiError::BadRequest("hack does not match dataset_id"))
    }
}

/// Convert the producer's full area-id range from its PostgreSQL representation.
fn area_id_from_database(value: i32) -> Result<AreaId, ApiError> {
    let value = u64::try_from(value).map_err(|_| ApiError::Internal)?;
    AreaId::try_from(value).map_err(|_| ApiError::Internal)
}

/// Build an area response from the first joined row.
fn area_from_row(row: &mut AreaDetailRow) -> Result<AreaView, ApiError> {
    let area_id = row
        .area_id
        .take()
        .ok_or(ApiError::NotFound("area not found in selected dataset"))?;
    let name = row
        .area_name
        .take()
        .ok_or(ApiError::NotFound("area not found in selected dataset"))?;
    let region = row
        .area_region
        .take()
        .ok_or(ApiError::NotFound("area not found in selected dataset"))?;
    let provenance = row
        .area_provenance
        .take()
        .ok_or(ApiError::NotFound("area not found in selected dataset"))?;

    Ok(AreaView {
        id: area_id_from_database(area_id)?,
        name,
        region: parse_region(&region)?,
        provenance: provenance.0,
    })
}

/// Convert one database slot row, or identify the left-join marker row.
fn slot_from_row(row: AreaDetailRow) -> Result<Option<SlotView>, ApiError> {
    if row.slot_index.is_none()
        && row.method.is_none()
        && row.time_of_day.is_none()
        && row.rate_bp.is_none()
        && row.species_id.is_none()
        && row.form_id.is_none()
        && row.min_level.is_none()
        && row.max_level.is_none()
        && row.species_name.is_none()
        && row.species_provenance.is_none()
    {
        return Ok(None);
    }

    let (
        Some(slot),
        Some(method),
        Some(time_of_day),
        Some(rate_bp),
        Some(species),
        Some(form),
        Some(min_level),
        Some(max_level),
        Some(species_name),
        Some(species_provenance),
    ) = (
        row.slot_index,
        row.method,
        row.time_of_day,
        row.rate_bp,
        row.species_id,
        row.form_id,
        row.min_level,
        row.max_level,
        row.species_name,
        row.species_provenance,
    )
    else {
        return Err(ApiError::Internal);
    };

    Ok(Some(SlotView {
        slot: domain_value(slot)?,
        method,
        time_of_day,
        rate_bp: domain_value(rate_bp)?,
        species: SpeciesView {
            id: domain_value(species)?,
            form: domain_value(form)?,
            name: species_name,
            provenance: species_provenance.0,
        },
        min_level: domain_value(min_level)?,
        max_level: domain_value(max_level)?,
    }))
}

/// Convert a checked PostgreSQL integer into a producer-owned bounded quantity.
fn domain_value<T>(value: i16) -> Result<T, ApiError>
where
    T: TryFrom<u64>,
{
    let value = u64::try_from(value).map_err(|_| ApiError::Internal)?;
    T::try_from(value).map_err(|_| ApiError::Internal)
}

#[cfg(test)]
mod tests {
    //! Query parsing and deliberate API errors that do not need PostgreSQL.

    use std::path::PathBuf;

    use axum::body::Body;
    use axum::http::{Request, StatusCode};
    use serde_json::Value;
    use tower::ServiceExt as _;

    use crate::{AppState, DEFAULT_STATIC_DIR, router};

    /// Send one request through the production router and decode its JSON body.
    async fn request(path: &str) -> (StatusCode, Option<Value>) {
        let app = router(AppState { pool: None }, &PathBuf::from(DEFAULT_STATIC_DIR));
        let request = Request::builder().uri(path).body(Body::empty()).ok();
        let response = match request {
            Some(request) => app.oneshot(request).await.ok(),
            None => None,
        };
        let Some(response) = response else {
            return (StatusCode::INTERNAL_SERVER_ERROR, None);
        };
        let status = response.status();
        let body = axum::body::to_bytes(response.into_body(), 65_536)
            .await
            .ok()
            .and_then(|bytes| serde_json::from_slice(&bytes).ok());
        (status, body)
    }

    /// Missing selection intent is a JSON client error even without a database.
    #[tokio::test]
    async fn area_list_rejects_missing_selection_as_json() {
        let (status, body) = request("/api/areas").await;
        assert_eq!(status, StatusCode::BAD_REQUEST);
        assert_eq!(
            body,
            Some(serde_json::json!({"error":"dataset_id is required"}))
        );
    }

    /// Unknown API routes are not answered by the SPA static-file fallback.
    #[tokio::test]
    async fn unknown_api_route_is_json_not_html() {
        let (status, body) = request("/api/not-a-route").await;
        assert_eq!(status, StatusCode::NOT_FOUND);
        assert_eq!(
            body,
            Some(serde_json::json!({"error":"API route not found"}))
        );
    }

    /// The area path parser rejects values outside the producer's 16-bit domain.
    #[tokio::test]
    async fn area_path_rejects_non_numeric_ids() {
        let (status, body) = request("/api/areas/not-a-number?dataset_id=00000000-0000-0000-0000-000000000000&hack=sacred_gold&fields=slots").await;
        assert_eq!(status, StatusCode::BAD_REQUEST);
        assert_eq!(
            body,
            Some(serde_json::json!({"error":"area id must be an integer from 0 to 65535"}))
        );
    }

    /// Area IDs beyond the producer's 16-bit range are JSON client errors.
    #[tokio::test]
    async fn area_path_rejects_ids_above_u16() {
        let (status, body) = request(
            "/api/areas/65536?dataset_id=00000000-0000-0000-0000-000000000000&hack=sacred_gold&fields=slots",
        )
        .await;
        assert_eq!(status, StatusCode::BAD_REQUEST);
        assert_eq!(
            body,
            Some(serde_json::json!({
                "error": "area id must be an integer from 0 to 65535"
            }))
        );
    }

    /// A malformed dataset UUID is rejected before any pool access.
    #[tokio::test]
    async fn area_list_rejects_malformed_dataset_id_as_json() {
        let (status, body) = request("/api/areas?dataset_id=not-a-uuid&hack=sacred_gold").await;
        assert_eq!(status, StatusCode::BAD_REQUEST);
        assert_eq!(
            body,
            Some(serde_json::json!({
                "error": "invalid area query parameters"
            }))
        );
    }

    /// Detail requires explicit slot intent rather than silently changing the response.
    #[tokio::test]
    async fn area_detail_requires_fields_slots() {
        let (status, body) = request(
            "/api/areas/0?dataset_id=00000000-0000-0000-0000-000000000000&hack=sacred_gold",
        )
        .await;
        assert_eq!(status, StatusCode::BAD_REQUEST);
        assert_eq!(
            body,
            Some(serde_json::json!({"error": "fields=slots is required"}))
        );
    }
}
