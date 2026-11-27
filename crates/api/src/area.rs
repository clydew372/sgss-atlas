//! Dataset, area and canonical location HTTP handlers.
//!
//! Each read is one SQL statement that assembles the response document in
//! PostgreSQL, next to the facts that select its status: the dataset's hack and
//! whether the selected zones carry the v9 canonical columns. Rust decodes the
//! document into the typed views below, which define the wire contract.
#![expect(
    clippy::map_err_ignore,
    reason = "rejections map to fixed, client-safe errors"
)]

use axum::Json;
use axum::extract::rejection::{PathRejection, QueryRejection};
use axum::extract::{Path, Query, State};
use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sgss_api::DatasetId;
use sgss_data::model::{EncounterSource, Hack, LocationIdentity, Region};
use sgss_data::provenance::FieldOrigin;
use sgss_data::scalars::{
    AreaId, FormId, HeadbuttGroup, HeadbuttSlotIndex, HeadbuttTreeCount, Level, Nullable,
    RateBasisPoints, SlotIndex, SpeciesId, TreeLocation,
};
use sqlx::postgres::PgArguments;
use sqlx::query::QueryAs;
use sqlx::types::Json as SqlJson;
use sqlx::{PgPool, Postgres};

use super::AppState;
use crate::error::{ApiError, database_failure};

pub(super) mod location;

/// Query parameters for `/api/datasets`.
#[derive(Debug, Deserialize)]
pub(super) struct DatasetListQuery {
    /// Restrict results to the server-owned publication pointer.
    published: Option<bool>,
}

/// Query parameters for the dataset-scoped area list.
#[derive(Debug, Deserialize)]
pub(super) struct AreaListQuery {
    /// Exact dataset row returned by `/api/datasets`.
    dataset_id: Option<DatasetId>,
    /// Hack selection, checked against the selected dataset identity.
    hack: Option<Hack>,
    /// Optional producer region filter.
    region: Option<Region>,
    /// `encounter_presence` adds each area's slot presence.
    fields: Option<String>,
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
/// v9 canonical columns, and the document (NULL when the requested item is absent).
type ScopedRow<T> = (String, bool, Option<SqlJson<T>>);

/// Run a scoped read and map its row to the response or a deliberate error.
///
/// Errors are checked in contract order: unknown dataset (404), hack mismatch
/// (400), pre-v9 history (503), then a missing item (404 with `missing`).
async fn read_scoped<T>(
    pool: &PgPool,
    query: QueryAs<'static, Postgres, ScopedRow<T>, PgArguments>,
    scope: DatasetScope,
    missing: &'static str,
) -> Result<T, ApiError>
where
    T: DeserializeOwned + Send + Unpin + 'static,
{
    let (hack, canonical, document) = query
        .fetch_optional(pool)
        .await
        .map_err(|error| database_failure!(error, "scoped read failed"))?
        .ok_or(ApiError::NotFound("dataset not found"))?;
    scope.check_hack(&hack)?;
    if !canonical {
        return Err(ApiError::CanonicalLocationsUnavailable);
    }
    document
        .map(|document| document.0)
        .ok_or(ApiError::NotFound(missing))
}

/// Public producer/game identity returned to a dataset selector.
///
/// Typed columns travel as JSON scalars so serde applies the wire spellings.
#[derive(Debug, Serialize, sqlx::FromRow)]
struct DatasetView {
    /// Stable selected database identity.
    #[sqlx(json)]
    id: DatasetId,
    /// Schema version.
    schema_version: String,
    /// Producer binary or pipeline name and release.
    #[sqlx(flatten)]
    producer: ProducerView,
    /// Hack and source-ROM identity.
    #[sqlx(flatten)]
    game: GameView,
}

/// Producer name and version.
#[derive(Debug, Serialize, sqlx::FromRow)]
struct ProducerView {
    /// Producer binary or pipeline.
    #[sqlx(rename = "producer_name")]
    name: String,
    /// Producer release.
    #[sqlx(rename = "producer_version")]
    version: String,
}

/// Hack and source-ROM identity.
#[derive(Debug, Serialize, sqlx::FromRow)]
struct GameView {
    /// Hack selected by the producer.
    #[sqlx(json)]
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
pub(super) struct DatasetList {
    /// Dataset identities; no row count or ordering is promised.
    datasets: Vec<DatasetView>,
}

/// Expand to the `DatasetView` columns of `datasets d`, selected from `$from`.
macro_rules! dataset_list_sql {
    ($from:literal) => {
        concat!(
            "SELECT to_json(d.id) AS id, d.schema_version, d.producer_name, d.producer_version,
                    to_json(d.hack) AS hack, d.hack_version, d.rom_title, d.game_code FROM ",
            $from
        )
    };
}

/// List imported identities, optionally restricted to each hack's publication.
pub(super) async fn list_datasets(
    State(state): State<AppState>,
    query: Result<Query<DatasetListQuery>, QueryRejection>,
) -> Result<Json<DatasetList>, ApiError> {
    let Query(query) =
        query.map_err(|_| ApiError::BadRequest("invalid dataset query parameters"))?;
    let sql = if query.published == Some(true) {
        dataset_list_sql!(
            "published_datasets p JOIN datasets d ON d.id = p.dataset_id AND d.hack = p.hack"
        )
    } else {
        dataset_list_sql!("datasets d")
    };
    let datasets = sqlx::query_as(sql)
        .fetch_all(state.require_pool()?)
        .await
        .map_err(|error| database_failure!(error, "dataset list query failed"))?;
    Ok(Json(DatasetList { datasets }))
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
pub(super) struct AreaList {
    /// Matching areas; the service does not promise an order.
    areas: Vec<AreaListItem>,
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

/// Areas of dataset `$1` in region `$3` when not NULL, with slot presence when `$2`.
///
/// The left join keeps one NULL area row for a dataset with no matching area.
/// Typed columns travel as JSON scalars so serde applies the producer spellings.
const AREA_LIST_SQL: &str = concat!(
    "SELECT d.hack, to_json(a.area_id), a.rom_name, to_json(a.region), CASE WHEN $2 THEN ",
    area_has_slots_sql!(),
    " END
     FROM datasets d
     LEFT JOIN areas a ON a.dataset_id = d.id AND ($3::text IS NULL OR a.region = $3)
     WHERE d.id = $1"
);

/// One area-list row: the dataset hack, then area columns that are NULL on the marker row.
type AreaListRow = (
    String,
    Option<SqlJson<AreaId>>,
    Option<String>,
    Option<SqlJson<Region>>,
    Option<bool>,
);

/// List areas for one explicit dataset/hack pair, filtering the region in SQL.
///
/// A flat list travels as rows: building it as one JSON document in PostgreSQL
/// costs more than the row protocol for this shape.
pub(super) async fn list_areas(
    State(state): State<AppState>,
    query: Result<Query<AreaListQuery>, QueryRejection>,
) -> Result<Json<AreaList>, ApiError> {
    let Query(query) = query.map_err(|_| ApiError::BadRequest("invalid area query parameters"))?;
    let scope = DatasetScope::require(query.dataset_id, query.hack)?;
    let include_encounter_presence = match query.fields.as_deref() {
        None => false,
        Some("encounter_presence") => true,
        Some(_) => return Err(ApiError::BadRequest("unsupported area fields")),
    };
    let rows: Vec<AreaListRow> = sqlx::query_as(AREA_LIST_SQL)
        .bind(*scope.dataset_id.as_uuid())
        .bind(include_encounter_presence)
        .bind(query.region.map(region_text))
        .fetch_all(state.require_pool()?)
        .await
        .map_err(|error| database_failure!(error, "area list query failed"))?;
    let (hack, ..) = rows
        .first()
        .ok_or(ApiError::NotFound("dataset not found"))?;
    scope.check_hack(hack)?;
    let areas = rows
        .into_iter()
        .filter_map(|(_, id, rom_name, region, has_encounters)| {
            Some(AreaListItem {
                id: id?.0,
                rom_name: rom_name?,
                region: region?.0,
                has_encounters,
            })
        })
        .collect();
    Ok(Json(AreaList { areas }))
}

/// Return a producer region's SQL spelling without allocating a formatted string.
const fn region_text(region: Region) -> &'static str {
    match region {
        Region::Johto => "johto",
        Region::Kanto => "kanto",
        Region::Postgame => "postgame",
    }
}

/// ROM and canonical identity of one zone, shared by the location index and area detail.
#[derive(Debug, Serialize, Deserialize)]
struct ZoneView {
    /// Exact ROM zone identifier.
    id: AreaId,
    /// Display name extracted from the ROM.
    rom_name: String,
    /// Producer region classification.
    region: Region,
    /// Matrix/event resource members selected by the zone.
    rom_map: RomMapView,
    /// Tagged canonical identity state, kept separate from the ROM display name.
    location_identity: LocationIdentity,
    /// Tagged encounter-table source state.
    encounter_source: EncounterSource,
}

/// ROM map resources selected by one zone header.
#[derive(Debug, Serialize, Deserialize)]
struct RomMapView {
    /// ROM matrix archive member.
    matrix_member: u16,
    /// ROM event archive member.
    event_member: u16,
}

/// Expand to the `ZoneView` keys of area `a`, for inclusion in `json_build_object`.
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

/// One area with source status and provenance attached to its identity.
#[derive(Debug, Serialize, Deserialize)]
struct AreaView {
    /// ROM and canonical zone identity.
    #[serde(flatten)]
    zone: ZoneView,
    /// Full producer provenance for area fact groups.
    provenance: Vec<FieldOrigin>,
}

/// One named species/form used by an encounter slot.
#[derive(Debug, Serialize, Deserialize)]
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
#[derive(Debug, Serialize, Deserialize)]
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
#[derive(Debug, Serialize, Deserialize)]
struct EncounterTableView {
    /// Producer provenance for the slot group.
    provenance: Value,
    /// Slots retain their source distinctions; no order is promised.
    slots: Vec<SlotView>,
}

/// One area's ROM-derived Headbutt encounters.
#[derive(Debug, Serialize, Deserialize)]
struct HeadbuttEncountersView {
    /// Number of normal trees declared by the ROM.
    normal_tree_count: HeadbuttTreeCount,
    /// Number of special trees declared by the ROM.
    special_tree_count: HeadbuttTreeCount,
    /// Pinned special-tree description; required and nullable.
    special_tree_location: Nullable<TreeLocation>,
    /// Source provenance for the area's Headbutt table.
    provenance: Value,
    /// Applicable encounter groups, in producer order.
    groups: Vec<HeadbuttGroupView>,
}

/// One applicable Headbutt encounter group.
#[derive(Debug, Serialize, Deserialize)]
struct HeadbuttGroupView {
    /// A, B, or C encounter table identity.
    group: HeadbuttGroup,
    /// ROM slot positions in source order.
    slots: Vec<HeadbuttSlotView>,
}

/// One slot in a Headbutt group.
#[derive(Debug, Serialize, Deserialize)]
struct HeadbuttSlotView {
    /// Original zero-based position in the six-slot table.
    slot: HeadbuttSlotIndex,
    /// Slot share in integer basis points.
    rate_bp: RateBasisPoints,
    /// Species identity, display name, and name provenance.
    species: HeadbuttSpeciesView,
    /// Lowest encounter level.
    min_level: Level,
    /// Highest encounter level.
    max_level: Level,
}

/// A Headbutt slot's species and producer name evidence.
#[derive(Debug, Serialize, Deserialize)]
struct HeadbuttSpeciesView {
    /// National Pokédex identifier.
    id: SpeciesId,
    /// Dataset display name.
    name: String,
    /// Provenance for the displayed name.
    provenance: Value,
}

/// Area detail response.
#[derive(Debug, Serialize, Deserialize)]
pub(super) struct AreaDetail {
    /// Area identity and display facts.
    area: AreaView,
    /// `null` means no encounter record was published; it does not mean none are
    /// possible in the game.
    encounters: Option<EncounterTableView>,
    /// ROM-derived Headbutt tree counts, groups, and slots; null for pre-v10 data.
    headbutt_encounters: Option<HeadbuttEncountersView>,
}

/// Expand to the `AreaDetail` document of area `a`.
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
    " THEN ",
    area_detail_json_sql!(),
    " END
     FROM datasets d
     LEFT JOIN areas a ON a.dataset_id = d.id AND a.area_id = $2
     WHERE d.id = $1"
);

/// Read one area's slots, requiring explicit slot intent.
pub(super) async fn area_detail(
    State(state): State<AppState>,
    path: Result<Path<String>, PathRejection>,
    query: Result<Query<AreaDetailQuery>, QueryRejection>,
) -> Result<Json<AreaDetail>, ApiError> {
    let Path(raw_area_id) = path.map_err(|_| ApiError::BadRequest("invalid area id"))?;
    let area_id = raw_area_id
        .parse::<u16>()
        .map_err(|_| ApiError::BadRequest("area id must be an integer from 0 to 65535"))?;
    let Query(query) = query.map_err(|_| ApiError::BadRequest("invalid area query parameters"))?;
    let scope = DatasetScope::require(query.dataset_id, query.hack)?;
    if query.fields.as_deref() != Some("slots") {
        return Err(ApiError::BadRequest("fields=slots is required"));
    }
    let sql = sqlx::query_as(AREA_DETAIL_SQL)
        .bind(*scope.dataset_id.as_uuid())
        .bind(i32::from(area_id));
    let missing = "area not found in selected dataset";
    Ok(Json(
        read_scoped(state.require_pool()?, sql, scope, missing).await?,
    ))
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
    use sgss_data::model::{Hack, Region};

    use super::region_text;

    const VALID_FIXTURE: &str =
        include_str!("../../../../sgss-data/fixtures/dataset-v3/valid.json");

    /// Read a required response property without panic-prone JSON indexing.
    fn json_field<'a>(value: &'a Value, key: &str) -> Result<&'a Value, std::io::Error> {
        value
            .get(key)
            .ok_or_else(|| std::io::Error::other(format!("missing JSON property {key}")))
    }
    /// Persisted facts of one Headbutt slot, ordered by group then slot position.
    #[derive(Debug, PartialEq, Eq, PartialOrd, Ord)]
    struct HeadbuttSlotFacts {
        /// Group spelling (`a`, `b`, `c`).
        group: String,
        /// Source slot position.
        slot: i16,
        /// Slot share in basis points.
        rate_bp: i16,
        /// Species id.
        species_id: i16,
        /// Lowest level.
        min_level: i16,
        /// Highest level.
        max_level: i16,
    }

    /// Tree counts and sorted slot facts of one Headbutt area.
    #[derive(Debug, PartialEq, Eq)]
    struct HeadbuttAreaFacts {
        /// Normal Headbutt tree count.
        normal_tree_count: i32,
        /// Special Headbutt tree count.
        special_tree_count: i32,
        /// Where the special trees are, when the producer published it.
        special_tree_location: Option<String>,
        /// Every slot, sorted.
        slots: Vec<HeadbuttSlotFacts>,
    }

    /// Read a required integer property without panic-prone JSON access.
    fn json_integer(value: &Value, key: &str) -> Result<i64, Box<dyn std::error::Error>> {
        json_field(value, key)?
            .as_i64()
            .ok_or_else(|| format!("JSON property {key} is not an integer").into())
    }

    impl HeadbuttAreaFacts {
        /// Facts of producer Headbutt area `area_id` from the attested fixture.
        fn from_producer(
            dataset: &sgss_data::model::Dataset,
            area_id: i32,
        ) -> Result<Self, Box<dyn std::error::Error>> {
            let area = dataset
                .headbutt_encounters
                .iter()
                .find(|area| i32::from(area.area.get()) == area_id)
                .ok_or("fixture has no Headbutt area for the served zone")?;
            let mut slots = Vec::new();
            for group in &area.groups {
                let group_name = serde_json::to_value(group.group)?
                    .as_str()
                    .ok_or("Headbutt group did not serialize as text")?
                    .to_owned();
                for slot in &group.slots {
                    slots.push(HeadbuttSlotFacts {
                        group: group_name.clone(),
                        slot: i16::from(slot.slot.get()),
                        rate_bp: i16::try_from(slot.rate_bp.get())?,
                        species_id: i16::try_from(slot.species.get())?,
                        min_level: i16::try_from(slot.min_level.get())?,
                        max_level: i16::try_from(slot.max_level.get())?,
                    });
                }
            }
            slots.sort();
            Ok(Self {
                normal_tree_count: i32::from(area.normal_tree_count.get()),
                special_tree_count: i32::from(area.special_tree_count.get()),
                special_tree_location: area
                    .special_tree_location
                    .as_ref()
                    .map(|location| location.as_str().to_owned()),
                slots,
            })
        }

        /// The same facts read back from a served `headbutt_encounters` object.
        fn from_served(headbutt: &Value) -> Result<Self, Box<dyn std::error::Error>> {
            let mut slots = Vec::new();
            for group in json_field(headbutt, "groups")?
                .as_array()
                .ok_or("Headbutt groups missing")?
            {
                let group_name = json_field(group, "group")?
                    .as_str()
                    .ok_or("Headbutt group name missing")?;
                for slot in json_field(group, "slots")?
                    .as_array()
                    .ok_or("Headbutt slots missing")?
                {
                    slots.push(HeadbuttSlotFacts {
                        group: group_name.to_owned(),
                        slot: i16::try_from(json_integer(slot, "slot")?)?,
                        rate_bp: i16::try_from(json_integer(slot, "rate_bp")?)?,
                        species_id: i16::try_from(json_integer(
                            json_field(slot, "species")?,
                            "id",
                        )?)?,
                        min_level: i16::try_from(json_integer(slot, "min_level")?)?,
                        max_level: i16::try_from(json_integer(slot, "max_level")?)?,
                    });
                }
            }
            slots.sort();
            Ok(Self {
                normal_tree_count: i32::try_from(json_integer(headbutt, "normal_tree_count")?)?,
                special_tree_count: i32::try_from(json_integer(headbutt, "special_tree_count")?)?,
                special_tree_location: match json_field(headbutt, "special_tree_location")? {
                    Value::Null => None,
                    Value::String(location) => Some(location.clone()),
                    _ => return Err("special_tree_location is neither text nor null".into()),
                },
                slots,
            })
        }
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
        let expected_headbutt_slots = producer_dataset
            .headbutt_encounters
            .iter()
            .flat_map(|area| &area.groups)
            .map(|group| group.slots.len())
            .sum::<usize>();
        assert!(
            expected_headbutt_slots > 0,
            "fixture must exercise Headbutt slot import"
        );

        let first = sgss_api::importer::import_json(pool, VALID_FIXTURE, "valid.json").await?;
        let repeat = sgss_api::importer::import_json(pool, VALID_FIXTURE, "valid.json").await?;
        assert_eq!(first.dataset_id, repeat.dataset_id);

        let (page_count, page_members, section_members, headbutt_slots): (i64, i64, i64, i64) =
            sqlx::query_as(
                "SELECT
                    (SELECT count(*) FROM location_pages WHERE dataset_id = $1),
                    (SELECT count(*) FROM location_page_areas WHERE dataset_id = $1),
                    (SELECT count(*) FROM location_section_areas WHERE dataset_id = $1),
                    (SELECT count(*) FROM headbutt_slots WHERE dataset_id = $1)",
            )
            .bind(*first.dataset_id.as_uuid())
            .fetch_one(pool)
            .await?;
        assert_eq!(page_count, i64::try_from(expected_page_count)?);
        assert_eq!(usize::try_from(page_members)?, expected_page_members);
        assert_eq!(usize::try_from(headbutt_slots)?, expected_headbutt_slots);
        assert_eq!(usize::try_from(section_members)?, expected_section_members);

        let revision_id: String = sqlx::query_scalar(
            "SELECT revision_id FROM location_pages
             WHERE dataset_id = $1 AND page_id = 295251",
        )
        .bind(*first.dataset_id.as_uuid())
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
        for (area_id, expected) in [(0, true), (1, true), (2, false)] {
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
        let member_headbutt = HeadbuttAreaFacts::from_served(json_field(
            page_areas.first().ok_or("page member missing")?,
            "headbutt_encounters",
        )?)?;
        assert!(
            member_headbutt.special_tree_location.is_some(),
            "fixture must exercise a published special-tree location"
        );
        assert_eq!(
            member_headbutt,
            HeadbuttAreaFacts::from_producer(&producer_dataset, 0)?
        );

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
        let headbutt_path = format!(
            "/api/areas/1?dataset_id={}&hack={}&fields=slots",
            first.dataset_id,
            first.hack.as_str()
        );
        let (status, headbutt_body) = request_with_pool(Some(pool.clone()), &headbutt_path).await;
        assert_eq!(status, StatusCode::OK);
        let headbutt_detail = headbutt_body.ok_or("Headbutt area detail returned invalid JSON")?;
        let served_headbutt =
            HeadbuttAreaFacts::from_served(json_field(&headbutt_detail, "headbutt_encounters")?)?;
        assert_eq!(
            served_headbutt
                .slots
                .len()
                .checked_add(member_headbutt.slots.len()),
            Some(expected_headbutt_slots)
        );
        assert_eq!(
            served_headbutt,
            HeadbuttAreaFacts::from_producer(&producer_dataset, 1)?
        );
        let empty_path = format!(
            "/api/areas/2?dataset_id={}&hack={}&fields=slots",
            first.dataset_id,
            first.hack.as_str()
        );
        let (status, empty_body) = request_with_pool(Some(pool.clone()), &empty_path).await;
        assert_eq!(status, StatusCode::OK);
        let empty_headbutt = json_field(
            &empty_body.ok_or("zero-count area detail returned invalid JSON")?,
            "headbutt_encounters",
        )?
        .clone();
        assert_eq!(
            json_field(&empty_headbutt, "groups")?,
            &serde_json::json!([])
        );
        assert_eq!(
            json_field(&empty_headbutt, "special_tree_location")?,
            &Value::Null
        );

        sqlx::query("UPDATE encounter_slots SET rate_bp = 0 WHERE dataset_id = $1 AND area_id = 1")
            .bind(*first.dataset_id.as_uuid())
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
        sqlx::query("DELETE FROM encounter_slots WHERE dataset_id = $1 AND area_id = 1")
            .bind(*first.dataset_id.as_uuid())
            .execute(pool)
            .await?;
        let area_list_url = format!(
            "/api/areas?dataset_id={}&hack={}&fields=encounter_presence",
            first.dataset_id,
            first.hack.as_str()
        );
        for url in [&index_url, &area_list_url] {
            let (status, body) = request_with_pool(Some(pool.clone()), url).await;
            assert_eq!(status, StatusCode::OK);
            let body = body.ok_or("Headbutt-only presence returned invalid JSON")?;
            let area = json_field(&body, "areas")?
                .as_array()
                .and_then(|areas| {
                    areas
                        .iter()
                        .find(|area| area.get("id").and_then(Value::as_u64) == Some(1))
                })
                .ok_or("Headbutt-only fixture area missing")?;
            assert_eq!(json_field(area, "has_encounters")?, &Value::Bool(true));
        }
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
        .bind(*first.dataset_id.as_uuid())
        .bind(first.hack.as_str())
        .fetch_one(pool)
        .await?;
        sqlx::query(
            "ALTER TABLE location_pages
             ADD CONSTRAINT test_reject_cave_page CHECK (page_id <> 295251) NOT VALID",
        )
        .execute(pool)
        .await?;
        sgss_api::importer::import_json(pool, VALID_FIXTURE, "rollback attempt")
            .await
            .expect_err("a rejected page row must roll back the whole import");
        let after_failure: (i64, i64, i64, Uuid) = sqlx::query_as(
            "SELECT
                (SELECT count(*) FROM location_pages WHERE dataset_id = $1),
                (SELECT count(*) FROM location_page_areas WHERE dataset_id = $1),
                (SELECT count(*) FROM encounter_slots WHERE dataset_id = $1),
                (SELECT dataset_id FROM published_datasets WHERE hack = $2)",
        )
        .bind(*first.dataset_id.as_uuid())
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

        // A zone lacking any canonical column is pre-v9 history: every route
        // that serves it reports the v9-import requirement instead of guessing.
        sqlx::query(
            "UPDATE areas SET location_identity = NULL WHERE dataset_id = $1 AND area_id = 0",
        )
        .bind(*first.dataset_id.as_uuid())
        .execute(pool)
        .await?;
        let pre_v9_area = format!(
            "/api/areas/0?dataset_id={}&hack=sacred_gold&fields=slots",
            first.dataset_id
        );
        for path in [&index_url, &page_url, &pre_v9_area] {
            let (status, body) = request_with_pool(Some(pool.clone()), path).await;
            assert_eq!(status, StatusCode::SERVICE_UNAVAILABLE, "{path}");
            assert_eq!(
                body,
                Some(serde_json::json!({"error": "canonical locations require a v9 import"})),
                "{path}"
            );
        }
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

    #[tokio::test(flavor = "current_thread")]
    async fn closed_pool_failures_are_generic_json() -> Result<(), Box<dyn std::error::Error>> {
        let subscriber = tracing_subscriber::fmt()
            .json()
            .with_test_writer()
            .with_max_level(tracing::Level::INFO)
            .finish();
        let _subscriber = tracing::subscriber::set_default(subscriber);
        let pool = PgPoolOptions::new()
            .min_connections(0)
            .connect_lazy("postgres://sgss_refactor:unused@127.0.0.1:1/unused")?;
        pool.close().await;

        for path in [
            "/api/datasets",
            "/api/areas?dataset_id=00000000-0000-0000-0000-000000000000&hack=sacred_gold",
            "/api/areas/0?dataset_id=00000000-0000-0000-0000-000000000000&hack=sacred_gold&fields=slots",
            "/api/locations?dataset_id=00000000-0000-0000-0000-000000000000&hack=sacred_gold",
            "/api/locations/1?dataset_id=00000000-0000-0000-0000-000000000000&hack=sacred_gold&revision_id=1&fields=slots",
        ] {
            let (status, body) = request_with_pool(Some(pool.clone()), path).await;
            assert_eq!(status, StatusCode::INTERNAL_SERVER_ERROR, "{path}");
            assert_eq!(
                body,
                Some(serde_json::json!({"error": "database request failed"})),
                "{path}"
            );
        }
        Ok(())
    }

    /// SQL filter spellings and producer hack spellings round-trip through wire decoding.
    #[test]
    fn enum_database_spellings_round_trip_through_wire_decoding() {
        for region in [Region::Johto, Region::Kanto, Region::Postgame] {
            let decoded = serde_json::from_value::<Region>(Value::from(region_text(region)));
            assert!(matches!(decoded, Ok(decoded) if decoded == region));
        }
        for hack in [Hack::SacredGold, Hack::StormSilver] {
            let decoded = serde_json::from_value::<Hack>(Value::from(hack.as_str()));
            assert!(matches!(decoded, Ok(decoded) if decoded == hack));
        }
        serde_json::from_value::<Region>(Value::from("Johto"))
            .expect_err("region spellings are lowercase");
    }
}
