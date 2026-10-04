//! Dataset listing and area/encounter HTTP handlers.

use axum::Json;
use axum::extract::rejection::{PathRejection, QueryRejection};
use axum::extract::{Path, Query, State};
use axum::http::StatusCode;
use axum::response::IntoResponse;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sgss_data::model::{
    EncounterSource, GuideScope, Hack, LocationCoverage, LocationIdentity, LocationPageRole,
    LocationSourceKind, Region,
};
use sgss_data::provenance::FieldOrigin;
use sgss_data::scalars::{AreaId, FormId, Level, RateBasisPoints, SlotIndex, SpeciesId};
use sqlx::types::Json as SqlJson;
use sqlx::{FromRow, PgPool, Postgres, Transaction};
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

/// Query parameters for the scoped catalog index.
#[derive(Debug, Deserialize)]
#[expect(
    clippy::redundant_pub_crate,
    reason = "parent-only API visibility; pub is rejected by unreachable_pub"
)]
pub(super) struct LocationIndexQuery {
    /// Dataset identity selected by the consumer.
    dataset_id: Option<Uuid>,
    /// Hack that must match the selected dataset identity.
    hack: Option<Hack>,
}

/// Query parameters for one complete article detail read.
#[derive(Debug, Deserialize)]
#[expect(
    clippy::redundant_pub_crate,
    reason = "parent-only API visibility; pub is rejected by unreachable_pub"
)]
pub(super) struct LocationDetailQuery {
    /// Dataset identity selected by the consumer.
    dataset_id: Option<Uuid>,
    /// Hack that must match the selected dataset identity.
    hack: Option<Hack>,
    /// Exact producer revision to pin.
    revision_id: Option<String>,
    /// Requested fact groups; detail requires `slots`.
    fields: Option<String>,
}

/// A validated producer page identity.
#[derive(Debug, Clone, Copy)]
struct LocationPageId(u32);

impl LocationPageId {
    /// Convert a persisted positive producer page id.
    fn from_database(value: i64) -> Result<Self, ApiError> {
        let value = u32::try_from(value).map_err(|_| ApiError::Internal)?;
        if value == 0 {
            return Err(ApiError::Internal);
        }
        Ok(Self(value))
    }
    /// Parse a bounded producer page id from the route.
    fn parse(value: &str) -> Result<Self, ApiError> {
        let parsed = value
            .parse::<u32>()
            .map_err(|_| ApiError::BadRequest("page_id must be an integer from 1 to 4294967295"))?;
        if parsed == 0 {
            return Err(ApiError::BadRequest(
                "page_id must be an integer from 1 to 4294967295",
            ));
        }
        Ok(Self(parsed))
    }
}

/// A validated revision identity retained as its exact decimal spelling.
#[derive(Debug, Clone)]
struct LocationRevisionId(String);

impl LocationRevisionId {
    /// Parse canonical unsigned decimal revision text.
    fn parse(value: String) -> Result<Self, ApiError> {
        let parsed = value
            .parse::<u64>()
            .map_err(|_| ApiError::BadRequest("revision_id must be a canonical decimal u64"))?;
        if parsed.to_string() != value {
            return Err(ApiError::BadRequest(
                "revision_id must be a canonical decimal u64",
            ));
        }
        Ok(Self(value))
    }
}

/// An opaque section identity scoped to one page revision.
#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
#[serde(transparent)]
struct LocationSectionId(u32);

/// One geographic heading and its exact producer area membership.
#[derive(Debug, Serialize, Deserialize)]
struct LocationSectionSummary {
    /// Producer section identifier.
    section_id: u32,
    /// Geographic heading path, retaining producer hierarchy.
    heading_path: Vec<String>,
    /// Producer's coverage state.
    coverage: LocationCoverage,
    /// Whether the guide scope includes this section.
    guide_scope: GuideScope,
    /// Exact zone identities belonging to this section.
    area_ids: Vec<AreaId>,
}

/// A page summary; revision identity remains a decimal string.
#[derive(Debug, Serialize, Deserialize)]
struct LocationSummary {
    /// `MediaWiki` article identity.
    page_id: u32,
    /// Exact page revision as decimal text.
    revision_id: String,
    /// Canonical article title.
    canonical_title: String,
    /// Source permalink for the article.
    permalink: String,
    /// Producer classification of the page.
    role: LocationPageRole,
    /// Producer's coverage state.
    coverage: LocationCoverage,
    /// Every zone assigned to this page.
    area_ids: Vec<AreaId>,
    /// Ordered summary of article sections.
    sections: Vec<LocationSectionSummary>,
}

/// One producer area listed with its table-presence fact.
#[derive(Debug, Serialize)]
struct LocationAreaSummary {
    /// Exact ROM zone identifier.
    id: AreaId,
    /// Display name extracted from the ROM.
    rom_name: String,
    /// Producer region classification.
    region: Region,
    /// Matrix/event resource members selected by the zone.
    rom_map: RomMapView,
    /// Tagged canonical identity state.
    location_identity: LocationIdentity,
    /// Tagged encounter-table source state.
    encounter_source: EncounterSource,
    /// True only when at least one source slot exists.
    has_encounters: bool,
}

/// Canonical pages and every raw zone for one explicit dataset.
#[derive(Debug, Serialize)]
#[expect(
    clippy::redundant_pub_crate,
    reason = "parent-only API visibility; pub is rejected by unreachable_pub"
)]
pub(super) struct LocationIndex {
    /// Catalog pages in producer order.
    pages: Vec<LocationSummary>,
    /// Every raw zone in the selected dataset.
    areas: Vec<LocationAreaSummary>,
}

/// One section including its field-origin records.
#[derive(Debug, Serialize, Deserialize)]
struct LocationSectionView {
    /// Producer section identity.
    section_id: LocationSectionId,
    /// Hierarchical geographic heading path.
    heading_path: Vec<String>,
    /// Producer's coverage state.
    coverage: LocationCoverage,
    /// Guide-inclusion state.
    guide_scope: GuideScope,
    /// Exact zones attached to this section.
    area_ids: Vec<AreaId>,
    /// Field origins for the section facts.
    provenance: Vec<FieldOrigin>,
}

/// Complete article metadata requested by the browser.
#[derive(Debug, Serialize)]
struct LocationPageView {
    /// `MediaWiki` article identity.
    page_id: u32,
    /// `MediaWiki` namespace id.
    namespace: u16,
    /// Canonical article title.
    canonical_title: String,
    /// Exact page revision as decimal text.
    revision_id: String,
    /// Source permalink for the article.
    permalink: String,
    /// Kind of archived source artifact.
    source_kind: LocationSourceKind,
    /// Repository-relative source artifact path.
    source_path: String,
    /// SHA-256 of the source artifact.
    source_sha256: String,
    /// Repository-relative readable-source path.
    readable_path: String,
    /// SHA-256 of the readable source.
    readable_sha256: String,
    /// Producer classification of the page.
    role: LocationPageRole,
    /// Producer's coverage state.
    coverage: LocationCoverage,
    /// Every zone assigned to this page.
    area_ids: Vec<AreaId>,
    /// Ordered section facts with provenance.
    sections: Vec<LocationSectionView>,
    /// Field origins for page-level facts.
    provenance: Vec<FieldOrigin>,
}

/// Complete page detail and all independently preserved member encounters.
#[derive(Debug, Serialize)]
#[expect(
    clippy::redundant_pub_crate,
    reason = "parent-only API visibility; pub is rejected by unreachable_pub"
)]
pub(super) struct LocationPageDetail {
    /// Pinned article metadata and sections.
    page: LocationPageView,
    /// Exact area detail for each page member.
    areas: Vec<AreaDetail>,
}

impl LocationSectionView {
    /// Remove detail provenance while retaining selector-relevant facts.
    fn summary(&self) -> LocationSectionSummary {
        LocationSectionSummary {
            section_id: self.section_id.0,
            heading_path: self.heading_path.clone(),
            coverage: self.coverage.clone(),
            guide_scope: self.guide_scope.clone(),
            area_ids: self.area_ids.clone(),
        }
    }
}

/// SQL projection for dataset and catalog presence.
#[derive(Debug, FromRow)]
struct LocationCatalogIdentityRow {
    /// Selected dataset's hack spelling.
    hack: String,
    /// Whether its v9 catalog exists.
    has_catalog: bool,
}

/// SQL projection for one index article.
#[derive(Debug, FromRow)]
struct LocationPageIndexRow {
    /// `MediaWiki` page identity.
    page_id: i64,
    /// Exact producer revision as decimal text.
    revision_id: String,
    /// Canonical article title.
    canonical_title: String,
    /// Article permalink.
    permalink: String,
    /// Producer page role spelling.
    role: String,
    /// Tagged article coverage.
    coverage: SqlJson<Value>,
    /// Exact member area ids.
    area_ids: SqlJson<Value>,
    /// Ordered section summary JSON.
    sections: SqlJson<Value>,
}

/// SQL projection for one raw area in the location index.
#[derive(Debug, FromRow)]
struct LocationAreaIndexRow {
    /// ROM zone identity.
    area_id: i32,
    /// ROM display name.
    rom_name: String,
    /// Producer region spelling.
    region: String,
    /// Selected ROM matrix archive member.
    rom_matrix_member: Option<i32>,
    /// Selected ROM event archive member.
    rom_event_member: Option<i32>,
    /// Tagged canonical identity state.
    location_identity: Option<SqlJson<Value>>,
    /// Tagged encounter source state.
    encounter_source: Option<SqlJson<Value>>,
    /// Whether any encounter slot exists.
    has_encounters: bool,
}

/// SQL projection for one pinned page detail.
#[derive(Debug, FromRow)]
struct LocationPageDetailRow {
    /// Selected dataset's hack spelling.
    dataset_hack: String,
    /// Whether its v9 catalog exists.
    has_catalog: bool,
    /// Matched `MediaWiki` page identity.
    page_id: Option<i64>,
    /// `MediaWiki` namespace.
    namespace: Option<i32>,
    /// Canonical article title.
    canonical_title: Option<String>,
    /// Exact producer revision as decimal text.
    revision_id: Option<String>,
    /// Article permalink.
    permalink: Option<String>,
    /// Archived source artifact kind.
    source_kind: Option<String>,
    /// Repository-relative source artifact path.
    source_path: Option<String>,
    /// SHA-256 of the source artifact.
    source_sha256: Option<String>,
    /// Repository-relative readable-source path.
    readable_path: Option<String>,
    /// SHA-256 of the readable source.
    readable_sha256: Option<String>,
    /// Producer page role spelling.
    role: Option<String>,
    /// Tagged page coverage.
    coverage: Option<SqlJson<Value>>,
    /// Exact member area ids.
    area_ids: Option<SqlJson<Value>>,
    /// Field origins for page facts.
    provenance: Option<SqlJson<Value>>,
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
    /// Place-name retained from the ROM.
    rom_name: String,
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

/// ROM map resources selected by one zone header.
#[derive(Debug, Serialize)]
struct RomMapView {
    /// ROM matrix archive member.
    matrix_member: u16,
    /// ROM event archive member.
    event_member: u16,
}

/// One area with source status and provenance attached to its identity.
#[derive(Debug, Serialize)]
struct AreaView {
    /// Zone-table area identity.
    id: AreaId,
    /// Place-name retained from the ROM.
    rom_name: String,
    /// Producer region classification.
    region: Region,
    /// ROM matrix and event resource members.
    rom_map: RomMapView,
    /// Canonical identity, kept separate from the ROM display name.
    location_identity: LocationIdentity,
    /// Producer's encounter header disposition.
    encounter_source: EncounterSource,
    /// Full producer provenance for area fact groups.
    provenance: Vec<FieldOrigin>,
}

/// One named species/form used by an encounter slot.
#[derive(Debug, Serialize)]
struct SpeciesView {
    /// National Pokédex identity.
    id: SpeciesId,
    /// Producer form id; `name` carries the species/form display string.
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
    /// Optional ROM display name from the left join.
    rom_name: Option<String>,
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
    /// Optional ROM display name.
    area_rom_name: Option<String>,
    /// Optional region spelling.
    area_region: Option<String>,
    /// ROM map matrix member.
    rom_matrix_member: Option<i32>,
    /// ROM map event member.
    rom_event_member: Option<i32>,
    /// Tagged canonical identity.
    area_location_identity: Option<SqlJson<Value>>,
    /// Tagged encounter source disposition.
    area_encounter_source: Option<SqlJson<Value>>,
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
                "SELECT d.hack AS dataset_hack, a.area_id, a.rom_name, a.region,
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
                "SELECT d.hack AS dataset_hack, a.area_id, a.rom_name, a.region,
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
        match (row.area_id, row.rom_name, row.region) {
            (Some(area_id), Some(rom_name), Some(region)) => areas.push(AreaListItem {
                id: area_id_from_database(area_id)?,
                rom_name,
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
                a.area_id, a.rom_name AS area_rom_name, a.region AS area_region,
                a.rom_matrix_member, a.rom_event_member,
                a.location_identity AS area_location_identity,
                a.encounter_source AS area_encounter_source,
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

/// Read all canonical page summaries and raw-zone choices for one dataset.
#[expect(
    clippy::redundant_pub_crate,
    reason = "parent-only API visibility; pub is rejected by unreachable_pub"
)]
#[expect(
    clippy::too_many_lines,
    reason = "one read snapshot and its fixed index projections form a single response contract"
)]
pub(super) async fn location_index(
    State(state): State<AppState>,
    query: Result<Query<LocationIndexQuery>, QueryRejection>,
) -> Result<Json<LocationIndex>, ApiError> {
    let Query(query) =
        query.map_err(|_| ApiError::BadRequest("invalid location query parameters"))?;
    let dataset_id = DatasetId(
        query
            .dataset_id
            .ok_or(ApiError::BadRequest("dataset_id is required"))?,
    );
    let hack = query.hack.ok_or(ApiError::BadRequest("hack is required"))?;
    let pool = require_pool(&state)?;
    let mut transaction = read_transaction(pool).await?;
    require_catalog(&mut transaction, dataset_id, hack).await?;

    let page_rows = sqlx::query_as::<_, LocationPageIndexRow>(
        "SELECT p.page_id, p.revision_id, p.canonical_title, p.permalink,
                p.role, p.coverage,
                COALESCE((
                    SELECT jsonb_agg(m.area_id ORDER BY m.area_id)
                    FROM location_page_areas m
                    WHERE m.dataset_id = p.dataset_id AND m.page_id = p.page_id
                ), '[]'::jsonb) AS area_ids,
                COALESCE((
                    SELECT jsonb_agg(
                        jsonb_build_object(
                            'section_id', s.section_id,
                            'heading_path', s.heading_path,
                            'coverage', s.coverage,
                            'guide_scope', s.guide_scope,
                            'area_ids', COALESCE((
                                SELECT jsonb_agg(sa.area_id ORDER BY sa.area_id)
                                FROM location_section_areas sa
                                WHERE sa.dataset_id = s.dataset_id
                                  AND sa.page_id = s.page_id
                                  AND sa.section_id = s.section_id
                            ), '[]'::jsonb),
                            'provenance', s.provenance
                        ) ORDER BY s.ordinal
                    )
                    FROM location_sections s
                    WHERE s.dataset_id = p.dataset_id AND s.page_id = p.page_id
                ), '[]'::jsonb) AS sections
         FROM location_pages p
         WHERE p.dataset_id = $1
         ORDER BY p.ordinal",
    )
    .bind(dataset_id.0)
    .fetch_all(&mut *transaction)
    .await
    .map_err(|error| {
        info!(%error, "location page index query failed");
        ApiError::Internal
    })?;

    let mut pages = Vec::with_capacity(page_rows.len());
    for row in page_rows {
        let page_id = LocationPageId::from_database(row.page_id)?;
        let revision_id =
            LocationRevisionId::parse(row.revision_id).map_err(|_| ApiError::Internal)?;
        let sections = decode_sections(row.sections.0)?;
        pages.push(LocationSummary {
            page_id: page_id.0,
            revision_id: revision_id.0,
            canonical_title: row.canonical_title,
            permalink: row.permalink,
            role: decode_enum(&row.role)?,
            coverage: decode_json(row.coverage.0)?,
            area_ids: decode_json(row.area_ids.0)?,
            sections: sections
                .into_iter()
                .map(|section| section.summary())
                .collect(),
        });
    }

    let area_rows = sqlx::query_as::<_, LocationAreaIndexRow>(
        "SELECT a.area_id, a.rom_name, a.region,
                a.rom_matrix_member, a.rom_event_member,
                a.location_identity, a.encounter_source,
                EXISTS (
                    SELECT 1 FROM encounter_slots s
                    WHERE s.dataset_id = a.dataset_id AND s.area_id = a.area_id
                ) AS has_encounters
         FROM areas a
         WHERE a.dataset_id = $1",
    )
    .bind(dataset_id.0)
    .fetch_all(&mut *transaction)
    .await
    .map_err(|error| {
        info!(%error, "location area index query failed");
        ApiError::Internal
    })?;
    let mut areas = Vec::with_capacity(area_rows.len());
    for row in area_rows {
        let (Some(matrix_member), Some(event_member), Some(identity), Some(source)) = (
            row.rom_matrix_member,
            row.rom_event_member,
            row.location_identity,
            row.encounter_source,
        ) else {
            return Err(ApiError::CanonicalLocationsUnavailable);
        };
        areas.push(LocationAreaSummary {
            id: area_id_from_database(row.area_id)?,
            rom_name: row.rom_name,
            region: parse_region(&row.region)?,
            rom_map: RomMapView {
                matrix_member: u16::try_from(matrix_member).map_err(|_| ApiError::Internal)?,
                event_member: u16::try_from(event_member).map_err(|_| ApiError::Internal)?,
            },
            location_identity: decode_json(identity.0)?,
            encounter_source: decode_json(source.0)?,
            has_encounters: row.has_encounters,
        });
    }
    transaction.commit().await.map_err(|error| {
        info!(%error, "location index transaction commit failed");
        ApiError::Internal
    })?;
    Ok(Json(LocationIndex { pages, areas }))
}

/// Read every member table of one pinned article revision in one request.
#[expect(
    clippy::redundant_pub_crate,
    reason = "parent-only API visibility; pub is rejected by unreachable_pub"
)]
#[expect(
    clippy::too_many_lines,
    reason = "one pinned page read composes three bounded projections inside one snapshot"
)]
pub(super) async fn location_detail(
    State(state): State<AppState>,
    path: Result<Path<String>, PathRejection>,
    query: Result<Query<LocationDetailQuery>, QueryRejection>,
) -> Result<Json<LocationPageDetail>, ApiError> {
    let Path(raw_page_id) = path.map_err(|_| ApiError::BadRequest("invalid page_id"))?;
    let page_id = LocationPageId::parse(&raw_page_id)?;
    let Query(query) =
        query.map_err(|_| ApiError::BadRequest("invalid location detail query parameters"))?;
    let dataset_id = DatasetId(
        query
            .dataset_id
            .ok_or(ApiError::BadRequest("dataset_id is required"))?,
    );
    let hack = query.hack.ok_or(ApiError::BadRequest("hack is required"))?;
    let revision_id = LocationRevisionId::parse(
        query
            .revision_id
            .ok_or(ApiError::BadRequest("revision_id is required"))?,
    )?;
    if query.fields.as_deref() != Some("slots") {
        return Err(ApiError::BadRequest("fields=slots is required"));
    }
    let pool = require_pool(&state)?;
    let mut transaction = read_transaction(pool).await?;
    let page_row = sqlx::query_as::<_, LocationPageDetailRow>(
        "SELECT d.hack AS dataset_hack, c.dataset_id IS NOT NULL AS has_catalog,
                p.page_id, p.namespace, p.canonical_title, p.revision_id,
                p.permalink, p.source_kind, p.source_path, p.source_sha256,
                p.readable_path, p.readable_sha256, p.role, p.coverage, p.provenance,
                COALESCE((
                    SELECT jsonb_agg(m.area_id ORDER BY m.area_id)
                    FROM location_page_areas m
                    WHERE m.dataset_id = d.id AND m.page_id = p.page_id
                ), '[]'::jsonb) AS area_ids
         FROM datasets d
         LEFT JOIN location_catalogs c ON c.dataset_id = d.id
         LEFT JOIN location_pages p
           ON p.dataset_id = d.id AND p.page_id = $2 AND p.revision_id = $3
         WHERE d.id = $1",
    )
    .bind(dataset_id.0)
    .bind(i64::from(page_id.0))
    .bind(&revision_id.0)
    .fetch_optional(&mut *transaction)
    .await
    .map_err(|error| {
        info!(%error, "location page detail query failed");
        ApiError::Internal
    })?
    .ok_or(ApiError::NotFound("dataset not found"))?;
    require_matching_hack(&page_row.dataset_hack, hack)?;
    if !page_row.has_catalog {
        return Err(ApiError::CanonicalLocationsUnavailable);
    }
    let stored_page_id = page_row
        .page_id
        .ok_or(ApiError::NotFound("location page revision not found"))?;
    let summary = LocationSummary {
        page_id: LocationPageId::from_database(stored_page_id)?.0,
        revision_id: LocationRevisionId::parse(
            page_row
                .revision_id
                .ok_or(ApiError::NotFound("location page revision not found"))?,
        )
        .map_err(|_| ApiError::Internal)?
        .0,
        canonical_title: required_page_value(page_row.canonical_title)?,
        permalink: required_page_value(page_row.permalink)?,
        role: decode_enum(&required_page_value(page_row.role)?)?,
        coverage: decode_json(
            page_row
                .coverage
                .ok_or(ApiError::NotFound("location page revision not found"))?
                .0,
        )?,
        area_ids: decode_json(
            page_row
                .area_ids
                .ok_or(ApiError::NotFound("location page revision not found"))?
                .0,
        )?,
        sections: Vec::new(),
    };
    let section_values = sqlx::query_scalar::<_, SqlJson<Value>>(
        "SELECT COALESCE(jsonb_agg(
                    jsonb_build_object(
                        'section_id', s.section_id,
                        'heading_path', s.heading_path,
                        'coverage', s.coverage,
                        'guide_scope', s.guide_scope,
                        'area_ids', COALESCE((
                            SELECT jsonb_agg(sa.area_id ORDER BY sa.area_id)
                            FROM location_section_areas sa
                            WHERE sa.dataset_id = s.dataset_id
                              AND sa.page_id = s.page_id
                              AND sa.section_id = s.section_id
                        ), '[]'::jsonb),
                        'provenance', s.provenance
                    ) ORDER BY s.ordinal
                ), '[]'::jsonb)
         FROM location_sections s
         WHERE s.dataset_id = $1 AND s.page_id = $2",
    )
    .bind(dataset_id.0)
    .bind(i64::from(page_id.0))
    .fetch_one(&mut *transaction)
    .await
    .map_err(|error| {
        info!(%error, "location section detail query failed");
        ApiError::Internal
    })?;
    let sections = decode_sections(section_values.0)?;
    let summary = LocationSummary {
        sections: sections.iter().map(LocationSectionView::summary).collect(),
        ..summary
    };
    let page = LocationPageView {
        page_id: summary.page_id,
        namespace: u16::try_from(
            page_row
                .namespace
                .ok_or(ApiError::NotFound("location page revision not found"))?,
        )
        .map_err(|_| ApiError::Internal)?,
        canonical_title: summary.canonical_title,
        revision_id: summary.revision_id,
        permalink: summary.permalink,
        source_kind: decode_enum(&required_page_value(page_row.source_kind)?)?,
        source_path: required_page_value(page_row.source_path)?,
        source_sha256: required_page_value(page_row.source_sha256)?,
        readable_path: required_page_value(page_row.readable_path)?,
        readable_sha256: required_page_value(page_row.readable_sha256)?,
        role: summary.role,
        coverage: summary.coverage,
        area_ids: summary.area_ids.clone(),
        sections,
        provenance: decode_json(
            page_row
                .provenance
                .ok_or(ApiError::NotFound("location page revision not found"))?
                .0,
        )?,
    };

    let member_ids = summary
        .area_ids
        .iter()
        .map(|area_id| i32::from(area_id.get()))
        .collect::<Vec<_>>();
    let detail_rows = if member_ids.is_empty() {
        Vec::new()
    } else {
        sqlx::query_as::<_, AreaDetailRow>(
            "SELECT d.hack AS dataset_hack,
                    a.area_id, a.rom_name AS area_rom_name, a.region AS area_region,
                    a.rom_matrix_member, a.rom_event_member,
                    a.location_identity AS area_location_identity,
                    a.encounter_source AS area_encounter_source,
                    a.provenance AS area_provenance,
                    t.provenance AS encounter_provenance,
                    s.slot_index, s.method, s.time_of_day, s.rate_bp,
                    s.species_id, s.form_id, s.min_level, s.max_level,
                    sp.name AS species_name, sp.name_provenance AS species_provenance
             FROM datasets d
             JOIN areas a ON a.dataset_id = d.id AND a.area_id = ANY($2)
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
        .bind(&member_ids)
        .fetch_all(&mut *transaction)
        .await
        .map_err(|error| {
            info!(%error, "location member encounter query failed");
            ApiError::Internal
        })?
    };
    let mut member_details = std::collections::HashMap::with_capacity(summary.area_ids.len());
    for mut row in detail_rows {
        if row.dataset_hack != hack.as_str() {
            return Err(ApiError::Internal);
        }
        let area_id = row.area_id.ok_or(ApiError::Internal)?;
        if let std::collections::hash_map::Entry::Vacant(entry) = member_details.entry(area_id) {
            let area = area_from_row(&mut row)?;
            let provenance = row.encounter_provenance.take().map(|value| value.0);
            entry.insert((area, provenance, Vec::new()));
        }
        let (_, _, slots) = member_details.get_mut(&area_id).ok_or(ApiError::Internal)?;
        if let Some(slot) = slot_from_row(row)? {
            slots.push(slot);
        }
    }
    let mut areas = Vec::with_capacity(summary.area_ids.len());
    for area_id in &summary.area_ids {
        let key = i32::from(area_id.get());
        let (area, encounter_provenance, slots) =
            member_details.remove(&key).ok_or(ApiError::Internal)?;
        let encounters =
            encounter_provenance.map(|provenance| EncounterTableView { provenance, slots });
        areas.push(AreaDetail { area, encounters });
    }
    if !member_details.is_empty() {
        return Err(ApiError::Internal);
    }
    transaction.commit().await.map_err(|error| {
        info!(%error, "location detail transaction commit failed");
        ApiError::Internal
    })?;
    Ok(Json(LocationPageDetail { page, areas }))
}

/// Start one immutable, read-only snapshot for a scoped location request.
async fn read_transaction(pool: &PgPool) -> Result<Transaction<'_, Postgres>, ApiError> {
    let mut transaction = pool.begin().await.map_err(|error| {
        info!(%error, "starting location read transaction failed");
        ApiError::Internal
    })?;
    sqlx::query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY")
        .execute(&mut *transaction)
        .await
        .map_err(|error| {
            info!(%error, "setting location read transaction failed");
            ApiError::Internal
        })?;
    Ok(transaction)
}

/// Verify the selected database identity and its v9 catalog projection.
async fn require_catalog(
    transaction: &mut Transaction<'_, Postgres>,
    dataset_id: DatasetId,
    hack: Hack,
) -> Result<(), ApiError> {
    let row = sqlx::query_as::<_, LocationCatalogIdentityRow>(
        "SELECT d.hack, c.dataset_id IS NOT NULL AS has_catalog
         FROM datasets d
         LEFT JOIN location_catalogs c ON c.dataset_id = d.id
         WHERE d.id = $1",
    )
    .bind(dataset_id.0)
    .fetch_optional(&mut **transaction)
    .await
    .map_err(|error| {
        info!(%error, "location catalog identity query failed");
        ApiError::Internal
    })?
    .ok_or(ApiError::NotFound("dataset not found"))?;
    require_matching_hack(&row.hack, hack)?;
    if !row.has_catalog {
        return Err(ApiError::CanonicalLocationsUnavailable);
    }
    Ok(())
}

/// Decode producer JSONB into its strongly typed response value.
fn decode_json<T: serde::de::DeserializeOwned>(value: Value) -> Result<T, ApiError> {
    serde_json::from_value(value).map_err(|_| ApiError::Internal)
}

/// Decode producer enum text using the shared wire representation.
fn decode_enum<T: serde::de::DeserializeOwned>(value: &str) -> Result<T, ApiError> {
    decode_json(serde_json::json!(value))
}

/// Decode the query-built section array into typed location facts.
fn decode_sections(value: Value) -> Result<Vec<LocationSectionView>, ApiError> {
    let sections = decode_json::<Vec<LocationSectionView>>(value)?;
    if sections.iter().any(|section| section.section_id.0 == 0) {
        return Err(ApiError::Internal);
    }
    Ok(sections)
}

/// Require a non-null column for an existing producer page.
fn required_page_value<T>(value: Option<T>) -> Result<T, ApiError> {
    value.ok_or(ApiError::NotFound("location page revision not found"))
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

/// Build a v9 area response from the first joined row.
fn area_from_row(row: &mut AreaDetailRow) -> Result<AreaView, ApiError> {
    let area_id = row
        .area_id
        .ok_or(ApiError::NotFound("area not found in selected dataset"))?;
    let rom_name = row
        .area_rom_name
        .take()
        .ok_or(ApiError::NotFound("area not found in selected dataset"))?;
    let region = row
        .area_region
        .take()
        .ok_or(ApiError::NotFound("area not found in selected dataset"))?;
    let matrix_member = row
        .rom_matrix_member
        .ok_or(ApiError::CanonicalLocationsUnavailable)?;
    let event_member = row
        .rom_event_member
        .ok_or(ApiError::CanonicalLocationsUnavailable)?;
    let location_identity = row
        .area_location_identity
        .take()
        .ok_or(ApiError::CanonicalLocationsUnavailable)?;
    let encounter_source = row
        .area_encounter_source
        .take()
        .ok_or(ApiError::CanonicalLocationsUnavailable)?;
    let provenance = row
        .area_provenance
        .take()
        .ok_or(ApiError::NotFound("area not found in selected dataset"))?;

    Ok(AreaView {
        id: area_id_from_database(area_id)?,
        rom_name,
        region: parse_region(&region)?,
        rom_map: RomMapView {
            matrix_member: u16::try_from(matrix_member).map_err(|_| ApiError::Internal)?,
            event_member: u16::try_from(event_member).map_err(|_| ApiError::Internal)?,
        },
        location_identity: serde_json::from_value(location_identity.0)
            .map_err(|_| ApiError::Internal)?,
        encounter_source: serde_json::from_value(encounter_source.0)
            .map_err(|_| ApiError::Internal)?,
        provenance: serde_json::from_value(provenance.0).map_err(|_| ApiError::Internal)?,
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
    use sqlx::PgPool;
    use sqlx::postgres::PgPoolOptions;
    use tower::ServiceExt as _;
    use uuid::Uuid;

    use crate::{AppState, DEFAULT_STATIC_DIR, router};

    const VALID_FIXTURE: &str =
        include_str!("../../../../sgss-data/fixtures/dataset-v3/valid.json");

    /// Read a required response property without panic-prone JSON indexing.
    fn json_field<'a>(value: &'a Value, key: &str) -> Result<&'a Value, std::io::Error> {
        value
            .get(key)
            .ok_or_else(|| std::io::Error::other(format!("missing JSON property {key}")))
    }
    /// Send one request through the production router and decode its JSON body.
    async fn request(path: &str) -> (StatusCode, Option<Value>) {
        request_with_pool(None, path).await
    }

    async fn request_with_pool(pool: Option<PgPool>, path: &str) -> (StatusCode, Option<Value>) {
        let app = router(AppState { pool }, &PathBuf::from(DEFAULT_STATIC_DIR));
        let request = Request::builder().uri(path).body(Body::empty()).ok();
        let response = match request {
            Some(request) => app.oneshot(request).await.ok(),
            None => None,
        };
        let Some(response) = response else {
            return (StatusCode::INTERNAL_SERVER_ERROR, None);
        };
        let status = response.status();
        let body = axum::body::to_bytes(response.into_body(), 16 * 1024 * 1024)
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

    /// Exercise import replacement, API presence states, and transactional rollback
    /// against a uniquely owned schema in a dedicated PostgreSQL test database.
    #[tokio::test]
    #[ignore = "requires SGSS_TEST_DATABASE_URL pointing at a dedicated test database"]
    async fn v9_location_projection_lifecycle_and_presence()
    -> Result<(), Box<dyn std::error::Error>> {
        let database_url = std::env::var("SGSS_TEST_DATABASE_URL")?;
        let root_pool = PgPoolOptions::new()
            .max_connections(2)
            .connect(&database_url)
            .await?;
        let schema = format!("v9_location_projection_{}", Uuid::new_v4().simple());
        sqlx::query(&format!("CREATE SCHEMA \"{schema}\""))
            .execute(&root_pool)
            .await?;
        let search_path = format!("SET search_path TO \"{schema}\"");
        let scoped_pool = PgPoolOptions::new()
            .max_connections(4)
            .after_connect(move |connection, _| {
                let search_path = search_path.clone();
                Box::pin(async move {
                    sqlx::query(&search_path).execute(connection).await?;
                    Ok(())
                })
            })
            .connect(&database_url)
            .await?;

        let result = exercise_location_lifecycle(&scoped_pool).await;
        scoped_pool.close().await;
        sqlx::query(&format!("DROP SCHEMA \"{schema}\" CASCADE"))
            .execute(&root_pool)
            .await?;
        root_pool.close().await;
        result
    }

    #[expect(
        clippy::too_many_lines,
        reason = "one disposable-schema regression proves import replacement, read states, identity switching, and rollback together"
    )]
    async fn exercise_location_lifecycle(pool: &PgPool) -> Result<(), Box<dyn std::error::Error>> {
        let producer_dataset = sgss_data::model::Dataset::parse(VALID_FIXTURE)?;
        let expected_page_count = producer_dataset.location_catalog.pages.len();
        let expected_page_members = producer_dataset
            .location_catalog
            .pages
            .iter()
            .map(|page| page.area_ids.len())
            .sum::<usize>();
        let expected_section_members = producer_dataset
            .location_catalog
            .pages
            .iter()
            .flat_map(|page| &page.sections)
            .map(|section| section.area_ids.len())
            .sum::<usize>();

        let first = sgss_api::importer::import_json(pool, VALID_FIXTURE, "valid.json").await?;
        let repeat = sgss_api::importer::import_json(pool, VALID_FIXTURE, "valid.json").await?;
        assert_eq!(first.dataset_id, repeat.dataset_id);

        let (page_count, page_members, section_members): (i64, i64, i64) = sqlx::query_as(
            "SELECT
                    (SELECT count(*) FROM location_pages WHERE dataset_id = $1),
                    (SELECT count(*) FROM location_page_areas WHERE dataset_id = $1),
                    (SELECT count(*) FROM location_section_areas WHERE dataset_id = $1)",
        )
        .bind(first.dataset_id)
        .fetch_one(pool)
        .await?;
        assert_eq!(page_count, i64::try_from(expected_page_count)?);
        assert_eq!(usize::try_from(page_members)?, expected_page_members);
        assert_eq!(usize::try_from(section_members)?, expected_section_members);

        let revision_id: String = sqlx::query_scalar(
            "SELECT revision_id FROM location_pages
             WHERE dataset_id = $1 AND page_id = 295251",
        )
        .bind(first.dataset_id)
        .fetch_one(pool)
        .await?;
        let index_url = format!(
            "/api/locations?dataset_id={}&hack={}",
            first.dataset_id,
            first.hack.as_str()
        );
        let (status, index_body) = request_with_pool(Some(pool.clone()), &index_url).await;
        assert_eq!(status, StatusCode::OK);
        let index = index_body.ok_or("location index returned invalid JSON")?;
        let index_areas = json_field(&index, "areas")?
            .as_array()
            .ok_or("location areas missing")?;
        for (area_id, expected) in [(0, false), (1, true), (2, false)] {
            let area = index_areas
                .iter()
                .find(|area| area.get("id").and_then(Value::as_u64) == Some(area_id))
                .ok_or("fixture area missing from index")?;
            assert_eq!(json_field(area, "has_encounters")?, &Value::Bool(expected));
        }

        let page_url = format!(
            "/api/locations/295251?dataset_id={}&hack={}&revision_id={revision_id}&fields=slots",
            first.dataset_id,
            first.hack.as_str()
        );
        let (status, page_body) = request_with_pool(Some(pool.clone()), &page_url).await;
        assert_eq!(status, StatusCode::OK);
        let page = page_body.ok_or("location page returned invalid JSON")?;
        let page_areas = json_field(&page, "areas")?
            .as_array()
            .ok_or("page areas missing")?;
        assert_eq!(page_areas.len(), 1);
        let member_area = json_field(page_areas.first().ok_or("page member missing")?, "area")?;
        assert_eq!(json_field(member_area, "id")?, &serde_json::json!(0));

        for (area_id, expected_slots, expected_source) in
            [(0, 0, "no_table"), (1, 5, "table"), (2, 0, "table")]
        {
            let path = format!(
                "/api/areas/{area_id}?dataset_id={}&hack={}&fields=slots",
                first.dataset_id,
                first.hack.as_str()
            );
            let (status, body) = request_with_pool(Some(pool.clone()), &path).await;
            assert_eq!(status, StatusCode::OK);
            let detail = body.ok_or("area detail returned invalid JSON")?;
            let area = json_field(&detail, "area")?;
            let source = json_field(area, "encounter_source")?;
            assert_eq!(
                json_field(source, "status")?,
                &Value::String(expected_source.to_owned())
            );
            let encounters = json_field(&detail, "encounters")?;
            match (expected_source, expected_slots) {
                ("no_table", _) => assert!(encounters.is_null()),
                (_, 0) => assert_eq!(json_field(encounters, "slots")?, &serde_json::json!([])),
                (_, slots) => {
                    assert_eq!(
                        json_field(encounters, "slots")?.as_array().map(Vec::len),
                        Some(slots)
                    );
                }
            }
        }

        sqlx::query("UPDATE encounter_slots SET rate_bp = 0 WHERE dataset_id = $1 AND area_id = 1")
            .bind(first.dataset_id)
            .execute(pool)
            .await?;
        let (status, zero_index) = request_with_pool(Some(pool.clone()), &index_url).await;
        assert_eq!(status, StatusCode::OK);
        let zero_index = zero_index.ok_or("zero-rate location index returned invalid JSON")?;
        let zero_area = json_field(&zero_index, "areas")?
            .as_array()
            .and_then(|areas| {
                areas
                    .iter()
                    .find(|area| area.get("id").and_then(Value::as_u64) == Some(1))
            })
            .ok_or("zero-rate fixture area missing")?;
        assert_eq!(json_field(zero_area, "has_encounters")?, &Value::Bool(true));
        sgss_api::importer::import_json(pool, VALID_FIXTURE, "valid.json").await?;

        let mut second_document: Value = serde_json::from_str(VALID_FIXTURE)?;
        second_document
            .get_mut("producer")
            .and_then(Value::as_object_mut)
            .ok_or("producer identity missing")?
            .insert(
                "version".to_owned(),
                Value::String("lifecycle-second".to_owned()),
            );
        let second_json = serde_json::to_string(&second_document)?;
        let second =
            sgss_api::importer::import_json(pool, &second_json, "second producer identity").await?;
        assert_ne!(first.dataset_id, second.dataset_id);
        let first_again =
            sgss_api::importer::import_json(pool, VALID_FIXTURE, "valid.json").await?;
        assert_eq!(first_again.dataset_id, first.dataset_id);

        let before_failure: (i64, i64, i64, Uuid) = sqlx::query_as(
            "SELECT
                (SELECT count(*) FROM location_pages WHERE dataset_id = $1),
                (SELECT count(*) FROM location_page_areas WHERE dataset_id = $1),
                (SELECT count(*) FROM encounter_slots WHERE dataset_id = $1),
                (SELECT dataset_id FROM published_datasets WHERE hack = $2)",
        )
        .bind(first.dataset_id)
        .bind(first.hack.as_str())
        .fetch_one(pool)
        .await?;
        sqlx::query(
            "ALTER TABLE location_pages
             ADD CONSTRAINT test_reject_cave_page CHECK (page_id <> 295251) NOT VALID",
        )
        .execute(pool)
        .await?;
        assert!(
            sgss_api::importer::import_json(pool, VALID_FIXTURE, "rollback attempt")
                .await
                .is_err()
        );
        let after_failure: (i64, i64, i64, Uuid) = sqlx::query_as(
            "SELECT
                (SELECT count(*) FROM location_pages WHERE dataset_id = $1),
                (SELECT count(*) FROM location_page_areas WHERE dataset_id = $1),
                (SELECT count(*) FROM encounter_slots WHERE dataset_id = $1),
                (SELECT dataset_id FROM published_datasets WHERE hack = $2)",
        )
        .bind(first.dataset_id)
        .bind(first.hack.as_str())
        .fetch_one(pool)
        .await?;
        assert_eq!(after_failure, before_failure);

        for path in [
            format!(
                "/api/locations?dataset_id={}&hack=storm_silver",
                first.dataset_id
            ),
            format!(
                "/api/locations/4294967296?dataset_id={}&hack=sacred_gold&revision_id=1&fields=slots",
                first.dataset_id
            ),
            format!(
                "/api/locations/295251?dataset_id={}&hack=sacred_gold&revision_id=01&fields=slots",
                first.dataset_id
            ),
        ] {
            let (status, _) = request_with_pool(Some(pool.clone()), &path).await;
            assert_eq!(status, StatusCode::BAD_REQUEST);
        }
        let missing_page = format!(
            "/api/locations/1?dataset_id={}&hack=sacred_gold&revision_id=1&fields=slots",
            first.dataset_id
        );
        let (status, _) = request_with_pool(Some(pool.clone()), &missing_page).await;
        assert_eq!(status, StatusCode::NOT_FOUND);
        Ok(())
    }

    #[tokio::test]
    async fn location_routes_reject_missing_and_out_of_range_arguments() {
        for path in [
            "/api/locations",
            "/api/locations/0?dataset_id=00000000-0000-0000-0000-000000000000&hack=sacred_gold&revision_id=1&fields=slots",
            "/api/locations/1?dataset_id=00000000-0000-0000-0000-000000000000&hack=sacred_gold",
            "/api/locations/1?dataset_id=00000000-0000-0000-0000-000000000000&hack=sacred_gold&revision_id=1",
        ] {
            let (status, body) = request(path).await;
            assert_eq!(status, StatusCode::BAD_REQUEST);
            assert!(body.is_some());
        }
    }
}
