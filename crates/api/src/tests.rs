//! Router checks: every API route through the router `main` serves.

use std::path::PathBuf;

use axum::body::Body;
use axum::http::{Request, StatusCode};
use serde_json::{Value, json};
use sgss_api::importer::import_json;
use sgss_data::model::Hack;
use sgss_domain::ServiceIdentity;
use sqlx::PgPool;
use sqlx::postgres::PgPoolOptions;
use tower::ServiceExt as _;
use uuid::Uuid;

use crate::{AppState, DEFAULT_STATIC_DIR, router};

const VALID_FIXTURE: &str =
    include_str!("../../../vendor/sgss-data/fixtures/dataset-v3/valid.json");
/// Selection of a well-formed dataset that no database holds.
const NIL_SCOPE: &str = "dataset_id=00000000-0000-0000-0000-000000000000&hack=sacred_gold";

/// Send one GET through the production router; a body that is not JSON reads as `Null`.
async fn get(pool: Option<&PgPool>, path: &str) -> (StatusCode, Value) {
    let app = router(
        AppState {
            pool: pool.cloned(),
        },
        &PathBuf::from(DEFAULT_STATIC_DIR),
    );
    let request = Request::builder()
        .uri(path)
        .body(Body::empty())
        .expect("test paths are valid URIs");
    let Ok(response) = app.oneshot(request).await;
    let status = response.status();
    let bytes = axum::body::to_bytes(response.into_body(), 16 << 20)
        .await
        .expect("body fits the cap");
    (
        status,
        serde_json::from_slice(&bytes).unwrap_or(Value::Null),
    )
}

/// Malformed selections are fixed JSON client errors, answered before any pool access.
#[tokio::test]
async fn malformed_requests_are_json_client_errors() {
    let bad = StatusCode::BAD_REQUEST;
    let area_id_range = "area id must be an integer from 0 to 65535";
    for (path, status, error) in [
        (
            "/api/not-a-route".to_owned(),
            StatusCode::NOT_FOUND,
            "API route not found",
        ),
        (
            "/api/areas/0?fields=slots".to_owned(),
            bad,
            "dataset_id is required",
        ),
        (
            format!("/api/areas/not-a-number?{NIL_SCOPE}&fields=slots"),
            bad,
            area_id_range,
        ),
        (
            format!("/api/areas/65536?{NIL_SCOPE}&fields=slots"),
            bad,
            area_id_range,
        ),
        (
            "/api/areas/0?dataset_id=x&hack=sacred_gold&fields=slots".to_owned(),
            bad,
            "invalid area query parameters",
        ),
        (
            format!("/api/areas/0?{NIL_SCOPE}"),
            bad,
            "fields=slots is required",
        ),
        ("/api/locations".to_owned(), bad, "dataset_id is required"),
        (
            "/api/locations?dataset_id=00000000-0000-0000-0000-000000000000".to_owned(),
            bad,
            "hack is required",
        ),
        (
            format!("/api/locations/0?{NIL_SCOPE}&revision_id=1&fields=slots"),
            bad,
            "page_id must be an integer from 1 to 4294967295",
        ),
        (
            format!("/api/locations/1?{NIL_SCOPE}"),
            bad,
            "revision_id is required",
        ),
        (
            format!("/api/locations/1?{NIL_SCOPE}&revision_id=1"),
            bad,
            "fields=slots is required",
        ),
    ] {
        assert_eq!(
            get(None, &path).await,
            (status, json!({ "error": error })),
            "{path}"
        );
    }
}

/// A failing pool answers the generic 500, never driver details.
#[tokio::test(flavor = "current_thread")]
async fn closed_pool_failures_are_generic_json() -> Result<(), Box<dyn std::error::Error>> {
    let subscriber = tracing_subscriber::fmt().json().with_test_writer().finish();
    let _subscriber = tracing::subscriber::set_default(subscriber);
    let pool =
        PgPoolOptions::new().connect_lazy("postgres://sgss_refactor:unused@127.0.0.1:1/unused")?;
    pool.close().await;
    for path in [
        "/api/datasets".to_owned(),
        format!("/api/areas/0?{NIL_SCOPE}&fields=slots"),
        format!("/api/locations?{NIL_SCOPE}"),
        format!("/api/locations/1?{NIL_SCOPE}&revision_id=1&fields=slots"),
    ] {
        let answer = (
            StatusCode::INTERNAL_SERVER_ERROR,
            json!({ "error": "database request failed" }),
        );
        assert_eq!(get(Some(&pool), &path).await, answer, "{path}");
    }
    Ok(())
}

#[tokio::test]
async fn version_route_reports_the_running_identity() -> Result<(), serde_json::Error> {
    assert_eq!(
        get(None, "/api/version").await,
        (
            StatusCode::OK,
            serde_json::to_value(ServiceIdentity::current())?
        )
    );
    Ok(())
}

/// Stored hack spellings round-trip through wire decoding.
#[test]
fn hack_database_spellings_round_trip_through_wire_decoding() {
    for hack in [Hack::SacredGold, Hack::StormSilver] {
        assert_eq!(
            serde_json::from_value::<Hack>(Value::from(hack.as_str())).ok(),
            Some(hack)
        );
    }
}

/// Exercise import replacement, API presence states and transactional rollback
/// against a uniquely owned schema in a dedicated PostgreSQL test database.
#[tokio::test]
#[ignore = "requires SGSS_TEST_DATABASE_URL pointing at a dedicated test database"]
async fn location_lifecycle_and_presence() -> Result<(), Box<dyn std::error::Error>> {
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

/// Page, page-member and section-member counts of a catalog's or index's `pages`.
fn catalog_counts(pages: &Value) -> (usize, usize, usize) {
    let items = |value: &Value| value.as_array().cloned().unwrap_or_default();
    let pages = items(pages);
    let sections = pages.iter().flat_map(|page| items(&page["sections"]));
    (
        pages.len(),
        pages
            .iter()
            .map(|page| items(&page["area_ids"]).len())
            .sum(),
        sections
            .map(|section| items(&section["area_ids"]).len())
            .sum(),
    )
}

/// A served Headbutt object in the producer's spelling, naming species by id.
fn as_produced(served: &Value) -> Value {
    let mut area = served.clone();
    for group in area["groups"].as_array_mut().into_iter().flatten() {
        for slot in group["slots"].as_array_mut().into_iter().flatten() {
            slot["species"] = slot["species"]["id"].take();
        }
    }
    area
}

#[expect(
    clippy::too_many_lines,
    reason = "one disposable-schema regression proves import replacement, read states, identity switching, and rollback together"
)]
async fn exercise_location_lifecycle(pool: &PgPool) -> Result<(), Box<dyn std::error::Error>> {
    let fixture: Value = serde_json::from_str(VALID_FIXTURE)?;
    let first = import_json(pool, VALID_FIXTURE, "valid.json").await?;
    assert_eq!(
        import_json(pool, VALID_FIXTURE, "valid.json")
            .await?
            .dataset_id,
        first.dataset_id
    );
    let id = first.dataset_id;
    let ok = async |path: &str| {
        let (status, body) = get(Some(pool), path).await;
        assert_eq!(status, StatusCode::OK, "{path}: {body}");
        body
    };
    let has_encounters = |index: &Value, area_id: u64| {
        let areas = index["areas"].as_array().cloned().unwrap_or_default();
        areas
            .into_iter()
            .find(|area| area["id"] == area_id)
            .map(|area| area["has_encounters"].clone())
    };
    let produced_headbutt = |area_id: u64| {
        let areas = fixture["headbutt_encounters"]
            .as_array()
            .cloned()
            .unwrap_or_default();
        let mut area = areas
            .into_iter()
            .find(|area| area["area"] == area_id)
            .unwrap_or_default();
        area.as_object_mut().map(|fields| fields.remove("area"));
        area
    };

    let index_url = format!("/api/locations?dataset_id={id}&hack=sacred_gold");
    let index = ok(&index_url).await;
    assert_eq!(
        catalog_counts(&index["pages"]),
        catalog_counts(&fixture["location_catalog"]["pages"])
    );
    for (area_id, expected) in [(0, true), (1, true), (2, false)] {
        assert_eq!(has_encounters(&index, area_id), Some(Value::Bool(expected)));
    }

    let revision_id: String = sqlx::query_scalar(
        "SELECT revision_id FROM location_pages WHERE dataset_id = $1 AND page_id = 295251",
    )
    .bind(id.as_uuid())
    .fetch_one(pool)
    .await?;
    let page_url = format!(
        "/api/locations/295251?dataset_id={id}&hack=sacred_gold&revision_id={revision_id}&fields=slots"
    );
    let page = ok(&page_url).await;
    assert_eq!(page["areas"].as_array().map(Vec::len), Some(1));
    let member = &page["areas"][0];
    assert_eq!(member["area"]["id"], 0);
    assert!(member["headbutt_encounters"]["special_tree_location"].is_string());
    assert_eq!(
        as_produced(&member["headbutt_encounters"]),
        produced_headbutt(0)
    );

    let area_url = |area_id: u64| {
        format!("/api/areas/{area_id}?dataset_id={id}&hack=sacred_gold&fields=slots")
    };
    let no_table = ok(&area_url(0)).await;
    assert_eq!(no_table["area"]["encounter_source"]["status"], "no_table");
    assert!(no_table["encounters"].is_null());
    let table = ok(&area_url(1)).await;
    assert_eq!(table["area"]["encounter_source"]["status"], "table");
    assert_eq!(
        table["encounters"]["slots"].as_array().map(Vec::len),
        Some(5)
    );
    assert_eq!(
        as_produced(&table["headbutt_encounters"]),
        produced_headbutt(1)
    );
    let empty = ok(&area_url(2)).await;
    assert_eq!(empty["area"]["encounter_source"]["status"], "table");
    assert_eq!(empty["encounters"]["slots"], json!([]));
    assert_eq!(empty["headbutt_encounters"]["groups"], json!([]));
    assert!(empty["headbutt_encounters"]["special_tree_location"].is_null());

    // Presence means published slots, whatever their rate, or Headbutt slots alone.
    for change in [
        "UPDATE encounter_slots SET rate_bp = 0",
        "DELETE FROM encounter_slots",
    ] {
        sqlx::query(&format!("{change} WHERE dataset_id = $1 AND area_id = 1"))
            .bind(id.as_uuid())
            .execute(pool)
            .await?;
        assert_eq!(
            has_encounters(&ok(&index_url).await, 1),
            Some(Value::Bool(true)),
            "{change}"
        );
    }
    import_json(pool, VALID_FIXTURE, "valid.json").await?;

    let mut second_document = fixture.clone();
    second_document["producer"]["version"] = json!("lifecycle-second");
    let second = import_json(
        pool,
        &serde_json::to_string(&second_document)?,
        "second producer identity",
    )
    .await?;
    assert_ne!(second.dataset_id, id);
    assert_eq!(
        ok("/api/datasets").await["datasets"]
            .as_array()
            .map(Vec::len),
        Some(2)
    );
    assert_eq!(
        import_json(pool, VALID_FIXTURE, "valid.json")
            .await?
            .dataset_id,
        id
    );
    assert_eq!(
        ok("/api/datasets?published=true").await["datasets"][0]["id"],
        json!(id)
    );

    let snapshot = async || -> Result<(i64, i64, i64, Uuid), sqlx::Error> {
        sqlx::query_as(
            "SELECT
                (SELECT count(*) FROM location_pages WHERE dataset_id = $1),
                (SELECT count(*) FROM location_page_areas WHERE dataset_id = $1),
                (SELECT count(*) FROM encounter_slots WHERE dataset_id = $1),
                (SELECT dataset_id FROM published_datasets WHERE hack = 'sacred_gold')",
        )
        .bind(id.as_uuid())
        .fetch_one(pool)
        .await
    };
    let before_failure = snapshot().await?;
    sqlx::query("ALTER TABLE location_pages ADD CONSTRAINT test_reject_cave_page CHECK (page_id <> 295251) NOT VALID")
        .execute(pool)
        .await?;
    import_json(pool, VALID_FIXTURE, "rollback attempt")
        .await
        .expect_err("a rejected page row must roll back the whole import");
    assert_eq!(snapshot().await?, before_failure);

    for (path, status) in [
        (
            format!("/api/locations?dataset_id={id}&hack=storm_silver"),
            StatusCode::BAD_REQUEST,
        ),
        (
            format!(
                "/api/locations/4294967296?dataset_id={id}&hack=sacred_gold&revision_id=1&fields=slots"
            ),
            StatusCode::BAD_REQUEST,
        ),
        (
            format!(
                "/api/locations/295251?dataset_id={id}&hack=sacred_gold&revision_id=01&fields=slots"
            ),
            StatusCode::BAD_REQUEST,
        ),
        (
            format!("/api/locations/1?dataset_id={id}&hack=sacred_gold&revision_id=1&fields=slots"),
            StatusCode::NOT_FOUND,
        ),
    ] {
        assert_eq!(get(Some(pool), &path).await.0, status, "{path}");
    }

    // A zone lacking any canonical column is pre-v9 history: every route
    // that serves it reports the v9-import requirement instead of guessing.
    sqlx::query("UPDATE areas SET location_identity = NULL WHERE dataset_id = $1 AND area_id = 0")
        .bind(id.as_uuid())
        .execute(pool)
        .await?;
    for path in [&index_url, &page_url, &area_url(0)] {
        let answer = (
            StatusCode::SERVICE_UNAVAILABLE,
            json!({ "error": "canonical locations require a v9 import" }),
        );
        assert_eq!(get(Some(pool), path).await, answer, "{path}");
    }
    Ok(())
}
