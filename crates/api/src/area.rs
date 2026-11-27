//! Dataset, area and canonical location HTTP handlers.
//!
//! Each read is one SQL statement. Nested responses are assembled as JSON text in
//! PostgreSQL, next to the facts that select their status: the dataset's hack
//! and whether the selected zones carry the v9 canonical columns. The handler
//! forwards that text unchanged, so no document is decoded only to be re-encoded.
#![expect(
    clippy::map_err_ignore,
    reason = "rejections map to fixed, client-safe errors"
)]

use axum::extract::rejection::{PathRejection, QueryRejection};
use axum::extract::{Path, Query, State};
use axum::http::header;
use serde::Deserialize;
use sgss_api::DatasetId;
use sgss_data::model::Hack;
use sqlx::postgres::PgArguments;
use sqlx::query::QueryAs;
use sqlx::{PgPool, Postgres};

use super::AppState;
use crate::error::ApiError;

pub(super) mod location;

/// Query parameters for `/api/datasets`.
#[derive(Debug, Deserialize)]
pub(super) struct DatasetListQuery {
    /// Restrict results to the server-owned publication pointer.
    published: Option<bool>,
}

/// Query parameters for one area's detail.
#[derive(Debug, Deserialize)]
pub(super) struct AreaDetailQuery {
    /// Exact dataset row returned by `/api/datasets`.
    dataset_id: Option<DatasetId>,
    /// Hack selection, checked against the selected dataset identity.
    hack: Option<Hack>,
    /// Must be `slots`.
    fields: Option<String>,
}

/// One explicit dataset selection: the database identity and the hack it must belong to.
#[derive(Debug, Clone, Copy)]
struct DatasetScope {
    /// Exact dataset row returned by `/api/datasets`.
    dataset_id: DatasetId,
    /// Hack the selected dataset row must carry.
    hack: Hack,
}

impl DatasetScope {
    /// Require both halves of a dataset selection, reporting a missing `dataset_id` first.
    fn require(dataset_id: Option<DatasetId>, hack: Option<Hack>) -> Result<Self, ApiError> {
        let dataset_id = dataset_id.ok_or(ApiError::BadRequest("dataset_id is required"))?;
        let hack = hack.ok_or(ApiError::BadRequest("hack is required"))?;
        Ok(Self { dataset_id, hack })
    }

    /// Reject a stored dataset hack that differs from the selected one.
    fn check_hack(self, stored: &str) -> Result<(), ApiError> {
        if stored == self.hack.as_str() {
            Ok(())
        } else {
            Err(ApiError::BadRequest("hack does not match dataset_id"))
        }
    }
}

/// One scoped read: the stored dataset hack, whether the selected zones carry
/// v9 canonical columns, and the JSON document (NULL when the item is absent).
type ScopedRow = (String, bool, Option<String>);

/// A JSON response body assembled by PostgreSQL.
type JsonText = ([(header::HeaderName, &'static str); 1], String);

/// Run a scoped read and map its row to the response or a deliberate error.
///
/// Errors are checked in contract order: unknown dataset (404), hack mismatch
/// (400), pre-v9 history (503), then a missing item (404 with `missing`).
async fn read_scoped(
    pool: &PgPool,
    query: QueryAs<'static, Postgres, ScopedRow, PgArguments>,
    scope: DatasetScope,
    missing: &'static str,
) -> Result<JsonText, ApiError> {
    let (hack, is_canonical, document) = query
        .fetch_optional(pool)
        .await?
        .ok_or(ApiError::NotFound("dataset not found"))?;
    scope.check_hack(&hack)?;
    if !is_canonical {
        return Err(ApiError::Unavailable(
            "canonical locations require a v9 import",
        ));
    }
    let document = document.ok_or(ApiError::NotFound(missing))?;
    Ok(([(header::CONTENT_TYPE, "application/json")], document))
}

/// Every dataset identity, or only each hack's publication when `$1`.
const DATASET_LIST_SQL: &str = "
    SELECT json_build_object('datasets', COALESCE(json_agg(json_build_object(
        'id', d.id, 'schema_version', d.schema_version,
        'producer', json_build_object('name', d.producer_name, 'version', d.producer_version),
        'game', json_build_object('hack', d.hack, 'hack_version', d.hack_version,
                                  'rom_title', d.rom_title, 'game_code', d.game_code)
    )), '[]'))::text
    FROM datasets d
    WHERE NOT $1 OR EXISTS (
        SELECT 1 FROM published_datasets p WHERE p.dataset_id = d.id AND p.hack = d.hack
    )";

/// List imported identities, optionally restricted to each hack's publication.
pub(super) async fn list_datasets(
    State(state): State<AppState>,
    query: Result<Query<DatasetListQuery>, QueryRejection>,
) -> Result<JsonText, ApiError> {
    let Query(query) =
        query.map_err(|_| ApiError::BadRequest("invalid dataset query parameters"))?;
    let document = sqlx::query_scalar(DATASET_LIST_SQL)
        .bind(query.published == Some(true))
        .fetch_one(state.require_pool()?)
        .await?;
    Ok(([(header::CONTENT_TYPE, "application/json")], document))
}

/// Expand to whether area `a` has at least one ordinary or Headbutt slot: the `has_encounters` contract.
macro_rules! area_has_slots_sql {
    () => {
        "(EXISTS (
             SELECT 1 FROM encounter_slots s
             WHERE s.dataset_id = a.dataset_id AND s.area_id = a.area_id
         ) OR EXISTS (
             SELECT 1 FROM headbutt_slots hs
             WHERE hs.dataset_id = a.dataset_id AND hs.area_id = a.area_id
         ))"
    };
}
use area_has_slots_sql;

/// Expand to the ROM and canonical identity keys of zone `a`, for inclusion in `json_build_object`.
macro_rules! zone_json_sql {
    () => {
        "'id', a.area_id, 'rom_name', a.rom_name, 'region', a.region,
         'rom_map', json_build_object('matrix_member', a.rom_matrix_member,
                                      'event_member', a.rom_event_member),
         'location_identity', a.location_identity, 'encounter_source', a.encounter_source"
    };
}
use zone_json_sql;

/// Expand to whether area `a` carries every v9 canonical column; a pre-v9 import does not.
macro_rules! zone_is_canonical_sql {
    () => {
        "num_nulls(a.rom_matrix_member, a.rom_event_member, a.location_identity, a.encounter_source) = 0"
    };
}
use zone_is_canonical_sql;

/// Expand to the detail document of area `a`: its identity and provenance,
/// `encounters` (NULL when no table was published) and `headbutt_encounters`
/// (NULL before schema v10). Slots come in method, time and slot order.
macro_rules! area_detail_json_sql {
    () => {
        concat!(
            "json_build_object(
                'area', json_build_object(",
            zone_json_sql!(),
            ", 'provenance', a.provenance),
                'encounters', (
                    SELECT json_build_object('provenance', t.provenance, 'slots', COALESCE((
                        SELECT json_agg(json_build_object(
                            'slot', s.slot_index, 'method', s.method,
                            'time_of_day', s.time_of_day, 'rate_bp', s.rate_bp,
                            'species', json_build_object('id', s.species_id, 'form', s.form_id,
                                                         'name', sp.name,
                                                         'provenance', sp.name_provenance),
                            'min_level', s.min_level, 'max_level', s.max_level
                        ) ORDER BY s.method, s.time_of_day, s.slot_index)
                        FROM encounter_slots s
                        JOIN species_forms sp
                          ON sp.dataset_id = s.dataset_id
                         AND sp.species_id = s.species_id AND sp.form_id = s.form_id
                        WHERE s.dataset_id = t.dataset_id AND s.area_id = t.area_id
                    ), '[]'))
                    FROM encounter_tables t
                    WHERE t.dataset_id = a.dataset_id AND t.area_id = a.area_id
                ),
                'headbutt_encounters', (
                    SELECT json_build_object(
                        'normal_tree_count', h.normal_tree_count,
                        'special_tree_count', h.special_tree_count,
                        'special_tree_location', h.special_tree_location,
                        'provenance', h.provenance,
                        'groups', COALESCE((
                            SELECT json_agg(json_build_object('group', g.group_name, 'slots', (
                                SELECT COALESCE(json_agg(json_build_object(
                                    'slot', hs.slot_index, 'rate_bp', hs.rate_bp,
                                    'species', json_build_object('id', hs.species_id,
                                                                 'name', hsp.name,
                                                                 'provenance', hsp.name_provenance),
                                    'min_level', hs.min_level, 'max_level', hs.max_level
                                ) ORDER BY hs.slot_index), '[]')
                                FROM headbutt_slots hs
                                JOIN species_forms hsp
                                  ON hsp.dataset_id = hs.dataset_id
                                 AND hsp.species_id = hs.species_id AND hsp.form_id = hs.form_id
                                WHERE hs.dataset_id = g.dataset_id AND hs.area_id = g.area_id
                                  AND hs.group_name = g.group_name
                            )) ORDER BY g.group_name)
                            FROM headbutt_groups g
                            WHERE g.dataset_id = h.dataset_id AND g.area_id = h.area_id
                        ), '[]')
                    )
                    FROM headbutt_encounter_areas h
                    WHERE h.dataset_id = a.dataset_id AND h.area_id = a.area_id
                )
            )"
        )
    };
}
use area_detail_json_sql;

/// Area `$2` of dataset `$1`; the document is NULL when the dataset lacks the area.
const AREA_DETAIL_SQL: &str = concat!(
    "SELECT d.hack, a.area_id IS NULL OR ",
    zone_is_canonical_sql!(),
    ", CASE WHEN ",
    zone_is_canonical_sql!(),
    " THEN (",
    area_detail_json_sql!(),
    ")::text END
     FROM datasets d
     LEFT JOIN areas a ON a.dataset_id = d.id AND a.area_id = $2
     WHERE d.id = $1"
);

/// Read one area's slots, requiring explicit slot intent.
pub(super) async fn area_detail(
    State(state): State<AppState>,
    path: Result<Path<String>, PathRejection>,
    query: Result<Query<AreaDetailQuery>, QueryRejection>,
) -> Result<JsonText, ApiError> {
    let Path(raw_area_id) = path.map_err(|_| ApiError::BadRequest("invalid area id"))?;
    let area_id = raw_area_id
        .parse::<u16>()
        .map_err(|_| ApiError::BadRequest("area id must be an integer from 0 to 65535"))?;
    let Query(query) = query.map_err(|_| ApiError::BadRequest("invalid area query parameters"))?;
    let scope = DatasetScope::require(query.dataset_id, query.hack)?;
    if query.fields.as_deref() != Some("slots") {
        return Err(ApiError::BadRequest("fields=slots is required"));
    }
    let area_query = sqlx::query_as(AREA_DETAIL_SQL)
        .bind(*scope.dataset_id.as_uuid())
        .bind(i32::from(area_id));
    let missing = "area not found in selected dataset";
    read_scoped(state.require_pool()?, area_query, scope, missing).await
}
