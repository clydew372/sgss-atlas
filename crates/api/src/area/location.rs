//! Canonical location catalog HTTP handlers: the page index and one pinned page
//! revision with every member zone's encounters.

use axum::Json;
use axum::extract::rejection::{PathRejection, QueryRejection};
use axum::extract::{Path, Query, State};
use serde::{Deserialize, Serialize};
use sgss_api::DatasetId;
use sgss_data::model::{GuideScope, Hack, LocationCoverage, LocationPageRole, LocationSourceKind};
use sgss_data::provenance::FieldOrigin;
use sgss_data::scalars::AreaId;

use super::{
    AreaDetail, DatasetScope, ZoneView, area_detail_json_sql, area_has_slots_sql, read_scoped,
    zone_is_canonical_sql, zone_json_sql,
};
use crate::AppState;
use crate::error::ApiError;

/// Query parameters for the catalog index and page detail.
#[derive(Debug, Deserialize)]
pub(crate) struct LocationQuery {
    /// Dataset identity selected by the consumer.
    dataset_id: Option<DatasetId>,
    /// Hack that must match the selected dataset identity.
    hack: Option<Hack>,
    /// Exact producer revision to pin; detail only.
    revision_id: Option<String>,
    /// Requested fact groups; detail requires `slots`.
    fields: Option<String>,
}

/// One geographic heading and its exact producer area membership.
#[derive(Debug, Serialize, Deserialize)]
struct LocationSection {
    /// Producer section identifier, opaque and scoped to one page revision.
    section_id: u32,
    /// Geographic heading path, retaining producer hierarchy.
    heading_path: Vec<String>,
    /// Producer's coverage state.
    coverage: LocationCoverage,
    /// Whether the guide scope includes this section.
    guide_scope: GuideScope,
    /// Exact zone identities belonging to this section.
    area_ids: Vec<AreaId>,
    /// Field origins for the section facts; page detail only.
    #[serde(skip_serializing_if = "Option::is_none")]
    provenance: Option<Vec<FieldOrigin>>,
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
    /// Ordered summary of article sections, without provenance.
    sections: Vec<LocationSection>,
}

/// One producer area listed with its table-presence fact.
#[derive(Debug, Serialize, Deserialize)]
struct LocationAreaSummary {
    /// ROM and canonical zone identity.
    #[serde(flatten)]
    zone: ZoneView,
    /// True only when at least one source slot exists.
    has_encounters: bool,
}

/// Canonical pages and every raw zone for one explicit dataset.
#[derive(Debug, Serialize, Deserialize)]
pub(crate) struct LocationIndex {
    /// Catalog pages in producer order.
    pages: Vec<LocationSummary>,
    /// Every raw zone in the selected dataset.
    areas: Vec<LocationAreaSummary>,
}

/// Complete article metadata requested by the browser.
#[derive(Debug, Serialize, Deserialize)]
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
    sections: Vec<LocationSection>,
    /// Field origins for page-level facts.
    provenance: Vec<FieldOrigin>,
}

/// Complete page detail and all independently preserved member encounters.
#[derive(Debug, Serialize, Deserialize)]
pub(crate) struct LocationPageDetail {
    /// Pinned article metadata and sections.
    page: LocationPageView,
    /// Exact area detail for each page member, in `page.area_ids` order.
    areas: Vec<AreaDetail>,
}

/// Expand to page `p`'s member area ids as a JSON array, `[]` when it has none.
macro_rules! page_area_ids_sql {
    () => {
        "COALESCE((
            SELECT json_agg(m.area_id ORDER BY m.area_id)
            FROM location_page_areas m
            WHERE m.dataset_id = p.dataset_id AND m.page_id = p.page_id
        ), '[]')"
    };
}

/// Expand to page `p`'s ordered sections, with provenance when the argument is `true`.
macro_rules! sections_sql {
    ($with_provenance:literal) => {
        concat!(
            "COALESCE((
                SELECT json_agg(json_build_object(
                    'section_id', s.section_id, 'heading_path', s.heading_path,
                    'coverage', s.coverage, 'guide_scope', s.guide_scope,
                    'area_ids', COALESCE((
                        SELECT json_agg(sa.area_id ORDER BY sa.area_id)
                        FROM location_section_areas sa
                        WHERE sa.dataset_id = s.dataset_id AND sa.page_id = s.page_id
                          AND sa.section_id = s.section_id
                    ), '[]'),
                    'provenance', CASE WHEN ",
            $with_provenance,
            " THEN s.provenance END
                ) ORDER BY s.ordinal)
                FROM location_sections s
                WHERE s.dataset_id = p.dataset_id AND s.page_id = p.page_id
            ), '[]')"
        )
    };
}

/// Catalog pages and raw zones of dataset `$1`, available once it has a v9 catalog.
const LOCATION_INDEX_SQL: &str = concat!(
    "SELECT d.hack, v.canonical, CASE WHEN v.canonical THEN json_build_object(
         'pages', COALESCE((
             SELECT json_agg(json_build_object(
                 'page_id', p.page_id, 'revision_id', p.revision_id,
                 'canonical_title', p.canonical_title, 'permalink', p.permalink,
                 'role', p.role, 'coverage', p.coverage,
                 'area_ids', ",
    page_area_ids_sql!(),
    ", 'sections', ",
    sections_sql!("FALSE"),
    ") ORDER BY p.ordinal)
             FROM location_pages p WHERE p.dataset_id = d.id
         ), '[]'),
         'areas', COALESCE((
             SELECT json_agg(json_build_object(",
    zone_json_sql!(),
    ", 'has_encounters', ",
    area_has_slots_sql!(),
    "))
             FROM areas a WHERE a.dataset_id = d.id
         ), '[]')
     ) END
     FROM datasets d, LATERAL (
         SELECT EXISTS (SELECT 1 FROM location_catalogs c WHERE c.dataset_id = d.id)
            AND NOT EXISTS (SELECT 1 FROM areas a WHERE a.dataset_id = d.id AND NOT ",
    zone_is_canonical_sql!(),
    ") AS canonical
     ) v
     WHERE d.id = $1"
);

/// Page `$2` at revision `$3` of dataset `$1` with every member's area detail;
/// the document is NULL when that revision does not exist.
const LOCATION_DETAIL_SQL: &str = concat!(
    "SELECT d.hack, v.canonical, CASE WHEN v.canonical THEN (
         SELECT json_build_object(
             'page', json_build_object(
                 'page_id', p.page_id, 'namespace', p.namespace,
                 'canonical_title', p.canonical_title, 'revision_id', p.revision_id,
                 'permalink', p.permalink, 'source_kind', p.source_kind,
                 'source_path', p.source_path, 'source_sha256', p.source_sha256,
                 'readable_path', p.readable_path, 'readable_sha256', p.readable_sha256,
                 'role', p.role, 'coverage', p.coverage,
                 'area_ids', ",
    page_area_ids_sql!(),
    ", 'sections', ",
    sections_sql!("TRUE"),
    ", 'provenance', p.provenance),
             'areas', COALESCE((
                 SELECT json_agg(",
    area_detail_json_sql!(),
    " ORDER BY a.area_id)
                 FROM location_page_areas m
                 JOIN areas a ON a.dataset_id = m.dataset_id AND a.area_id = m.area_id
                 WHERE m.dataset_id = p.dataset_id AND m.page_id = p.page_id
             ), '[]'))
         FROM location_pages p
         WHERE p.dataset_id = d.id AND p.page_id = $2 AND p.revision_id = $3
     ) END
     FROM datasets d, LATERAL (
         SELECT EXISTS (SELECT 1 FROM location_catalogs c WHERE c.dataset_id = d.id)
            AND NOT EXISTS (
                SELECT 1
                FROM location_pages p
                JOIN location_page_areas m ON m.dataset_id = p.dataset_id AND m.page_id = p.page_id
                JOIN areas a ON a.dataset_id = m.dataset_id AND a.area_id = m.area_id
                WHERE p.dataset_id = d.id AND p.page_id = $2 AND p.revision_id = $3
                  AND NOT ",
    zone_is_canonical_sql!(),
    "
            ) AS canonical
     ) v
     WHERE d.id = $1"
);

/// Read all canonical page summaries and raw-zone choices for one dataset.
pub(crate) async fn location_index(
    State(state): State<AppState>,
    query: Result<Query<LocationQuery>, QueryRejection>,
) -> Result<Json<LocationIndex>, ApiError> {
    let Query(query) =
        query.map_err(|_| ApiError::BadRequest("invalid location query parameters"))?;
    let scope = DatasetScope::require(query.dataset_id, query.hack)?;
    let sql = sqlx::query_as(LOCATION_INDEX_SQL).bind(*scope.dataset_id.as_uuid());
    let index = read_scoped(state.require_pool()?, sql, scope, "dataset not found").await?;
    Ok(Json(index))
}

/// Read every member table of one pinned article revision in one statement.
pub(crate) async fn location_detail(
    State(state): State<AppState>,
    path: Result<Path<String>, PathRejection>,
    query: Result<Query<LocationQuery>, QueryRejection>,
) -> Result<Json<LocationPageDetail>, ApiError> {
    let Path(raw_page_id) = path.map_err(|_| ApiError::BadRequest("invalid page_id"))?;
    let page_id = raw_page_id
        .parse::<std::num::NonZeroU32>()
        .map_err(|_| ApiError::BadRequest("page_id must be an integer from 1 to 4294967295"))?;
    let Query(query) =
        query.map_err(|_| ApiError::BadRequest("invalid location detail query parameters"))?;
    let scope = DatasetScope::require(query.dataset_id, query.hack)?;
    let revision_id = query
        .revision_id
        .ok_or(ApiError::BadRequest("revision_id is required"))?;
    if revision_id.parse::<u64>().map(|parsed| parsed.to_string()) != Ok(revision_id.clone()) {
        return Err(ApiError::BadRequest(
            "revision_id must be a canonical decimal u64",
        ));
    }
    if query.fields.as_deref() != Some("slots") {
        return Err(ApiError::BadRequest("fields=slots is required"));
    }
    let sql = sqlx::query_as(LOCATION_DETAIL_SQL)
        .bind(*scope.dataset_id.as_uuid())
        .bind(i64::from(page_id.get()))
        .bind(revision_id);
    let missing = "location page revision not found";
    Ok(Json(
        read_scoped(state.require_pool()?, sql, scope, missing).await?,
    ))
}
