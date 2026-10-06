//! Validating and atomically publishing the area/encounter/location slice of a dataset.

use crate::DatasetId;
use anyhow::Context as _;
use sgss_data::conformance::{self, Report};
use sgss_data::model::{Dataset, Hack};
use sqlx::query_builder::Separated;
use sqlx::types::Json;
use sqlx::{PgPool, Postgres, QueryBuilder, Transaction};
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
async fn publish(
    transaction: &mut Transaction<'_, Postgres>,
    dataset: &Dataset,
) -> anyhow::Result<DatasetId> {
    let generated_id = Uuid::new_v4();
    let game_code = enum_text(&dataset.game.game_code)?;
    let raw_dataset_id = sqlx::query_scalar::<_, Uuid>(
        "INSERT INTO datasets (
             id, schema_version, producer_name, producer_version, hack,
             hack_version, rom_title, game_code
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (
             schema_version, producer_name, producer_version, hack,
             hack_version, rom_title, game_code
         ) DO UPDATE SET producer_version = EXCLUDED.producer_version
         RETURNING id",
    )
    .bind(generated_id)
    .bind(dataset.schema_version.to_string())
    .bind(&dataset.producer.name)
    .bind(&dataset.producer.version)
    .bind(dataset.game.hack.as_str())
    .bind(&dataset.game.hack_version)
    .bind(&dataset.game.rom_title)
    .bind(game_code)
    .fetch_one(&mut **transaction)
    .await
    .context("upserting dataset identity")?;
    let dataset_id = DatasetId::new(raw_dataset_id);

    sqlx::query("DELETE FROM location_catalogs WHERE dataset_id = $1")
        .bind(*dataset_id.as_uuid())
        .execute(&mut **transaction)
        .await
        .context("removing prior location catalog rows")?;
    sqlx::query("DELETE FROM areas WHERE dataset_id = $1")
        .bind(*dataset_id.as_uuid())
        .execute(&mut **transaction)
        .await
        .context("removing prior area and encounter rows")?;
    sqlx::query("DELETE FROM species_forms WHERE dataset_id = $1")
        .bind(*dataset_id.as_uuid())
        .execute(&mut **transaction)
        .await
        .context("removing prior species/form rows")?;

    insert_areas(transaction, dataset_id, dataset).await?;
    insert_species(transaction, dataset_id, dataset).await?;
    insert_location_catalog(transaction, dataset_id, dataset).await?;
    insert_encounter_tables(transaction, dataset_id, dataset).await?;

    insert_slots(transaction, dataset_id, dataset).await?;
    insert_headbutt_encounters(transaction, dataset_id, dataset).await?;
    sqlx::query(
        "INSERT INTO published_datasets (hack, dataset_id)
         VALUES ($1, $2)
         ON CONFLICT (hack) DO UPDATE SET dataset_id = EXCLUDED.dataset_id",
    )
    .bind(dataset.game.hack.as_str())
    .bind(*dataset_id.as_uuid())
    .execute(&mut **transaction)
    .await
    .context("publishing active dataset identity")?;

    Ok(dataset_id)
}

/// Insert all area rows and their complete producer metadata in bounded batches.
async fn insert_areas(
    transaction: &mut Transaction<'_, Postgres>,
    dataset_id: DatasetId,
    dataset: &Dataset,
) -> anyhow::Result<()> {
    let rows = dataset
        .areas
        .iter()
        .map(|area| {
            Ok((
                i32::from(area.area.get()),
                &area.rom_name,
                i32::from(area.rom_map.matrix_member),
                i32::from(area.rom_map.event_member),
                serde_json::to_value(&area.location_identity)
                    .context("serializing area location identity")?,
                serde_json::to_value(&area.encounter_source)
                    .context("serializing area encounter source")?,
                enum_text(&area.region)?,
                serde_json::to_value(&area.provenance).context("serializing area provenance")?,
            ))
        })
        .collect::<anyhow::Result<Vec<_>>>()?;

    insert_batches(
        transaction,
        "INSERT INTO areas (
             dataset_id, area_id, rom_name, rom_matrix_member, rom_event_member,
             location_identity, encounter_source, region, provenance
         ) ",
        &rows,
        |row, (area_id, rom_name, matrix, event, identity, source, region, provenance)| {
            row.bind("dataset_id", *dataset_id.as_uuid())
                .bind("area_id", area_id)
                .bind("rom_name", rom_name)
                .bind("rom_matrix_member", matrix)
                .bind("rom_event_member", event)
                .bind("location_identity", Json(identity))
                .bind("encounter_source", Json(source))
                .bind("region", region)
                .bind("provenance", Json(provenance));
        },
        "inserting area batch",
    )
    .await?;
    Ok(())
}

/// Persist the attested catalog, page/section order, and exact area memberships.
async fn insert_location_catalog(
    transaction: &mut Transaction<'_, Postgres>,
    dataset_id: DatasetId,
    dataset: &Dataset,
) -> anyhow::Result<()> {
    let catalog = &dataset.location_catalog;
    let category_revision = catalog.category_revision_id.to_string();
    let membership_sha256 = serde_json::to_value(&catalog.membership_sha256)?
        .as_str()
        .context("producer membership digest did not serialize as text")?
        .to_owned();
    sqlx::query(
        "INSERT INTO location_catalogs (
             dataset_id, category_title, category_revision_id, category_permalink,
             membership_sha256, provenance
         ) VALUES ($1, $2, $3, $4, $5, $6)",
    )
    .bind(*dataset_id.as_uuid())
    .bind(&catalog.category_title)
    .bind(category_revision)
    .bind(&catalog.category_permalink)
    .bind(membership_sha256)
    .bind(Json(serde_json::to_value(&catalog.provenance)?))
    .execute(&mut **transaction)
    .await
    .context("inserting location catalog")?;

    insert_location_pages(transaction, dataset_id, dataset).await?;
    insert_location_memberships(transaction, dataset_id, dataset).await?;
    Ok(())
}

/// One validated location page prepared for insertion, borrowing producer text.
#[derive(Debug)]
struct LocationPageRow<'a> {
    /// Producer `MediaWiki` page id, widened for PostgreSQL.
    page_id: i64,
    /// Producer catalog position.
    ordinal: i32,
    /// `MediaWiki` namespace, widened for PostgreSQL.
    namespace: i32,
    /// Canonical article title.
    canonical_title: &'a str,
    /// Pinned revision as decimal text.
    revision_id: String,
    /// Permanent revision URL.
    permalink: &'a str,
    /// Source snapshot kind in schema spelling.
    source_kind: String,
    /// Source snapshot path relative to the article cache.
    source_path: &'a str,
    /// SHA-256 of the source snapshot as text.
    source_sha256: String,
    /// Readable extraction path relative to the article cache.
    readable_path: &'a str,
    /// SHA-256 of the readable extraction as text.
    readable_sha256: String,
    /// Category-member role in schema spelling.
    role: String,
    /// Tagged page coverage.
    coverage: serde_json::Value,
    /// Field origins for page facts.
    provenance: serde_json::Value,
}

/// Insert pages in their producer ordinal with pinned source and article facts.
async fn insert_location_pages(
    transaction: &mut Transaction<'_, Postgres>,
    dataset_id: DatasetId,
    dataset: &Dataset,
) -> anyhow::Result<()> {
    let catalog = &dataset.location_catalog;
    let pages = catalog
        .pages
        .iter()
        .enumerate()
        .map(|(ordinal, page)| {
            Ok(LocationPageRow {
                page_id: i64::from(page.page_id),
                ordinal: i32::try_from(ordinal)?,
                namespace: i32::from(page.namespace),
                canonical_title: &page.canonical_title,
                revision_id: page.revision_id.to_string(),
                permalink: &page.permalink,
                source_kind: enum_text(&page.source_kind)?,
                source_path: &page.source_path,
                source_sha256: serde_json::to_value(&page.source_sha256)?
                    .as_str()
                    .context("producer source digest did not serialize as text")?
                    .to_owned(),
                readable_path: &page.readable_path,
                readable_sha256: serde_json::to_value(&page.readable_sha256)?
                    .as_str()
                    .context("producer readable digest did not serialize as text")?
                    .to_owned(),
                role: enum_text(&page.role)?,
                coverage: serde_json::to_value(&page.coverage)?,
                provenance: serde_json::to_value(&page.provenance)?,
            })
        })
        .collect::<anyhow::Result<Vec<_>>>()?;
    insert_batches(
        transaction,
        "INSERT INTO location_pages (
             dataset_id, page_id, ordinal, namespace, canonical_title, revision_id,
             permalink, source_kind, source_path, source_sha256, readable_path,
             readable_sha256, role, coverage, provenance
         ) ",
        &pages,
        |row, page| {
            row.bind("dataset_id", *dataset_id.as_uuid())
                .bind("page_id", page.page_id)
                .bind("ordinal", page.ordinal)
                .bind("namespace", page.namespace)
                .bind("canonical_title", page.canonical_title)
                .bind("revision_id", &page.revision_id)
                .bind("permalink", page.permalink)
                .bind("source_kind", &page.source_kind)
                .bind("source_path", page.source_path)
                .bind("source_sha256", &page.source_sha256)
                .bind("readable_path", page.readable_path)
                .bind("readable_sha256", &page.readable_sha256)
                .bind("role", &page.role)
                .bind("coverage", Json(&page.coverage))
                .bind("provenance", Json(&page.provenance));
        },
        "inserting location page batch",
    )
    .await?;
    Ok(())
}

/// One ordered location section prepared for insertion.
#[derive(Debug)]
struct LocationSectionRow {
    /// Owning producer page id, widened for PostgreSQL.
    page_id: i64,
    /// Producer section id, widened for PostgreSQL.
    section_id: i64,
    /// Section position within its page.
    ordinal: i32,
    /// Exact article heading path.
    heading_path: serde_json::Value,
    /// Tagged section coverage.
    coverage: serde_json::Value,
    /// Tagged guide-scope state.
    guide_scope: serde_json::Value,
    /// Field origins for section facts.
    provenance: serde_json::Value,
}

/// Insert ordered sections and exact page/section membership relations.
async fn insert_location_memberships(
    transaction: &mut Transaction<'_, Postgres>,
    dataset_id: DatasetId,
    dataset: &Dataset,
) -> anyhow::Result<()> {
    let catalog = &dataset.location_catalog;
    let mut sections = Vec::new();
    let mut page_areas = Vec::new();
    let mut section_areas = Vec::new();
    for page in &catalog.pages {
        let page_id = i64::from(page.page_id);
        for area_id in &page.area_ids {
            page_areas.push((page_id, i32::from(area_id.get())));
        }
        for (ordinal, section) in page.sections.iter().enumerate() {
            let section_id = i64::from(section.section_id);
            sections.push(LocationSectionRow {
                page_id,
                section_id,
                ordinal: i32::try_from(ordinal)?,
                heading_path: serde_json::to_value(&section.heading_path)?,
                coverage: serde_json::to_value(&section.coverage)?,
                guide_scope: serde_json::to_value(&section.guide_scope)?,
                provenance: serde_json::to_value(&section.provenance)?,
            });
            for area_id in &section.area_ids {
                section_areas.push((page_id, section_id, i32::from(area_id.get())));
            }
        }
    }

    insert_batches(
        transaction,
        "INSERT INTO location_sections (
             dataset_id, page_id, section_id, ordinal, heading_path,
             coverage, guide_scope, provenance
         ) ",
        &sections,
        |row, section| {
            row.bind("dataset_id", *dataset_id.as_uuid())
                .bind("page_id", section.page_id)
                .bind("section_id", section.section_id)
                .bind("ordinal", section.ordinal)
                .bind("heading_path", Json(&section.heading_path))
                .bind("coverage", Json(&section.coverage))
                .bind("guide_scope", Json(&section.guide_scope))
                .bind("provenance", Json(&section.provenance));
        },
        "inserting location section batch",
    )
    .await?;

    insert_batches(
        transaction,
        "INSERT INTO location_page_areas (dataset_id, page_id, area_id) ",
        &page_areas,
        |row, (page_id, area_id)| {
            row.bind("dataset_id", *dataset_id.as_uuid())
                .bind("page_id", page_id)
                .bind("area_id", area_id);
        },
        "inserting location page membership batch",
    )
    .await?;

    insert_batches(
        transaction,
        "INSERT INTO location_section_areas (
             dataset_id, page_id, section_id, area_id
         ) ",
        &section_areas,
        |row, (page_id, section_id, area_id)| {
            row.bind("dataset_id", *dataset_id.as_uuid())
                .bind("page_id", page_id)
                .bind("section_id", section_id)
                .bind("area_id", area_id);
        },
        "inserting location section membership batch",
    )
    .await?;
    Ok(())
}

/// Batch size keeps every dynamically bound statement well below PostgreSQL's
/// parameter limit, including the 10 binds used by an encounter slot.
const INSERT_BATCH_SIZE: usize = 500;

/// Insert `rows` in `INSERT_BATCH_SIZE` statements under one column header.
///
/// `header` is `INSERT INTO table (columns) ` and `bind_row` binds one row's
/// values with `RowBinds::bind`, naming each column in header order. A row that
/// names a column out of order, binds past the header, or leaves a header column
/// unbound fails the import before its statement runs. An empty `rows` issues no
/// statement.
async fn insert_batches<'rows, T, F>(
    transaction: &mut Transaction<'_, Postgres>,
    header: &'static str,
    rows: &'rows [T],
    mut bind_row: F,
    context: &'static str,
) -> anyhow::Result<()>
where
    T: Sync,
    F: FnMut(&mut RowBinds<'_, 'rows, '_>, &'rows T) + Send,
{
    let columns = header_columns(header)?;
    for batch in rows.chunks(INSERT_BATCH_SIZE) {
        let mut query = QueryBuilder::<Postgres>::new(header);
        let mut mismatch = None;
        query.push_values(batch, |separated, row| {
            let mut binds = RowBinds {
                separated,
                remaining: columns.iter(),
                mismatch: None,
            };
            bind_row(&mut binds, row);
            let row_mismatch = binds
                .mismatch
                .or_else(|| binds.remaining.next().copied().map(BindMismatch::Missing));
            mismatch = mismatch.or(row_mismatch);
        });
        if let Some(mismatch) = mismatch {
            return Err(mismatch.error(context));
        }
        query
            .build()
            .execute(&mut **transaction)
            .await
            .context(context)?;
    }
    Ok(())
}

/// Column names listed in an `INSERT INTO table (columns) ` header, in order.
fn header_columns(header: &'static str) -> anyhow::Result<Vec<&'static str>> {
    let (_, after_open) = header
        .split_once('(')
        .context("insert header names no column list")?;
    let (list, _) = after_open
        .split_once(')')
        .context("insert header column list is unterminated")?;
    Ok(list.split(',').map(str::trim).collect())
}

/// How one row's binds departed from its header's column list.
#[derive(Debug, Clone, Copy)]
enum BindMismatch {
    /// A bind named this column where the header expects a different column or none.
    Unexpected(&'static str),
    /// The row ended before binding this header column.
    Missing(&'static str),
}

impl BindMismatch {
    /// Describe the departure for the failing insert stage.
    fn error(self, context: &'static str) -> anyhow::Error {
        match self {
            Self::Unexpected(column) => {
                anyhow::anyhow!("{context}: bound column {column} out of header order")
            }
            Self::Missing(column) => {
                anyhow::anyhow!("{context}: row left header column {column} unbound")
            }
        }
    }
}

/// One row's value list, bound column by column against the header's column order.
struct RowBinds<'qb, 'rows, 'cols> {
    /// The row's comma-separated value list.
    separated: Separated<'qb, 'rows, Postgres, &'static str>,
    /// Header columns still awaiting a value, in order.
    remaining: std::slice::Iter<'cols, &'static str>,
    /// First bind that departed from the header; `None` while every bind matches.
    mismatch: Option<BindMismatch>,
}

impl<'rows> RowBinds<'_, 'rows, '_> {
    /// Bind `value` as `column`, recording the first bind whose column is not the header's next one.
    fn bind<V>(&mut self, column: &'static str, value: V) -> &mut Self
    where
        V: 'rows + sqlx::Encode<'rows, Postgres> + sqlx::Type<Postgres>,
    {
        if self.mismatch.is_none() && self.remaining.next() != Some(&column) {
            self.mismatch = Some(BindMismatch::Unexpected(column));
        }
        self.separated.push_bind(value);
        self
    }
}

/// Insert species/form display names with the producer's name provenance.
async fn insert_species(
    transaction: &mut Transaction<'_, Postgres>,
    dataset_id: DatasetId,
    dataset: &Dataset,
) -> anyhow::Result<()> {
    let rows = dataset
        .species
        .iter()
        .map(|species| {
            let name_origin = species
                .provenance
                .iter()
                .find(|entry| entry.field == "name")
                .context("attested species record has no name provenance")?;
            Ok((
                i16::try_from(species.species.get())?,
                i16::try_from(species.form.get())?,
                &species.name,
                serde_json::to_value([name_origin])
                    .context("serializing species name provenance")?,
            ))
        })
        .collect::<anyhow::Result<Vec<_>>>()?;

    insert_batches(
        transaction,
        "INSERT INTO species_forms (
             dataset_id, species_id, form_id, name, name_provenance
         ) ",
        &rows,
        |row, (species, form, name, provenance)| {
            row.bind("dataset_id", *dataset_id.as_uuid())
                .bind("species_id", species)
                .bind("form_id", form)
                .bind("name", name)
                .bind("name_provenance", Json(provenance));
        },
        "inserting species/form batch",
    )
    .await?;
    Ok(())
}

/// Insert one marker and source group for each published encounter table.
async fn insert_encounter_tables(
    transaction: &mut Transaction<'_, Postgres>,
    dataset_id: DatasetId,
    dataset: &Dataset,
) -> anyhow::Result<()> {
    let rows = dataset
        .encounters
        .iter()
        .map(|encounter| {
            Ok((
                i32::from(encounter.area.get()),
                serde_json::to_value(&encounter.provenance)
                    .context("serializing encounter provenance")?,
            ))
        })
        .collect::<anyhow::Result<Vec<_>>>()?;

    insert_batches(
        transaction,
        "INSERT INTO encounter_tables (dataset_id, area_id, provenance) ",
        &rows,
        |row, (area_id, provenance)| {
            row.bind("dataset_id", *dataset_id.as_uuid())
                .bind("area_id", area_id)
                .bind("provenance", Json(provenance));
        },
        "inserting encounter table batch",
    )
    .await?;
    Ok(())
}

/// One already-validated slot row. String vocabularies remain producer-owned.
struct SlotRow {
    /// Producer area id, widened for PostgreSQL.
    area_id: i32,
    /// Producer slot index, checked for database range.
    slot_index: i16,
    /// Producer method vocabulary serialized as text.
    method: String,
    /// Producer time-of-day vocabulary serialized as text.
    time_of_day: String,
    /// Producer slot share in integer basis points.
    rate_bp: i16,
    /// Producer species identifier, checked for database range.
    species_id: i16,
    /// Producer form identifier, checked for database range.
    form_id: i16,
    /// Minimum producer encounter level, checked for database range.
    min_level: i16,
    /// Maximum producer encounter level, checked for database range.
    max_level: i16,
}

/// Insert encounter slots in bounded batches without one query per slot.
async fn insert_slots(
    transaction: &mut Transaction<'_, Postgres>,
    dataset_id: DatasetId,
    dataset: &Dataset,
) -> anyhow::Result<()> {
    let rows = dataset
        .encounters
        .iter()
        .flat_map(|encounter| {
            encounter.slots.iter().map(move |slot| {
                Ok(SlotRow {
                    area_id: i32::from(encounter.area.get()),
                    slot_index: i16::try_from(slot.slot.get())?,
                    method: enum_text(&slot.method)?,
                    time_of_day: enum_text(&slot.time_of_day)?,
                    rate_bp: i16::try_from(slot.rate_bp.get())?,
                    species_id: i16::try_from(slot.species.get())?,
                    form_id: i16::try_from(slot.form.get())?,
                    min_level: i16::try_from(slot.min_level.get())?,
                    max_level: i16::try_from(slot.max_level.get())?,
                })
            })
        })
        .collect::<anyhow::Result<Vec<_>>>()?;

    insert_batches(
        transaction,
        "INSERT INTO encounter_slots (
             dataset_id, area_id, slot_index, method, time_of_day, rate_bp,
             species_id, form_id, min_level, max_level
         ) ",
        &rows,
        |row, slot| {
            row.bind("dataset_id", *dataset_id.as_uuid())
                .bind("area_id", slot.area_id)
                .bind("slot_index", slot.slot_index)
                .bind("method", &slot.method)
                .bind("time_of_day", &slot.time_of_day)
                .bind("rate_bp", slot.rate_bp)
                .bind("species_id", slot.species_id)
                .bind("form_id", slot.form_id)
                .bind("min_level", slot.min_level)
                .bind("max_level", slot.max_level);
        },
        "inserting encounter slot batch",
    )
    .await?;
    Ok(())
}

/// Persist ROM-derived Headbutt counts, groups, slots, and the full area provenance.
async fn insert_headbutt_encounters(
    transaction: &mut Transaction<'_, Postgres>,
    dataset_id: DatasetId,
    dataset: &Dataset,
) -> anyhow::Result<()> {
    insert_headbutt_areas(transaction, dataset_id, dataset).await?;
    insert_headbutt_groups(transaction, dataset_id, dataset).await?;
    insert_headbutt_slots(transaction, dataset_id, dataset).await
}

/// One validated Headbutt area prepared for insertion.
struct HeadbuttAreaRow<'a> {
    /// Producer area id, widened for PostgreSQL.
    area_id: i32,
    /// Normal Headbutt tree count, widened for PostgreSQL.
    normal_tree_count: i32,
    /// Special Headbutt tree count, widened for PostgreSQL.
    special_tree_count: i32,
    /// Where the special (Group C) trees are; `None` when no pinned description
    /// is published (no special trees, or an unpinned producer image).
    special_tree_location: Option<&'a str>,
    /// Field origins for the area's Headbutt facts.
    provenance: serde_json::Value,
}

/// Insert per-area Headbutt tree counts and their source provenance.
async fn insert_headbutt_areas(
    transaction: &mut Transaction<'_, Postgres>,
    dataset_id: DatasetId,
    dataset: &Dataset,
) -> anyhow::Result<()> {
    let rows = dataset
        .headbutt_encounters
        .iter()
        .map(|area| {
            Ok(HeadbuttAreaRow {
                area_id: i32::from(area.area.get()),
                normal_tree_count: i32::from(area.normal_tree_count.get()),
                special_tree_count: i32::from(area.special_tree_count.get()),
                special_tree_location: area
                    .special_tree_location
                    .as_ref()
                    .map(sgss_data::scalars::TreeLocation::as_str),
                provenance: serde_json::to_value(&area.provenance)
                    .context("serializing Headbutt encounter provenance")?,
            })
        })
        .collect::<anyhow::Result<Vec<_>>>()?;
    insert_batches(
        transaction,
        "INSERT INTO headbutt_encounter_areas (
             dataset_id, area_id, normal_tree_count, special_tree_count,
             special_tree_location, provenance
         ) ",
        &rows,
        |row, area| {
            row.bind("dataset_id", *dataset_id.as_uuid())
                .bind("area_id", area.area_id)
                .bind("normal_tree_count", area.normal_tree_count)
                .bind("special_tree_count", area.special_tree_count)
                .bind("special_tree_location", area.special_tree_location)
                .bind("provenance", Json(&area.provenance));
        },
        "inserting Headbutt encounter areas",
    )
    .await?;
    Ok(())
}

/// Insert the Headbutt A/B/C group identities for every area.
async fn insert_headbutt_groups(
    transaction: &mut Transaction<'_, Postgres>,
    dataset_id: DatasetId,
    dataset: &Dataset,
) -> anyhow::Result<()> {
    let groups = dataset
        .headbutt_encounters
        .iter()
        .flat_map(|area| {
            area.groups
                .iter()
                .map(move |group| Ok((i32::from(area.area.get()), enum_text(&group.group)?)))
        })
        .collect::<anyhow::Result<Vec<_>>>()?;
    insert_batches(
        transaction,
        "INSERT INTO headbutt_groups (dataset_id, area_id, group_name) ",
        &groups,
        |row, (area_id, group_name)| {
            row.bind("dataset_id", *dataset_id.as_uuid())
                .bind("area_id", area_id)
                .bind("group_name", group_name);
        },
        "inserting Headbutt groups",
    )
    .await?;
    Ok(())
}

/// One validated Headbutt slot prepared for insertion; `form_id` is always 0.
struct HeadbuttSlotRow {
    /// Producer area id, widened for PostgreSQL.
    area_id: i32,
    /// Headbutt group in schema spelling.
    group_name: String,
    /// Source slot position, widened for PostgreSQL.
    slot_index: i16,
    /// Producer slot share in integer basis points.
    rate_bp: i16,
    /// Producer species identifier, checked for database range.
    species_id: i16,
    /// Minimum producer encounter level, checked for database range.
    min_level: i16,
    /// Maximum producer encounter level, checked for database range.
    max_level: i16,
}

/// Insert each published Headbutt slot in its source position.
async fn insert_headbutt_slots(
    transaction: &mut Transaction<'_, Postgres>,
    dataset_id: DatasetId,
    dataset: &Dataset,
) -> anyhow::Result<()> {
    let rows = dataset
        .headbutt_encounters
        .iter()
        .flat_map(|area| {
            area.groups.iter().flat_map(move |group| {
                group.slots.iter().map(move |slot| {
                    Ok(HeadbuttSlotRow {
                        area_id: i32::from(area.area.get()),
                        group_name: enum_text(&group.group)?,
                        slot_index: i16::from(slot.slot.get()),
                        rate_bp: i16::try_from(slot.rate_bp.get())?,
                        species_id: i16::try_from(slot.species.get())?,
                        min_level: i16::try_from(slot.min_level.get())?,
                        max_level: i16::try_from(slot.max_level.get())?,
                    })
                })
            })
        })
        .collect::<anyhow::Result<Vec<_>>>()?;
    insert_batches(
        transaction,
        "INSERT INTO headbutt_slots (
             dataset_id, area_id, group_name, slot_index, rate_bp, species_id, form_id, min_level, max_level
         ) ",
        &rows,
        |row, slot| {
            row.bind("dataset_id", *dataset_id.as_uuid())
                .bind("area_id", slot.area_id)
                .bind("group_name", &slot.group_name)
                .bind("slot_index", slot.slot_index)
                .bind("rate_bp", slot.rate_bp)
                .bind("species_id", slot.species_id)
                .bind("form_id", 0_i16)
                .bind("min_level", slot.min_level)
                .bind("max_level", slot.max_level);
        },
        "inserting Headbutt slots",
    )
    .await?;
    Ok(())
}

/// Serialize a producer-owned closed vocabulary to its schema spelling.
fn enum_text<T: serde::Serialize>(value: &T) -> anyhow::Result<String> {
    serde_json::to_value(value)?
        .as_str()
        .map(str::to_owned)
        .context("producer enum did not serialize as a string")
}
#[cfg(test)]
mod tests {
    //! Producer fixture checks for the consumer's parse/attest boundary.

    use sgss_data::error::ConformanceError;

    use super::validate_document;

    /// Producer recipe removing a required species provenance group.
    const INVALID_PROVENANCE_CASE: &str =
        include_str!("../../../../sgss-data/fixtures/dataset-v3/invalid-provenance-gap.case.json");
    /// Producer recipe declaring an unsupported schema major.
    const INVALID_VERSION_CASE: &str =
        include_str!("../../../../sgss-data/fixtures/dataset-v3/invalid-schema-version.case.json");
    /// Current complete fixture; the producer retains the historical directory name.
    const VALID_FIXTURE: &str =
        include_str!("../../../../sgss-data/fixtures/dataset-v3/valid.json");

    /// Create a negative dataset using the producer's checked recipe interpreter.
    fn materialize_case(
        descriptor: &str,
        source: &str,
    ) -> Result<String, Box<dyn std::error::Error>> {
        let base = serde_json::from_str::<serde_json::Value>(VALID_FIXTURE)?;
        let dataset = sgss_data::fixtures::apply_case(&base, descriptor, source)?;
        Ok(serde_json::to_string(&dataset)?)
    }

    /// An unsupported schema major fails at the producer parser boundary.
    #[test]
    fn importer_rejects_unsupported_schema_major() -> Result<(), Box<dyn std::error::Error>> {
        let document = materialize_case(INVALID_VERSION_CASE, "invalid-schema-version.case.json")?;
        assert!(
            validate_document(&document, "invalid version fixture").is_err_and(|error| matches!(
                error.downcast_ref::<ConformanceError>(),
                Some(ConformanceError::SchemaVersion { .. })
            )),
            "unsupported schema major reached conformance or publication"
        );
        Ok(())
    }

    /// A typed record with a provenance gap fails before database publication.
    #[test]
    fn importer_rejects_provenance_gap() -> Result<(), Box<dyn std::error::Error>> {
        let document =
            materialize_case(INVALID_PROVENANCE_CASE, "invalid-provenance-gap.case.json")?;
        assert!(
            validate_document(&document, "invalid provenance fixture").is_err_and(
                |error| matches!(
                    error.downcast_ref::<ConformanceError>(),
                    Some(ConformanceError::ProvenanceGap { .. })
                )
            ),
            "unattested dataset reached publication"
        );
        Ok(())
    }

    /// An invalid fact outside the serving projection still fails attestation.
    #[test]
    fn importer_rejects_dangling_area_connection() -> Result<(), Box<dyn std::error::Error>> {
        let mut dataset = serde_json::from_str::<serde_json::Value>(VALID_FIXTURE)?;
        let connections = dataset
            .get_mut("area_connections")
            .and_then(serde_json::Value::as_array_mut)
            .ok_or_else(|| std::io::Error::other("fixture has no area connections"))?;
        let connection = connections
            .first_mut()
            .and_then(serde_json::Value::as_object_mut)
            .ok_or_else(|| std::io::Error::other("fixture has no connection record"))?;
        connection.insert("to_area".into(), serde_json::Value::from(65_535_u16));
        let invalid_document = serde_json::to_string(&dataset)?;

        assert!(
            validate_document(&invalid_document, "invalid unprojected fixture").is_err_and(
                |error| matches!(
                    error.downcast_ref::<ConformanceError>(),
                    Some(ConformanceError::DanglingReference {
                        kind: "area",
                        key,
                        ..
                    }) if key == "65535"
                )
            ),
            "an invalid area connection outside the projection reached publication"
        );
        Ok(())
    }
}
