//! Dataset listing and area/encounter HTTP handlers.

use axum::Json;
use axum::extract::rejection::{PathRejection, QueryRejection};
use axum::extract::{Path, Query, State};
use serde::{Deserialize, Serialize};
use sgss_data::model::{Hack, Region};
use sgss_data::scalars::AreaId;
use sqlx::FromRow;
use uuid::Uuid;

use super::AppState;
use crate::error::{ApiError, database_failure};
use projection::{
    AREA_DETAIL_SQL, AreaDetail, AreaDetailRow, DatasetScope, area_detail_from_rows,
    area_has_slots_sql, area_id_from_database, decode_enum,
};
use sgss_api::DatasetId;

/// Query parameters shared by the dataset-scoped area list.
#[derive(Debug, Deserialize)]
#[expect(
    clippy::redundant_pub_crate,
    reason = "parent-only API visibility; pub is rejected by unreachable_pub"
)]
pub(super) struct AreaListQuery {
    /// Exact dataset row returned by `/api/datasets`.
    dataset_id: Option<DatasetId>,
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
    dataset_id: Option<DatasetId>,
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
    id: DatasetId,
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

/// Expand to the area list for dataset `$1`, with slot presence when `$2` is true; the argument is the `areas` join, the only clause that differs by region filter.
macro_rules! area_list_sql {
    ($areas_join:literal) => {
        concat!(
            "SELECT d.hack AS dataset_hack, a.area_id, a.rom_name, a.region,
                    CASE WHEN $2 THEN ",
            area_has_slots_sql!(),
            " ELSE FALSE END AS has_encounters
             FROM datasets d ",
            $areas_join,
            " WHERE d.id = $1"
        )
    };
}

/// Area list query without a region filter.
const AREA_LIST_SQL: &str = area_list_sql!("LEFT JOIN areas a ON a.dataset_id = d.id");

/// Area list query with region filter parameter `$3`.
const REGION_AREA_LIST_SQL: &str =
    area_list_sql!("LEFT JOIN areas a ON a.dataset_id = d.id AND a.region = $3");

/// Expand to the dataset identity projection from its selected relation.
macro_rules! dataset_list_sql {
    ($from:literal) => {
        concat!(
            "SELECT d.id, d.schema_version, d.producer_name, d.producer_version, d.hack,
                    d.hack_version, d.rom_title, d.game_code FROM ",
            $from
        )
    };
}

/// All imported dataset identities.
const DATASET_LIST_SQL: &str = dataset_list_sql!("datasets d");

/// Dataset identities selected by each hack's publication pointer.
const PUBLISHED_DATASET_LIST_SQL: &str = dataset_list_sql!(
    "published_datasets p JOIN datasets d ON d.id = p.dataset_id AND d.hack = p.hack"
);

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
    let pool = state.require_pool()?;
    let sql = if query.published == Some(true) {
        PUBLISHED_DATASET_LIST_SQL
    } else {
        DATASET_LIST_SQL
    };
    let rows = sqlx::query_as::<_, DatasetRow>(sql)
        .fetch_all(pool)
        .await
        .map_err(|error| database_failure!(error, "dataset list query failed"))?;

    let datasets = rows
        .into_iter()
        .map(|row| {
            Ok(DatasetView {
                id: DatasetId::new(row.id),
                schema_version: row.schema_version,
                producer: ProducerView {
                    name: row.producer_name,
                    version: row.producer_version,
                },
                game: GameView {
                    hack: decode_enum(&row.hack)?,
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
    let scope = DatasetScope::require(query.dataset_id, query.hack)?;
    let include_encounter_presence = match query.fields.as_deref() {
        None => false,
        Some("encounter_presence") => true,
        Some(_) => return Err(ApiError::BadRequest("unsupported area fields")),
    };
    let pool = state.require_pool()?;

    let rows = match query.region {
        Some(region) => {
            sqlx::query_as::<_, AreaListRow>(REGION_AREA_LIST_SQL)
                .bind(*scope.dataset_id.as_uuid())
                .bind(include_encounter_presence)
                .bind(region_text(region))
                .fetch_all(pool)
                .await
        }
        None => {
            sqlx::query_as::<_, AreaListRow>(AREA_LIST_SQL)
                .bind(*scope.dataset_id.as_uuid())
                .bind(include_encounter_presence)
                .fetch_all(pool)
                .await
        }
    }
    .map_err(|error| database_failure!(error, "area list query failed"))?;

    let Some(first) = rows.first() else {
        return Err(ApiError::NotFound("dataset not found"));
    };
    let selected_hack = first.dataset_hack.clone();
    scope.require_hack(&selected_hack)?;

    let mut areas = Vec::with_capacity(rows.len());
    for row in rows {
        if row.dataset_hack != selected_hack {
            return Err(ApiError::Internal);
        }
        match (row.area_id, row.rom_name, row.region) {
            (Some(area_id), Some(rom_name), Some(region)) => areas.push(AreaListItem {
                id: area_id_from_database(area_id)?,
                rom_name,
                region: decode_enum(&region)?,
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
    let scope = DatasetScope::require(query.dataset_id, query.hack)?;
    if query.fields.as_deref() != Some("slots") {
        return Err(ApiError::BadRequest("fields=slots is required"));
    }
    let pool = state.require_pool()?;

    let rows = sqlx::query_as::<_, AreaDetailRow>(AREA_DETAIL_SQL)
        .bind(*scope.dataset_id.as_uuid())
        .bind(i32::from(area_id.get()))
        .fetch_all(pool)
        .await
        .map_err(|error| database_failure!(error, "area detail query failed"))?;

    Ok(Json(area_detail_from_rows(rows, scope)?))
}

/// Return a producer enum's SQL spelling without allocating a formatted string.
const fn region_text(region: Region) -> &'static str {
    match region {
        Region::Johto => "johto",
        Region::Kanto => "kanto",
        Region::Postgame => "postgame",
    }
}

#[expect(
    clippy::redundant_pub_crate,
    reason = "parent-only API visibility; pub is rejected by unreachable_pub"
)]
pub(super) mod location;
mod projection;
#[cfg(test)]
mod tests {
    //! Query parsing and deliberate API errors that do not need PostgreSQL.

    use std::path::PathBuf;

    use axum::body::Body;
    use axum::http::{Request, StatusCode};
    use serde_json::Value;
    use sqlx::PgPool;
    use sqlx::postgres::PgPoolOptions;
    use sqlx::types::Json as SqlJson;
    use tower::ServiceExt as _;
    use uuid::Uuid;

    use crate::{AppState, DEFAULT_STATIC_DIR, router};
    use sgss_data::model::{Hack, Region};

    use super::projection::{RomEventMember, RomMatrixMember, ZoneColumns, ZoneView, decode_enum};
    use super::region_text;
    use crate::error::ApiError;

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
            assert!(
                matches!(decode_enum::<Region>(region_text(region)), Ok(decoded) if decoded == region)
            );
        }
        for hack in [Hack::SacredGold, Hack::StormSilver] {
            assert!(matches!(decode_enum::<Hack>(hack.as_str()), Ok(decoded) if decoded == hack));
        }
        assert!(matches!(
            decode_enum::<Region>("Johto"),
            Err(ApiError::Internal)
        ));
    }

    /// Convert one persisted zone whose ROM-map and canonical columns may be absent.
    fn zone_from_columns(
        matrix_member: Option<i32>,
        event_member: Option<i32>,
        location_identity: Option<Value>,
        encounter_source: Option<Value>,
    ) -> Result<ZoneView, ApiError> {
        ZoneView::from_columns(ZoneColumns {
            area_id: 1,
            rom_name: "Route 29".to_owned(),
            region: "johto",
            matrix_member: matrix_member.map(RomMatrixMember),
            event_member: event_member.map(RomEventMember),
            location_identity: location_identity.map(SqlJson),
            encounter_source: encounter_source.map(SqlJson),
        })
    }

    /// A pre-v9 import lacks one of the canonical zone columns: that is the
    /// documented 503, while a present but out-of-range member is corrupt data.
    #[test]
    fn zone_columns_distinguish_pre_v9_imports_from_corrupt_members() {
        let present = || Some(Value::Null);
        for (case, result) in [
            (
                "matrix member",
                zone_from_columns(None, Some(2), present(), present()),
            ),
            (
                "event member",
                zone_from_columns(Some(1), None, present(), present()),
            ),
            (
                "location identity",
                zone_from_columns(Some(1), Some(2), None, present()),
            ),
            (
                "encounter source",
                zone_from_columns(Some(1), Some(2), present(), None),
            ),
        ] {
            assert!(
                matches!(result, Err(ApiError::CanonicalLocationsUnavailable)),
                "absent {case} must report the v9-import requirement"
            );
        }
        for (case, result) in [
            (
                "matrix member",
                zone_from_columns(Some(65_536), Some(2), present(), present()),
            ),
            (
                "event member",
                zone_from_columns(Some(1), Some(-1), present(), present()),
            ),
        ] {
            assert!(
                matches!(result, Err(ApiError::Internal)),
                "out-of-range {case} is a database fault"
            );
        }
    }
}
