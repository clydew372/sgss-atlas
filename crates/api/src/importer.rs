//! Validating and atomically publishing the area/encounter/location slice of a dataset.

use crate::DatasetId;
use anyhow::Context as _;
use sgss_data::conformance::{self, Report};
use sgss_data::model::{Dataset, Hack};
use sqlx::types::Json;
use sqlx::{PgPool, Postgres, Transaction};
use uuid::Uuid;

/// Identity and persistence details from one committed import.
#[derive(Debug)]
pub struct ImportReceipt {
    /// Stable database identity for this exact producer/game/schema dataset.
    pub dataset_id: DatasetId,
    /// Dataset schema version checked by the producer parser.
    pub schema_version: String,
    /// Hack named by the producer document.
    pub hack: Hack,
    /// Hack release named by the producer document.
    pub hack_version: String,
    /// Conformance receipt from the producer attester.
    pub conformance: Report,
}

/// Parse, attest, and atomically import one complete producer-supported dataset.
///
/// The producer parser and attester run before migrations or data writes. Area,
/// species/form names, encounter slots, location pages/sections/memberships, and
/// their field provenance are replaced under the dataset's full identity in one
/// transaction. Exact repeats keep their dataset UUID and do not accumulate
/// child rows.
///
/// # Errors
/// Returns an error for invalid JSON/schema/conformance, migration or database
/// failures, or missing required producer provenance.
pub async fn import_json(
    pool: &PgPool,
    document: &str,
    source: &str,
) -> anyhow::Result<ImportReceipt> {
    let (dataset, conformance) = validate_document(document, source)?;
    crate::migrate_database(pool)
        .await
        .context("applying Atlas database migrations")?;

    let mut transaction = pool.begin().await.context("starting import transaction")?;
    let dataset_id = publish(&mut transaction, &dataset).await?;
    transaction
        .commit()
        .await
        .context("committing dataset import")?;

    Ok(ImportReceipt {
        dataset_id,
        schema_version: dataset.schema_version.to_string(),
        hack: dataset.game.hack,
        hack_version: dataset.game.hack_version.clone(),
        conformance,
    })
}

/// Use the producer's version-aware parser and full conformance attester.
fn validate_document(document: &str, source: &str) -> anyhow::Result<(Dataset, Report)> {
    let dataset =
        Dataset::parse(document).with_context(|| format!("parsing dataset document {source}"))?;
    let report = conformance::attest(&dataset)
        .with_context(|| format!("attesting dataset document {source}"))?;
    Ok((dataset, report))
}

/// Prepare dataset identity, clear its prior children, then publish the slice.
///
/// Each section of the producer document is bound once as JSONB and expanded
/// into its tables by one set-based statement, so the database parses each
/// record once and no intermediate row values are built here.
async fn publish(
    transaction: &mut Transaction<'_, Postgres>,
    dataset: &Dataset,
) -> anyhow::Result<DatasetId> {
    let dataset_id = sqlx::query_scalar::<_, Uuid>(
        "INSERT INTO datasets (
             id, schema_version, producer_name, producer_version, hack,
             hack_version, rom_title, game_code
         )
         SELECT $1, $2, $3, $4, hack, hack_version, rom_title, game_code
         FROM jsonb_to_record($5)
             AS game(hack text, hack_version text, rom_title text, game_code text)
         ON CONFLICT (
             schema_version, producer_name, producer_version, hack,
             hack_version, rom_title, game_code
         ) DO UPDATE SET producer_version = EXCLUDED.producer_version
         RETURNING id",
    )
    .bind(Uuid::new_v4())
    .bind(dataset.schema_version.to_string())
    .bind(&dataset.producer.name)
    .bind(&dataset.producer.version)
    .bind(Json(&dataset.game))
    .fetch_one(&mut **transaction)
    .await
    .context("upserting dataset identity")?;

    // Child rows cascade from these three roots; species go last because
    // encounter slots reference them without cascading.
    for (statement, context) in [
        (
            "DELETE FROM location_catalogs WHERE dataset_id = $1",
            "removing prior location catalog rows",
        ),
        (
            "DELETE FROM areas WHERE dataset_id = $1",
            "removing prior area and encounter rows",
        ),
        (
            "DELETE FROM species_forms WHERE dataset_id = $1",
            "removing prior species/form rows",
        ),
    ] {
        sqlx::query(statement)
            .bind(dataset_id)
            .execute(&mut **transaction)
            .await
            .context(context)?;
    }

    load(transaction, &AREAS, dataset_id, &dataset.areas).await?;
    load(transaction, &SPECIES, dataset_id, &dataset.species).await?;
    load(
        transaction,
        &LOCATIONS,
        dataset_id,
        &dataset.location_catalog,
    )
    .await?;
    load(transaction, &ENCOUNTERS, dataset_id, &dataset.encounters).await?;
    load(
        transaction,
        &HEADBUTT,
        dataset_id,
        &dataset.headbutt_encounters,
    )
    .await?;

    sqlx::query(
        "INSERT INTO published_datasets (hack, dataset_id)
         VALUES ($1, $2)
         ON CONFLICT (hack) DO UPDATE SET dataset_id = EXCLUDED.dataset_id",
    )
    .bind(dataset.game.hack.as_str())
    .bind(dataset_id)
    .execute(&mut **transaction)
    .await
    .context("publishing active dataset identity")?;

    Ok(DatasetId::new(dataset_id))
}

/// One set-based statement loading a dataset section, with its failure context.
struct Load {
    /// What the statement inserts, reported when it fails.
    context: &'static str,
    /// Statement taking the dataset id as `$1` and the section as JSONB `$2`.
    sql: &'static str,
}

/// Run `statement` with `section` bound as its JSONB input.
async fn load(
    transaction: &mut Transaction<'_, Postgres>,
    statement: &Load,
    dataset_id: Uuid,
    section: &(impl serde::Serialize + Sync),
) -> anyhow::Result<()> {
    sqlx::query(statement.sql)
        .bind(dataset_id)
        .bind(Json(section))
        .execute(&mut **transaction)
        .await
        .context(statement.context)?;
    Ok(())
}

/// Areas with their ROM names, map members, identities, and provenance.
const AREAS: Load = Load {
    context: "inserting areas",
    sql: "
    INSERT INTO areas (
        dataset_id, area_id, rom_name, rom_matrix_member, rom_event_member,
        location_identity, encounter_source, region, provenance
    )
    SELECT $1, area, rom_name, (rom_map ->> 'matrix_member')::int,
           (rom_map ->> 'event_member')::int, location_identity,
           encounter_source, region, provenance
    FROM jsonb_to_recordset($2) AS a(
        area int, rom_name text, rom_map jsonb, location_identity jsonb,
        encounter_source jsonb, region text, provenance jsonb
    )",
};

/// Species/form display names, each with only its name provenance.
const SPECIES: Load = Load {
    context: "inserting species/form names",
    sql: r#"
    INSERT INTO species_forms (dataset_id, species_id, form_id, name, name_provenance)
    SELECT $1, species, form, name,
           jsonb_path_query_array(provenance, '$[*] ? (@.field == "name")')
    FROM jsonb_to_recordset($2)
        AS s(species smallint, form smallint, name text, provenance jsonb)"#,
};

/// The location catalog, its pages and sections in producer order, and their
/// exact area memberships.
const LOCATIONS: Load = Load {
    context: "inserting the location catalog",
    sql: "
    WITH catalog AS (
        INSERT INTO location_catalogs (
            dataset_id, category_title, category_revision_id, category_permalink,
            membership_sha256, provenance
        )
        SELECT $1, category_title, category_revision_id, category_permalink,
               membership_sha256, provenance
        FROM jsonb_to_record($2) AS c(
            category_title text, category_revision_id text,
            category_permalink text, membership_sha256 text, provenance jsonb
        )
    ), pages AS (
        SELECT p.*, page_position - 1 AS page_ordinal
        FROM jsonb_array_elements($2 -> 'pages')
                 WITH ORDINALITY AS e(page, page_position),
             jsonb_to_record(e.page) AS p(
                 page_id bigint, namespace int, canonical_title text,
                 revision_id text, permalink text, source_kind text,
                 source_path text, source_sha256 text, readable_path text,
                 readable_sha256 text, role text, coverage jsonb,
                 provenance jsonb, area_ids jsonb, sections jsonb
             )
    ), inserted_pages AS (
        INSERT INTO location_pages (
            dataset_id, page_id, ordinal, namespace, canonical_title, revision_id,
            permalink, source_kind, source_path, source_sha256, readable_path,
            readable_sha256, role, coverage, provenance
        )
        SELECT $1, page_id, page_ordinal, namespace, canonical_title, revision_id,
               permalink, source_kind, source_path, source_sha256, readable_path,
               readable_sha256, role, coverage, provenance
        FROM pages
    ), page_areas AS (
        INSERT INTO location_page_areas (dataset_id, page_id, area_id)
        SELECT $1, page_id, area_id::int
        FROM pages, jsonb_array_elements_text(area_ids) AS area_id
    ), sections AS (
        SELECT pages.page_id, s.*, section_position - 1 AS section_ordinal
        FROM pages,
             jsonb_array_elements(pages.sections)
                 WITH ORDINALITY AS e(section, section_position),
             jsonb_to_record(e.section) AS s(
                 section_id bigint, heading_path jsonb, coverage jsonb,
                 guide_scope jsonb, provenance jsonb, area_ids jsonb
             )
    ), inserted_sections AS (
        INSERT INTO location_sections (
            dataset_id, page_id, section_id, ordinal, heading_path,
            coverage, guide_scope, provenance
        )
        SELECT $1, page_id, section_id, section_ordinal, heading_path,
               coverage, guide_scope, provenance
        FROM sections
    )
    INSERT INTO location_section_areas (dataset_id, page_id, section_id, area_id)
    SELECT $1, page_id, section_id, area_id::int
    FROM sections, jsonb_array_elements_text(area_ids) AS area_id",
};

/// One table marker per published encounter table, then its slots.
const ENCOUNTERS: Load = Load {
    context: "inserting encounter tables and slots",
    sql: "
    WITH tables AS (
        INSERT INTO encounter_tables (dataset_id, area_id, provenance)
        SELECT $1, area, provenance
        FROM jsonb_to_recordset($2) AS t(area int, provenance jsonb)
    )
    INSERT INTO encounter_slots (
        dataset_id, area_id, slot_index, method, time_of_day, rate_bp,
        species_id, form_id, min_level, max_level
    )
    SELECT $1, t.area, s.slot, s.method, s.time_of_day, s.rate_bp,
           s.species, s.form, s.min_level, s.max_level
    FROM jsonb_to_recordset($2) AS t(area int, slots jsonb),
         jsonb_to_recordset(t.slots) AS s(
             slot smallint, method text, time_of_day text, rate_bp smallint,
             species smallint, form smallint, min_level smallint, max_level smallint
         )",
};

/// ROM-derived Headbutt tree counts, A/B/C groups, and their slots.
const HEADBUTT: Load = Load {
    context: "inserting Headbutt encounters",
    sql: r#"
    WITH areas AS (
        SELECT *
        FROM jsonb_to_recordset($2) AS a(
            area int, normal_tree_count int, special_tree_count int,
            special_tree_location text, groups jsonb, provenance jsonb
        )
    ), groups AS (
        SELECT areas.area, g."group", g.slots
        FROM areas, jsonb_to_recordset(areas.groups) AS g("group" text, slots jsonb)
    ), inserted_areas AS (
        INSERT INTO headbutt_encounter_areas (
            dataset_id, area_id, normal_tree_count, special_tree_count,
            special_tree_location, provenance
        )
        SELECT $1, area, normal_tree_count, special_tree_count,
               special_tree_location, provenance
        FROM areas
    ), inserted_groups AS (
        INSERT INTO headbutt_groups (dataset_id, area_id, group_name)
        SELECT $1, area, "group" FROM groups
    )
    INSERT INTO headbutt_slots (
        dataset_id, area_id, group_name, slot_index, rate_bp, species_id,
        min_level, max_level
    )
    SELECT $1, groups.area, groups."group", s.slot, s.rate_bp, s.species,
           s.min_level, s.max_level
    FROM groups, jsonb_to_recordset(groups.slots) AS s(
        slot smallint, rate_bp smallint, species smallint,
        min_level smallint, max_level smallint
    )"#,
};

#[cfg(test)]
mod tests {
    //! Producer fixture checks for the consumer's parse/attest boundary.

    use serde_json::{Value, json};
    use sgss_data::error::ConformanceError;

    use super::validate_document;

    /// Current complete fixture; the producer retains the historical directory name.
    const VALID_FIXTURE: &str =
        include_str!("../../../vendor/sgss-data/fixtures/dataset-v3/valid.json");

    /// Recognizes the conformance error one invalid document must fail with.
    type Expected = fn(&ConformanceError) -> bool;

    /// A document from the producer's checked recipe interpreter.
    fn from_case(descriptor: &str, source: &str) -> Result<Value, Box<dyn std::error::Error>> {
        let base = serde_json::from_str(VALID_FIXTURE)?;
        Ok(sgss_data::fixtures::apply_case(&base, descriptor, source)?)
    }

    /// Each invalid document fails at its own check before database publication,
    /// including a fact outside the serving projection.
    #[test]
    fn importer_rejects_unattested_documents() -> Result<(), Box<dyn std::error::Error>> {
        let mut dangling: Value = serde_json::from_str(VALID_FIXTURE)?;
        dangling["area_connections"][0]["to_area"] = json!(65_535);
        let cases: [(Value, Expected); 3] = [
            (
                from_case(
                    include_str!(
                        "../../../vendor/sgss-data/fixtures/dataset-v3/invalid-schema-version.case.json"
                    ),
                    "invalid-schema-version.case.json",
                )?,
                |error| matches!(error, ConformanceError::SchemaVersion { .. }),
            ),
            (
                from_case(
                    include_str!(
                        "../../../vendor/sgss-data/fixtures/dataset-v3/invalid-provenance-gap.case.json"
                    ),
                    "invalid-provenance-gap.case.json",
                )?,
                |error| matches!(error, ConformanceError::ProvenanceGap { .. }),
            ),
            (
                dangling,
                |error| matches!(error, ConformanceError::DanglingReference { kind: "area", key, .. } if key == "65535"),
            ),
        ];
        for (document, expected) in cases {
            let result = validate_document(&serde_json::to_string(&document)?, "invalid fixture");
            assert!(
                result
                    .as_ref()
                    .is_err_and(|error| error.downcast_ref().is_some_and(expected)),
                "{result:?}"
            );
        }
        Ok(())
    }
}
