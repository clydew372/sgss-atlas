//! Canonical location catalog HTTP handlers: the page index and one pinned page
//! revision with every member zone's encounters.
//!
//! Both reads run in one repeatable-read, read-only transaction and reuse the
//! parent module's dataset scoping, error type, zone projection, and joined
//! area-detail query.

use axum::Json;
use axum::extract::rejection::{PathRejection, QueryRejection};
use axum::extract::{Path, Query, State};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sgss_data::model::{GuideScope, Hack, LocationCoverage, LocationPageRole, LocationSourceKind};
use sgss_data::provenance::FieldOrigin;
use sgss_data::scalars::AreaId;
use sqlx::types::Json as SqlJson;
use sqlx::{FromRow, PgPool, Postgres, Transaction};
use tracing::info;

use super::{
    ApiError, AreaDetail, AreaDetailRow, DatasetScope, PendingAreaDetail, RomEventMember,
    RomMatrixMember, ZoneIdentityColumns, ZoneView, decode_enum, decode_json, require_pool,
    rom_map_from_columns,
};
use crate::AppState;
use sgss_api::DatasetId;
/// Query parameters for the scoped catalog index.
#[derive(Debug, Deserialize)]
#[expect(
    clippy::redundant_pub_crate,
    reason = "parent-only API visibility; pub is rejected by unreachable_pub"
)]
pub(crate) struct LocationIndexQuery {
    /// Dataset identity selected by the consumer.
    dataset_id: Option<DatasetId>,
    /// Hack that must match the selected dataset identity.
    hack: Option<Hack>,
}

/// Query parameters for one complete article detail read.
#[derive(Debug, Deserialize)]
#[expect(
    clippy::redundant_pub_crate,
    reason = "parent-only API visibility; pub is rejected by unreachable_pub"
)]
pub(crate) struct LocationDetailQuery {
    /// Dataset identity selected by the consumer.
    dataset_id: Option<DatasetId>,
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
    /// ROM and canonical zone identity.
    #[serde(flatten)]
    zone: ZoneView,
    /// True only when at least one source slot exists.
    has_encounters: bool,
}
/// Canonical pages and every raw zone for one explicit dataset.
#[derive(Debug, Serialize)]
#[expect(
    clippy::redundant_pub_crate,
    reason = "parent-only API visibility; pub is rejected by unreachable_pub"
)]
pub(crate) struct LocationIndex {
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
pub(crate) struct LocationPageDetail {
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
/// Every listed page member's rows; `$2` is the member area-id array.
const PAGE_MEMBER_DETAIL_SQL: &str =
    area_detail_sql!("JOIN areas a ON a.dataset_id = d.id AND a.area_id = ANY($2)");
/// Expand to one `location_sections s` row as the JSON object `decode_sections` reads, followed by its enclosing aggregate order.
macro_rules! section_object_sql {
    () => {
        "'section_id', s.section_id,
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
         ) ORDER BY s.ordinal"
    };
}

/// Expand to page `p`'s member area ids as a JSON array, `[]` when it has none.
macro_rules! page_area_ids_sql {
    () => {
        "COALESCE((
            SELECT jsonb_agg(m.area_id ORDER BY m.area_id)
            FROM location_page_areas m
            WHERE m.dataset_id = p.dataset_id AND m.page_id = p.page_id
        ), '[]'::jsonb)"
    };
}

/// Every catalog page of dataset `$1` with member ids and section summaries, in producer order.
const LOCATION_PAGE_INDEX_SQL: &str = concat!(
    "SELECT p.page_id, p.revision_id, p.canonical_title, p.permalink,
            p.role, p.coverage,
            ",
    page_area_ids_sql!(),
    " AS area_ids,
            COALESCE((
                SELECT jsonb_agg(
                    jsonb_build_object(",
    section_object_sql!(),
    ")
                FROM location_sections s
                WHERE s.dataset_id = p.dataset_id AND s.page_id = p.page_id
            ), '[]'::jsonb) AS sections
     FROM location_pages p
     WHERE p.dataset_id = $1
     ORDER BY p.ordinal"
);

/// Dataset `$1` identity, catalog presence, and page `$2` at revision `$3`; page columns are NULL when that revision does not exist.
const LOCATION_PAGE_DETAIL_SQL: &str = concat!(
    "SELECT d.hack AS dataset_hack, c.dataset_id IS NOT NULL AS has_catalog,
            p.page_id, p.namespace, p.canonical_title, p.revision_id,
            p.permalink, p.source_kind, p.source_path, p.source_sha256,
            p.readable_path, p.readable_sha256, p.role, p.coverage, p.provenance,
            ",
    page_area_ids_sql!(),
    " AS area_ids
     FROM datasets d
     LEFT JOIN location_catalogs c ON c.dataset_id = d.id
     LEFT JOIN location_pages p
       ON p.dataset_id = d.id AND p.page_id = $2 AND p.revision_id = $3
     WHERE d.id = $1"
);

/// Ordered sections of page `$2` in dataset `$1`, with provenance, as one JSON array.
const LOCATION_SECTION_DETAIL_SQL: &str = concat!(
    "SELECT COALESCE(jsonb_agg(jsonb_build_object(",
    section_object_sql!(),
    "), '[]'::jsonb) FROM location_sections s WHERE s.dataset_id = $1 AND s.page_id = $2"
);

/// Every raw area of dataset `$1` with its catalog facts and slot presence.
const LOCATION_AREA_INDEX_SQL: &str = concat!(
    "SELECT a.area_id, a.rom_name, a.region,
            a.rom_matrix_member, a.rom_event_member,
            a.location_identity, a.encounter_source,
            ",
    area_has_slots_sql!(),
    " AS has_encounters
     FROM areas a
     WHERE a.dataset_id = $1"
);
/// Read all canonical page summaries and raw-zone choices for one dataset.
#[expect(
    clippy::redundant_pub_crate,
    reason = "parent-only API visibility; pub is rejected by unreachable_pub"
)]
pub(crate) async fn location_index(
    State(state): State<AppState>,
    query: Result<Query<LocationIndexQuery>, QueryRejection>,
) -> Result<Json<LocationIndex>, ApiError> {
    let Query(query) =
        query.map_err(|_| ApiError::BadRequest("invalid location query parameters"))?;
    let scope = DatasetScope::require(query.dataset_id, query.hack)?;
    let pool = require_pool(&state)?;
    let mut transaction = read_transaction(pool).await?;
    require_catalog(&mut transaction, scope).await?;

    let page_rows = sqlx::query_as::<_, LocationPageIndexRow>(LOCATION_PAGE_INDEX_SQL)
        .bind(*scope.dataset_id.as_uuid())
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

    let area_rows = sqlx::query_as::<_, LocationAreaIndexRow>(LOCATION_AREA_INDEX_SQL)
        .bind(*scope.dataset_id.as_uuid())
        .fetch_all(&mut *transaction)
        .await
        .map_err(|error| {
            info!(%error, "location area index query failed");
            ApiError::Internal
        })?;
    let mut areas = Vec::with_capacity(area_rows.len());
    for row in area_rows {
        let rom_map = rom_map_from_columns(
            row.rom_matrix_member.map(RomMatrixMember),
            row.rom_event_member.map(RomEventMember),
        )?;
        areas.push(LocationAreaSummary {
            zone: ZoneView::from_columns(
                ZoneIdentityColumns {
                    area_id: row.area_id,
                    rom_name: row.rom_name,
                    region: &row.region,
                },
                rom_map,
                row.location_identity,
                row.encounter_source,
            )?,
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
pub(crate) async fn location_detail(
    State(state): State<AppState>,
    path: Result<Path<String>, PathRejection>,
    query: Result<Query<LocationDetailQuery>, QueryRejection>,
) -> Result<Json<LocationPageDetail>, ApiError> {
    let Path(raw_page_id) = path.map_err(|_| ApiError::BadRequest("invalid page_id"))?;
    let page_id = LocationPageId::parse(&raw_page_id)?;
    let Query(query) =
        query.map_err(|_| ApiError::BadRequest("invalid location detail query parameters"))?;
    let scope = DatasetScope::require(query.dataset_id, query.hack)?;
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
    let page_row = sqlx::query_as::<_, LocationPageDetailRow>(LOCATION_PAGE_DETAIL_SQL)
        .bind(*scope.dataset_id.as_uuid())
        .bind(i64::from(page_id.0))
        .bind(&revision_id.0)
        .fetch_optional(&mut *transaction)
        .await
        .map_err(|error| {
            info!(%error, "location page detail query failed");
            ApiError::Internal
        })?
        .ok_or(ApiError::NotFound("dataset not found"))?;
    scope.require_hack(&page_row.dataset_hack)?;
    if !page_row.has_catalog {
        return Err(ApiError::CanonicalLocationsUnavailable);
    }
    if page_row.page_id.is_none() {
        return Err(ApiError::NotFound("location page revision not found"));
    }
    let section_values = sqlx::query_scalar::<_, SqlJson<Value>>(LOCATION_SECTION_DETAIL_SQL)
        .bind(*scope.dataset_id.as_uuid())
        .bind(i64::from(page_id.0))
        .fetch_one(&mut *transaction)
        .await
        .map_err(|error| {
            info!(%error, "location section detail query failed");
            ApiError::Internal
        })?;
    let sections = decode_sections(section_values.0)?;
    let page = page_view_from_row(page_row, sections)?;

    let member_ids = page
        .area_ids
        .iter()
        .map(|area_id| i32::from(area_id.get()))
        .collect::<Vec<_>>();
    let detail_rows = if member_ids.is_empty() {
        Vec::new()
    } else {
        sqlx::query_as::<_, AreaDetailRow>(PAGE_MEMBER_DETAIL_SQL)
            .bind(*scope.dataset_id.as_uuid())
            .bind(&member_ids)
            .fetch_all(&mut *transaction)
            .await
            .map_err(|error| {
                info!(%error, "location member encounter query failed");
                ApiError::Internal
            })?
    };
    let areas = member_details_from_rows(detail_rows, scope.hack, &page.area_ids)?;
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
    scope: DatasetScope,
) -> Result<(), ApiError> {
    let row = sqlx::query_as::<_, LocationCatalogIdentityRow>(
        "SELECT d.hack, c.dataset_id IS NOT NULL AS has_catalog
         FROM datasets d
         LEFT JOIN location_catalogs c ON c.dataset_id = d.id
         WHERE d.id = $1",
    )
    .bind(*scope.dataset_id.as_uuid())
    .fetch_optional(&mut **transaction)
    .await
    .map_err(|error| {
        info!(%error, "location catalog identity query failed");
        ApiError::Internal
    })?
    .ok_or(ApiError::NotFound("dataset not found"))?;
    scope.require_hack(&row.hack)?;
    if !row.has_catalog {
        return Err(ApiError::CanonicalLocationsUnavailable);
    }
    Ok(())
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

/// Build the pinned page view from its matched detail row and decoded sections.
fn page_view_from_row(
    row: LocationPageDetailRow,
    sections: Vec<LocationSectionView>,
) -> Result<LocationPageView, ApiError> {
    Ok(LocationPageView {
        page_id: LocationPageId::from_database(required_page_value(row.page_id)?)?.0,
        namespace: u16::try_from(required_page_value(row.namespace)?)
            .map_err(|_| ApiError::Internal)?,
        canonical_title: required_page_value(row.canonical_title)?,
        revision_id: LocationRevisionId::parse(required_page_value(row.revision_id)?)
            .map_err(|_| ApiError::Internal)?
            .0,
        permalink: required_page_value(row.permalink)?,
        source_kind: decode_enum(&required_page_value(row.source_kind)?)?,
        source_path: required_page_value(row.source_path)?,
        source_sha256: required_page_value(row.source_sha256)?,
        readable_path: required_page_value(row.readable_path)?,
        readable_sha256: required_page_value(row.readable_sha256)?,
        role: decode_enum(&required_page_value(row.role)?)?,
        coverage: decode_json(required_page_value(row.coverage)?.0)?,
        area_ids: decode_json(required_page_value(row.area_ids)?.0)?,
        sections,
        provenance: decode_json(required_page_value(row.provenance)?.0)?,
    })
}
/// Group joined member rows into one independent area detail per page member, in page order.
fn member_details_from_rows(
    rows: Vec<AreaDetailRow>,
    hack: Hack,
    area_ids: &[AreaId],
) -> Result<Vec<AreaDetail>, ApiError> {
    let mut member_details = std::collections::HashMap::with_capacity(area_ids.len());
    for mut row in rows {
        if row.dataset_hack != hack.as_str() {
            return Err(ApiError::Internal);
        }
        let area_id = row.area_id.ok_or(ApiError::Internal)?;
        let detail = match member_details.entry(area_id) {
            std::collections::hash_map::Entry::Occupied(entry) => entry.into_mut(),
            std::collections::hash_map::Entry::Vacant(entry) => {
                entry.insert(PendingAreaDetail::from_first_row(&mut row, 0)?)
            }
        };
        detail.push_slot(row)?;
    }
    let mut areas = Vec::with_capacity(area_ids.len());
    for area_id in area_ids {
        let detail = member_details
            .remove(&i32::from(area_id.get()))
            .ok_or(ApiError::Internal)?;
        areas.push(detail.finish());
    }
    if !member_details.is_empty() {
        return Err(ApiError::Internal);
    }
    Ok(areas)
}
