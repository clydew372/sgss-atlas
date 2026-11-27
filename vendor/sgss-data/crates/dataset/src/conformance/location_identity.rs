//! Cross-family invariants for canonical map identity, guide bindings, and
//! encounter-table presence.

use std::collections::{BTreeMap, BTreeSet};

use sha2::{Digest, Sha256};

/// Category-page title pinned by the offline inventory snapshot.
const CATEGORY_TITLE: &str = "Category:HeartGold and SoulSilver locations";
/// Category listing revision that supplies the canonical 143-member inventory.
const CATEGORY_REVISION: u64 = 809_941;
/// Permanent URL identifying the pinned category listing revision.
const CATEGORY_PERMALINK: &str = "https://bulbapedia.bulbagarden.net/w/index.php?title=Category:HeartGold_and_SoulSilver_locations&oldid=809941";
/// SHA-256 digest of the complete deduplicated category membership.
const MEMBERSHIP_SHA256: &str = "82444080af116042d9df4843a85365c5fb8302b92fd9b37aa639a38352f01a85";
/// SHA-256 digest of every pinned article identity tuple.
const ARTICLE_IDENTITY_SHA256: &str =
    "ee00440a719e00799fe97604853ed09e10294207cca38c97d3841bbf46b4507f";
/// SHA-256 digest of the ordered guide occurrence inventory.
const GUIDE_OCCURRENCES_SHA256: &str =
    "0036d20f7da48a1a1567473b44dde89354306e6ca2a55892f75c7896fd451555";
use crate::error::ConformanceError;
use crate::model::{
    Dataset, EncounterInspection, EncounterSource, GuideLocationResolution, GuideScope,
    LocationCoverage, LocationIdentity, LocationPage, LocationPageRole,
};
use crate::provenance::{FieldOrigin, LocationEvidence, Origin, RomSpan, field_origin};
use crate::scalars::{AreaId, Sha256Digest};

/// Check every location relation before consumers resolve canonical display names.
pub(super) fn check(dataset: &Dataset) -> Result<(), ConformanceError> {
    let pages = check_pages(dataset)?;
    let areas = check_areas(dataset, &pages)?;
    check_page_evidence(dataset, &areas)?;
    check_guide(dataset, &pages, &areas)?;
    check_guide_scope(dataset, &pages)?;
    check_encounter_sources(dataset)?;
    Ok(())
}

/// Check catalog uniqueness and exact pinned article identities.
fn check_pages(dataset: &Dataset) -> Result<BTreeMap<u32, &LocationPage>, ConformanceError> {
    let catalog = &dataset.location_catalog;
    if catalog.pages.len() != 143 {
        return Err(violation(
            "location catalog",
            "must contain all 143 pinned category members",
        ));
    }
    check_pinned_category(catalog)?;
    let mut pages = BTreeMap::new();
    let mut titles = BTreeSet::new();
    for page in &catalog.pages {
        check_page(page)?;
        if !titles.insert(page.canonical_title.as_str()) {
            return Err(ConformanceError::Duplicate {
                kind: "canonical location title",
                key: page.canonical_title.clone(),
            });
        }
        if pages.insert(page.page_id, page).is_some() {
            return Err(ConformanceError::Duplicate {
                kind: "Bulbapedia page id",
                key: page.page_id.to_string(),
            });
        }
    }
    let identity_rows: Vec<_> = pages
        .values()
        .map(|page| {
            (
                page.page_id,
                page.namespace,
                page.canonical_title.as_str(),
                page.revision_id,
                page.permalink.as_str(),
                page.source_kind,
                page.source_path.as_str(),
                page.source_sha256.as_str(),
                page.readable_path.as_str(),
                page.readable_sha256.as_str(),
                page.role,
            )
        })
        .collect();
    check_serialized_digest(
        &identity_rows,
        ARTICLE_IDENTITY_SHA256,
        "pinned article membership",
    )?;
    Ok(pages)
}

/// Check category identity and all three copies of its pinned provenance.
fn check_pinned_category(catalog: &crate::model::LocationCatalog) -> Result<(), ConformanceError> {
    if catalog.category_title != CATEGORY_TITLE
        || catalog.category_revision_id != CATEGORY_REVISION
        || catalog.category_permalink != CATEGORY_PERMALINK
        || catalog.membership_sha256.as_str() != MEMBERSHIP_SHA256
    {
        return Err(violation(
            "location catalog",
            "category metadata differs from the pinned category revision",
        ));
    }
    for field in crate::model::LocationCatalog::PROVENANCE_GROUPS {
        let origin = required_origin(&catalog.provenance, field, "location catalog")?;
        let matches = match origin {
            Origin::WikiCategory {
                title,
                revision_id,
                permalink,
                membership_sha256,
                page_count,
            } => {
                title == CATEGORY_TITLE
                    && *revision_id == CATEGORY_REVISION
                    && permalink == CATEGORY_PERMALINK
                    && membership_sha256.as_str() == MEMBERSHIP_SHA256
                    && *page_count == 143
            }
            _ => false,
        };
        if !matches {
            return Err(violation(
                "location catalog",
                "category provenance differs from the pinned category revision",
            ));
        }
    }
    Ok(())
}

/// Check one pinned article's metadata, role, coverage, and sections.
fn check_page(page: &LocationPage) -> Result<(), ConformanceError> {
    let key = format!("location page {}", page.page_id);
    if page.page_id == 0
        || page.revision_id == 0
        || page.canonical_title.trim().is_empty()
        || page.permalink.trim().is_empty()
        || page.source_path.trim().is_empty()
        || page.readable_path.trim().is_empty()
    {
        return Err(violation(
            &key,
            "pinned article identity and source locators must be non-empty and positive",
        ));
    }
    let article = required_origin(&page.provenance, "article", &key)?;
    if !matches!(
        article,
        Origin::WikiArticle {
            page_id,
            namespace,
            canonical_title,
            revision_id,
            permalink,
            source_sha256,
            readable_sha256,
        } if *page_id == page.page_id
            && *namespace == page.namespace
            && canonical_title == &page.canonical_title
            && *revision_id == page.revision_id
            && permalink == &page.permalink
            && source_sha256 == &page.source_sha256
            && readable_sha256 == &page.readable_sha256
    ) {
        return Err(violation(
            &key,
            "article fields must match the exact pinned WikiArticle provenance",
        ));
    }
    match page.role {
        LocationPageRole::Editorial if page.namespace == 0 => {
            return Err(violation(
                &key,
                "editorial pages must retain their non-main namespace",
            ));
        }
        LocationPageRole::LocationArticle | LocationPageRole::NonLocation
            if page.namespace != 0 =>
        {
            return Err(violation(&key, "mainspace role conflicts with namespace"));
        }
        _ => {}
    }
    check_coverage(&key, &page.coverage)?;
    check_sorted_areas(&key, &page.area_ids)?;
    if matches!(
        page.role,
        LocationPageRole::Editorial | LocationPageRole::NonLocation
    ) && !matches!(page.coverage, LocationCoverage::NotApplicable { .. })
    {
        return Err(violation(
            &key,
            "non-location category members must be not_applicable",
        ));
    }
    if matches!(page.coverage, LocationCoverage::Verified) && page.area_ids.is_empty() {
        return Err(violation(
            &key,
            "verified article coverage must identify at least one ROM area",
        ));
    }
    check_page_sections(page)
}

/// Check section keys, heading paths, coverage, and guide-scope reasons.
fn check_page_sections(page: &LocationPage) -> Result<(), ConformanceError> {
    let mut section_ids = BTreeSet::new();
    for section in &page.sections {
        let key = format!("section {} on page {}", section.section_id, page.page_id);
        if section.section_id == 0 || !section_ids.insert(section.section_id) {
            return Err(ConformanceError::Duplicate {
                kind: "location section id",
                key,
            });
        }
        if section.heading_path.is_empty()
            || section
                .heading_path
                .iter()
                .any(|heading| heading.trim().is_empty())
        {
            return Err(violation(
                &key,
                "heading path must contain exact non-empty locators",
            ));
        }
        check_coverage(&key, &section.coverage)?;
        check_sorted_areas(&key, &section.area_ids)?;
        if matches!(section.coverage, LocationCoverage::Verified) && section.area_ids.is_empty() {
            return Err(violation(
                &key,
                "verified section must identify at least one ROM area",
            ));
        }
        if matches!(section.coverage, LocationCoverage::NotApplicable { .. }) {
            return Err(violation(
                &key,
                "a geographic section cannot be marked not_applicable",
            ));
        }
        match &section.guide_scope {
            GuideScope::Unresolved { reason } | GuideScope::OutOfScope { reason }
                if reason.trim().is_empty() =>
            {
                return Err(violation(&key, "guide-scope reason must be non-empty"));
            }
            _ => {}
        }
    }
    Ok(())
}

/// Check every page and section witness, including non-area provenance copies.
fn check_page_evidence(
    dataset: &Dataset,
    areas: &BTreeMap<AreaId, &crate::model::AreaRecord>,
) -> Result<(), ConformanceError> {
    for page in &dataset.location_catalog.pages {
        for field in ["coverage", "area_ids", "sections"] {
            check_page_evidence_field(
                dataset,
                PageEvidenceField {
                    page,
                    section_id: None,
                    area_ids: &page.area_ids,
                    field,
                },
                areas,
            )?;
        }
        for section in &page.sections {
            for field in ["heading_path", "coverage", "guide_scope", "area_ids"] {
                check_page_evidence_field(
                    dataset,
                    PageEvidenceField {
                        page,
                        section_id: Some(section.section_id),
                        area_ids: &section.area_ids,
                        field,
                    },
                    areas,
                )?;
            }
        }
    }
    Ok(())
}

/// One page-level or section-level field whose evidence and area set must agree.
#[derive(Clone, Copy)]
struct PageEvidenceField<'a> {
    /// Canonical article that owns the field.
    page: &'a LocationPage,
    /// Section key when the field belongs to a section.
    section_id: Option<u32>,
    /// Area membership declared by that article or section.
    area_ids: &'a [AreaId],
    /// Provenance field name being checked.
    field: &'static str,
}

/// Area and optional section identity represented by one map witness.
type PageWitnessPair = (AreaId, Option<u32>);

/// Derive the exact map-witness pairs required by a page or section's membership.
fn expected_page_witnesses(
    scope: PageEvidenceField<'_>,
    areas: &BTreeMap<AreaId, &crate::model::AreaRecord>,
    record: &str,
) -> Result<BTreeSet<PageWitnessPair>, ConformanceError> {
    let mut expected = BTreeSet::new();
    for area_id in scope.area_ids {
        let area = areas
            .get(area_id)
            .ok_or_else(|| dangling_area(record.to_owned(), *area_id))?;
        match &area.location_identity {
            LocationIdentity::Mapped {
                page_id,
                section_ids,
            } if *page_id == scope.page.page_id => {
                if let Some(section_id) = scope.section_id {
                    if !section_ids.contains(&section_id) {
                        return Err(violation(
                            record,
                            "section evidence names an area outside its mapped identity",
                        ));
                    }
                    expected.insert((*area_id, Some(section_id)));
                } else if section_ids.is_empty() {
                    expected.insert((*area_id, None));
                } else {
                    expected.extend(section_ids.iter().map(|id| (*area_id, Some(*id))));
                }
            }
            _ => {
                return Err(violation(
                    record,
                    "page or section membership is not backed by the area's mapped identity",
                ));
            }
        }
    }
    Ok(expected)
}

/// Validate one page or section field's exact source and map-witness set.
fn check_page_evidence_field(
    dataset: &Dataset,
    field_scope: PageEvidenceField<'_>,
    areas: &BTreeMap<AreaId, &crate::model::AreaRecord>,
) -> Result<(), ConformanceError> {
    let PageEvidenceField {
        page,
        section_id,
        area_ids: _,
        field,
    } = field_scope;
    let scope = section_id.map_or_else(
        || format!("location page {}", page.page_id),
        |id| format!("location section {id} on page {}", page.page_id),
    );
    let origins = if let Some(section_id) = section_id {
        page.sections
            .iter()
            .find(|section| section.section_id == section_id)
            .map(|section| section.provenance.as_slice())
            .ok_or_else(|| violation(&scope, "section provenance targets a missing section"))?
    } else {
        page.provenance.as_slice()
    };
    let evidence = location_evidence(origins, field, &scope)?;
    if field == "coverage" {
        let coverage = match section_id {
            Some(id) => page
                .sections
                .iter()
                .find(|section| section.section_id == id)
                .map(|section| &section.coverage)
                .ok_or_else(|| violation(&scope, "coverage targets a missing section"))?,
            None => &page.coverage,
        };
        check_coverage_evidence(coverage, evidence, &scope)?;
    }
    let expected = expected_page_witnesses(field_scope, areas, &scope)?;
    let mut observed = BTreeSet::new();
    for witness in &evidence.map_witnesses {
        let pair = (witness.area, witness.section_id.get());
        if witness.rom_sha256 != dataset.game.rom_sha256 || !observed.insert(pair) {
            return Err(violation(
                &scope,
                "map witness digest must match this ROM and witness pairs must be unique",
            ));
        }
        let area = areas
            .get(&witness.area)
            .ok_or_else(|| dangling_area(scope.clone(), witness.area))?;
        check_map_witness(
            witness,
            MapWitnessContext {
                dataset,
                evidence,
                area,
                page,
                key: &scope,
            },
        )?;
    }
    if observed != expected {
        return Err(violation(
            &scope,
            "field provenance must contain exactly the map witnesses for its area membership",
        ));
    }
    check_wiki_evidence(evidence, page, section_id, &scope)
}

/// Reject coverage promotions or gaps that lack corresponding location evidence.
fn check_coverage_evidence(
    coverage: &LocationCoverage,
    evidence: &LocationEvidence,
    record: &str,
) -> Result<(), ConformanceError> {
    match coverage {
        LocationCoverage::Verified if evidence.map_witnesses.is_empty() => Err(violation(
            record,
            "verified coverage requires map witnesses",
        )),
        LocationCoverage::Unresolved { reason }
            if !evidence.notes.iter().any(|note| note == reason) =>
        {
            Err(violation(
                record,
                "unresolved coverage reason must be stated in its source evidence",
            ))
        }
        LocationCoverage::NotApplicable { .. }
            if evidence.notes.is_empty() || !evidence.map_witnesses.is_empty() =>
        {
            Err(violation(
                record,
                "not_applicable coverage requires source notes and no map witnesses",
            ))
        }
        _ => Ok(()),
    }
}

/// Check that article evidence names its exact pinned revision and scope.
fn check_wiki_evidence(
    evidence: &LocationEvidence,
    page: &LocationPage,
    section_id: Option<u32>,
    record: &str,
) -> Result<(), ConformanceError> {
    if evidence.wiki_sources.is_empty()
        || evidence.wiki_sources.iter().any(|source| {
            source.page_id != page.page_id
                || source.revision_id != page.revision_id
                || source.source_sha256 != page.source_sha256
                || source.readable_sha256 != page.readable_sha256
                || source.locator.trim().is_empty()
                || section_id.is_some_and(|section| source.section_id.get() != Some(section))
                || section_id.is_none()
                    && source.section_id.get().is_some_and(|section| {
                        !page
                            .sections
                            .iter()
                            .any(|entry| entry.section_id == section)
                    })
        })
    {
        return Err(violation(
            record,
            "wiki evidence must match the pinned article revision and geographic scope",
        ));
    }
    Ok(())
}

/// Compare serialized pinned records with a digest checked into the attester.
fn check_serialized_digest<T: serde::Serialize>(
    records: &T,
    expected: &str,
    record: &str,
) -> Result<(), ConformanceError> {
    let bytes = serde_json::to_vec(records).map_err(|source| ConformanceError::Json {
        path: record.to_owned(),
        source,
    })?;
    let digest = Sha256Digest::from_bytes(Sha256::digest(bytes).into());
    if digest.as_str() != expected {
        return Err(violation(record, "pinned record membership digest differs"));
    }
    Ok(())
}

/// Return the sole structured origin for a required field group.
fn required_origin<'a>(
    origins: &'a [FieldOrigin],
    field: &'static str,
    record: &str,
) -> Result<&'a Origin, ConformanceError> {
    field_origin(origins, field).ok_or_else(|| ConformanceError::ProvenanceGap {
        record: record.to_owned(),
        field,
    })
}

/// Validate every area identity against its canonical page and witnesses.
fn check_areas<'a>(
    dataset: &'a Dataset,
    pages: &BTreeMap<u32, &LocationPage>,
) -> Result<BTreeMap<AreaId, &'a crate::model::AreaRecord>, ConformanceError> {
    let areas: BTreeMap<AreaId, &crate::model::AreaRecord> =
        dataset.areas.iter().map(|area| (area.area, area)).collect();
    for page in &dataset.location_catalog.pages {
        check_page_area_links(page, &areas)?;
    }
    for area in &dataset.areas {
        check_area_identity(dataset, area, pages)?;
    }
    Ok(areas)
}

/// Check that page and section memberships agree with each mapped area.
fn check_page_area_links(
    page: &LocationPage,
    areas: &BTreeMap<AreaId, &crate::model::AreaRecord>,
) -> Result<(), ConformanceError> {
    for area_id in &page.area_ids {
        let area = areas
            .get(area_id)
            .ok_or_else(|| dangling_area(format!("location page {}", page.page_id), *area_id))?;
        if !matches!(
            &area.location_identity,
            LocationIdentity::Mapped { page_id, .. } if *page_id == page.page_id
        ) {
            return Err(violation(
                "location page area_ids",
                "page and area identities disagree",
            ));
        }
    }
    for section in &page.sections {
        for area_id in &section.area_ids {
            let area = areas.get(area_id).ok_or_else(|| {
                dangling_area(format!("location section {}", section.section_id), *area_id)
            })?;
            if !page.area_ids.contains(area_id)
                || !matches!(
                    &area.location_identity,
                    LocationIdentity::Mapped { page_id, section_ids }
                        if *page_id == page.page_id && section_ids.contains(&section.section_id)
                )
            {
                return Err(violation(
                    "location section area_ids",
                    "section membership must also be present on its parent page and area identity",
                ));
            }
        }
    }
    Ok(())
}

/// Check one area's canonical status and all exact map witnesses.
fn check_area_identity(
    dataset: &Dataset,
    area: &crate::model::AreaRecord,
    pages: &BTreeMap<u32, &LocationPage>,
) -> Result<(), ConformanceError> {
    let key = format!("area {}", area.area.get());
    match &area.location_identity {
        LocationIdentity::Mapped {
            page_id,
            section_ids,
        } => {
            let page = pages
                .get(page_id)
                .ok_or_else(|| ConformanceError::DanglingReference {
                    record: key.clone(),
                    kind: "location pages",
                    key: page_id.to_string(),
                })?;
            if page.role != LocationPageRole::LocationArticle || !page.area_ids.contains(&area.area)
            {
                return Err(violation(
                    &key,
                    "mapped area must belong to its physical canonical page",
                ));
            }
            check_sorted_u32(&key, section_ids)?;
            let expected: BTreeSet<Option<u32>> = if section_ids.is_empty() {
                BTreeSet::from([None])
            } else {
                section_ids.iter().copied().map(Some).collect()
            };
            for section_id in section_ids {
                let section = page
                    .sections
                    .iter()
                    .find(|section| section.section_id == *section_id)
                    .ok_or_else(|| violation(&key, "mapped section id is absent from its page"))?;
                if !section.area_ids.contains(&area.area) {
                    return Err(violation(
                        &key,
                        "mapped area is absent from its target section",
                    ));
                }
            }
            let evidence = location_evidence(&area.provenance, "location_identity", &key)?;
            let mut observed = BTreeSet::new();
            for witness in &evidence.map_witnesses {
                if witness.area != area.area
                    || witness.page_id != *page_id
                    || witness.rom_sha256 != dataset.game.rom_sha256
                    || witness.matrix_member != area.rom_map.matrix_member
                    || witness.event_member != area.rom_map.event_member
                    || !expected.contains(&witness.section_id.get())
                    || !observed.insert(witness.section_id.get())
                {
                    return Err(violation(
                        &key,
                        "map witnesses must match each claimed section and exact ROM resources",
                    ));
                }
                check_map_witness(
                    witness,
                    MapWitnessContext {
                        dataset,
                        evidence,
                        area,
                        page,
                        key: &key,
                    },
                )?;
            }
            if observed != expected {
                return Err(violation(
                    &key,
                    "every claimed page or section identity requires exactly one map witness",
                ));
            }
        }
        LocationIdentity::Unresolved { reason } => {
            check_unresolved_area(area, reason, false, &key)?;
        }
        LocationIdentity::NotApplicable { reason } => {
            check_unresolved_area(area, reason, true, &key)?;
        }
    }
    Ok(())
}

/// Require unresolved and non-applicable statuses to carry matching evidence.
fn check_unresolved_area(
    area: &crate::model::AreaRecord,
    reason: &str,
    not_applicable: bool,
    key: &str,
) -> Result<(), ConformanceError> {
    let evidence = location_evidence(&area.provenance, "location_identity", key)?;
    if reason.trim().is_empty()
        || !evidence.map_witnesses.is_empty()
        || !evidence.notes.iter().any(|note| note == reason)
        || (not_applicable
            && evidence.wiki_sources.is_empty()
            && evidence.vanilla_sources.is_empty())
    {
        return Err(violation(
            key,
            "non-mapped identity requires an evidenced reason and no map witnesses",
        ));
    }
    Ok(())
}

/// Build the shared dangling-area error for page and section membership.
fn dangling_area(record: String, area: AreaId) -> ConformanceError {
    ConformanceError::DanglingReference {
        record,
        kind: "areas",
        key: area.get().to_string(),
    }
}

/// Check guide metadata, every pinned occurrence, and each resolved binding.
fn check_guide(
    dataset: &Dataset,
    pages: &BTreeMap<u32, &LocationPage>,
    areas: &BTreeMap<AreaId, &crate::model::AreaRecord>,
) -> Result<(), ConformanceError> {
    let guide = &dataset.guide_locations;
    check_pinned_guide(guide)?;
    for (index, binding) in guide.bindings.iter().enumerate() {
        check_guide_occurrence(guide, binding, index)?;
        check_guide_binding(dataset, binding, pages, areas)?;
    }
    let occurrence_rows: Vec<_> = guide
        .bindings
        .iter()
        .map(|binding| {
            (
                binding.sequence,
                binding.page,
                binding.parent_alias.as_str(),
                binding.section_alias.as_ref().map(String::as_str),
            )
        })
        .collect();
    check_serialized_digest(
        &occurrence_rows,
        GUIDE_OCCURRENCES_SHA256,
        "pinned guide occurrences",
    )?;
    Ok(())
}

/// Match guide metadata and both pinned-guide provenance copies.
fn check_pinned_guide(guide: &crate::model::GuideLocations) -> Result<(), ConformanceError> {
    if guide.document != crate::provenance::DocumentId::PokemonLocations {
        return Err(violation(
            "pinned location guide",
            "document id is not Pokemon Locations",
        ));
    }
    if guide.title != "Pokemon Locations.pdf"
        || guide.source_path != "V1.05/Documents/Pokemon Locations.pdf"
        || guide.source_sha256.as_str()
            != "61fe3cc6cd975454855ccc9bb33fc23484919fbc1bc7a41c9200a595cfd0d477"
    {
        return Err(violation(
            "pinned location guide",
            "title, path, or SHA-256 differs",
        ));
    }
    if guide.page_count != 64 || guide.block_count != 122 || guide.bindings.len() != 122 {
        return Err(violation(
            "pinned location guide",
            "page or block count differs from the pinned PDF",
        ));
    }
    for field in ["document", "bindings"] {
        let origin = required_origin(&guide.provenance, field, "pinned location guide")?;
        if !pinned_guide_origin_matches(origin, guide) {
            return Err(violation(
                "pinned location guide",
                "guide provenance differs from its pinned document metadata",
            ));
        }
    }
    Ok(())
}

/// Compare one `PinnedGuide` origin with its owning guide record.
fn pinned_guide_origin_matches(origin: &Origin, guide: &crate::model::GuideLocations) -> bool {
    matches!(
        origin,
        Origin::PinnedGuide {
            document,
            title,
            source_path,
            source_sha256,
            page_count,
            block_count,
        } if *document == guide.document
            && title == &guide.title
            && source_path == &guide.source_path
            && source_sha256 == &guide.source_sha256
            && *page_count == guide.page_count
            && *block_count == guide.block_count
    )
}

/// Validate sequence, printed occurrence identity, and pinned source evidence.
fn check_guide_occurrence(
    guide: &crate::model::GuideLocations,
    binding: &crate::model::GuideLocationBinding,
    index: usize,
) -> Result<(), ConformanceError> {
    let expected = u32::try_from(index.saturating_add(1))
        .map_err(|_| violation("pinned location guide", "block sequence exceeds u32"))?;
    let key = format!("guide block {}", binding.sequence);
    if binding.sequence != expected
        || binding.page == 0
        || binding.page > guide.page_count
        || binding.parent_alias.trim().is_empty()
        || binding
            .section_alias
            .as_ref()
            .is_some_and(|alias| alias.trim().is_empty())
    {
        return Err(violation(
            &key,
            "pinned occurrence sequence, page, and aliases must match the guide domain",
        ));
    }
    let source_origin = required_origin(&binding.provenance, "source", &key)?;
    let evidence = location_evidence(&binding.provenance, "resolution", &key)?;
    if !pinned_guide_origin_matches(source_origin, guide)
        || evidence.guide_block.as_ref().is_none_or(|source| {
            source.document != guide.document
                || source.sequence != binding.sequence
                || source.page != binding.page
        })
    {
        return Err(violation(
            &key,
            "occurrence provenance must match this exact pinned document block",
        ));
    }
    if let GuideLocationResolution::Unresolved { reason }
    | GuideLocationResolution::NotApplicable { reason } = &binding.resolution
        && (reason.trim().is_empty()
            || !evidence.notes.iter().any(|note| note == reason)
            || !evidence.map_witnesses.is_empty()
            || !evidence.vanilla_sources.is_empty()
            || !evidence.wiki_sources.is_empty())
    {
        return Err(violation(
            &key,
            "unresolved or not_applicable block requires its exact reason and no mapping evidence",
        ));
    }
    Ok(())
}

/// Dispatch one guide binding to the mapped-evidence validator.
fn check_guide_binding(
    dataset: &Dataset,
    binding: &crate::model::GuideLocationBinding,
    pages: &BTreeMap<u32, &LocationPage>,
    areas: &BTreeMap<AreaId, &crate::model::AreaRecord>,
) -> Result<(), ConformanceError> {
    if let GuideLocationResolution::Mapped {
        page_id,
        section_id,
        area_ids,
        applies_to_each_area,
    } = &binding.resolution
    {
        check_mapped_guide(
            dataset,
            binding,
            MappedGuideTarget {
                page_id: *page_id,
                section_id: section_id.get(),
                area_ids,
                applies_to_each_area: *applies_to_each_area,
            },
            pages,
            areas,
        )?;
    }
    Ok(())
}

/// The exact canonical target and area scope declared by one guide binding.
#[derive(Clone, Copy)]
struct MappedGuideTarget<'a> {
    /// Canonical article page id.
    page_id: u32,
    /// Section key, or `None` for a page-level target.
    section_id: Option<u32>,
    /// Exact mapped ROM areas for this occurrence.
    area_ids: &'a [AreaId],
    /// Whether the occurrence applies to every area independently.
    applies_to_each_area: bool,
}

/// Check one resolved guide block against canonical area identities and witnesses.
fn check_mapped_guide(
    dataset: &Dataset,
    binding: &crate::model::GuideLocationBinding,
    target: MappedGuideTarget<'_>,
    pages: &BTreeMap<u32, &LocationPage>,
    areas: &BTreeMap<AreaId, &crate::model::AreaRecord>,
) -> Result<(), ConformanceError> {
    let MappedGuideTarget {
        page_id,
        section_id,
        area_ids,
        applies_to_each_area,
    } = target;
    let key = format!("guide block {}", binding.sequence);
    let page = pages
        .get(&page_id)
        .ok_or_else(|| ConformanceError::DanglingReference {
            record: key.clone(),
            kind: "location pages",
            key: page_id.to_string(),
        })?;
    if page.role != LocationPageRole::LocationArticle
        || area_ids.is_empty()
        || (applies_to_each_area && area_ids.len() > 1)
    {
        return Err(violation(
            &key,
            "mapped guide block needs one physical location and an exact non-empty area set",
        ));
    }
    check_sorted_areas(&key, area_ids)?;
    if let Some(section_id) = section_id
        && !page
            .sections
            .iter()
            .any(|section| section.section_id == section_id)
    {
        return Err(violation(
            &key,
            "mapped guide section is absent from the canonical article",
        ));
    }
    let evidence = location_evidence(&binding.provenance, "resolution", &key)?;
    if evidence.map_witnesses.len() != area_ids.len()
        || evidence.vanilla_sources.is_empty()
        || !evidence
            .wiki_sources
            .iter()
            .any(|source| source.page_id == page_id)
    {
        return Err(violation(
            &key,
            "mapped guide binding requires article, resource, and ROM witnesses",
        ));
    }
    for (area_id, witness) in area_ids.iter().zip(&evidence.map_witnesses) {
        let area = areas
            .get(area_id)
            .ok_or_else(|| dangling_area(key.clone(), *area_id))?;
        let identity_matches = matches!(
            &area.location_identity,
            LocationIdentity::Mapped {
                page_id: area_page,
                section_ids,
            } if *area_page == page_id
                && section_id
                    .map_or(section_ids.is_empty(), |section| section_ids.contains(&section))
        );
        if !identity_matches
            || witness.area != *area_id
            || witness.page_id != page_id
            || witness.section_id.get() != section_id
            || witness.rom_sha256 != dataset.game.rom_sha256
            || witness.matrix_member != area.rom_map.matrix_member
            || witness.event_member != area.rom_map.event_member
        {
            return Err(violation(
                &key,
                "guide binding and map witness must match the exact target and ROM",
            ));
        }
        check_map_witness(
            witness,
            MapWitnessContext {
                dataset,
                evidence,
                area,
                page,
                key: &key,
            },
        )?;
    }
    Ok(())
}

/// Reconcile section guide-scope statuses with exact mapped occurrences.
fn check_guide_scope(
    dataset: &Dataset,
    pages: &BTreeMap<u32, &LocationPage>,
) -> Result<(), ConformanceError> {
    for page in pages.values() {
        for section in &page.sections {
            let mapped = dataset.guide_locations.bindings.iter().any(|binding| {
                matches!(
                    &binding.resolution,
                    GuideLocationResolution::Mapped {
                        page_id,
                        section_id,
                        ..
                    } if *page_id == page.page_id && section_id.get() == Some(section.section_id)
                )
            });
            match (&section.guide_scope, mapped) {
                (GuideScope::InScope, false) => {
                    return Err(violation(
                        "location guide scope",
                        "in_scope requires an exact mapped guide occurrence for the section",
                    ));
                }
                (GuideScope::OutOfScope { .. } | GuideScope::Unresolved { .. }, true) => {
                    return Err(violation(
                        "location guide scope",
                        "a section with a mapped guide occurrence cannot be out_of_scope or unresolved",
                    ));
                }
                _ => {}
            }
        }
    }
    Ok(())
}

/// Reconcile each zone's table-presence state with its row and source spans.
fn check_encounter_sources(dataset: &Dataset) -> Result<(), ConformanceError> {
    let encounter_by_area: BTreeMap<AreaId, _> = dataset
        .encounters
        .iter()
        .map(|encounter| (encounter.area, encounter))
        .collect();
    let areas: BTreeMap<AreaId, &crate::model::AreaRecord> =
        dataset.areas.iter().map(|area| (area.area, area)).collect();
    for area in &dataset.areas {
        check_encounter_area(dataset, area, &encounter_by_area)?;
    }
    for encounter in &dataset.encounters {
        let area = areas
            .get(&encounter.area)
            .ok_or_else(|| dangling_area("encounter area".to_owned(), encounter.area))?;
        if !matches!(
            &area.encounter_source,
            EncounterSource::Table {
                inspection: EncounterInspection::Complete,
                ..
            }
        ) {
            return Err(violation(
                "encounter area",
                "published encounter row lacks a complete table source",
            ));
        }
    }
    Ok(())
}

/// Validate one area's sentinel or selected encounter member.
fn check_encounter_area(
    dataset: &Dataset,
    area: &crate::model::AreaRecord,
    encounters: &BTreeMap<AreaId, &crate::model::EncounterArea>,
) -> Result<(), ConformanceError> {
    let key = format!("area {} encounter source", area.area.get());
    match &area.encounter_source {
        EncounterSource::NoTable { member } => {
            if *member != 0xff || encounters.contains_key(&area.area) {
                return Err(violation(
                    &key,
                    "no_table requires member 0xff and no encounter row",
                ));
            }
            check_encounter_origin(area, None, dataset.game.hack, &key)?;
        }
        EncounterSource::Table { member, inspection } => {
            if *member == 0xff || *member > 254 {
                return Err(violation(
                    &key,
                    "table member must be one byte other than 0xff",
                ));
            }
            check_encounter_origin(area, Some(*member), dataset.game.hack, &key)?;
            match inspection {
                EncounterInspection::Complete => {
                    if *member >= 142 {
                        return Err(violation(
                            &key,
                            "complete table member is absent from the archive",
                        ));
                    }
                    if !encounters.contains_key(&area.area) {
                        return Err(violation(
                            &key,
                            "complete table inspection requires an EncounterArea row",
                        ));
                    }
                }
                EncounterInspection::Unresolved { reason } => {
                    if reason.trim().is_empty() || encounters.contains_key(&area.area) {
                        return Err(violation(
                            &key,
                            "unresolved inspection requires a reason and no complete encounter row",
                        ));
                    }
                }
            }
        }
        EncounterSource::Unresolved { reason } => {
            if reason.trim().is_empty() || encounters.contains_key(&area.area) {
                return Err(violation(
                    &key,
                    "unresolved source requires a reason and no complete encounter row",
                ));
            }
        }
    }
    Ok(())
}

/// Require the encounter provenance to match this area's exact header and archive.
fn check_encounter_origin(
    area: &crate::model::AreaRecord,
    member: Option<u32>,
    hack: crate::model::Hack,
    key: &str,
) -> Result<(), ConformanceError> {
    let header = required_origin(&area.provenance, "rom_map", key)?
        .rom_table_span()
        .filter(|span| span.path == "arm9" && span.member == 0 && span.length == 24)
        .ok_or_else(|| violation(key, "area map origin is not an exact zone-header span"))?;
    let encounter_origin = required_origin(&area.provenance, "encounter_source", key)?;
    let valid = member.map_or_else(
        || encounter_origin.rom_table_span() == Some(header),
        |expected| {
            encounter_origin.rom_table_sources().is_some_and(|sources| {
                let archive_path = match hack {
                    crate::model::Hack::SacredGold => "a/0/3/7",
                    crate::model::Hack::StormSilver => "a/1/3/6",
                };
                sources.len() == 2
                    && sources
                        .first()
                        .is_some_and(|source| source.span() == header)
                    && sources.get(1).is_some_and(|source| {
                        source.path == archive_path
                            && source.member == expected
                            && source.offset == 0
                            && source.length > 0
                    })
            })
        },
    );
    if !valid {
        return Err(violation(
            key,
            "encounter provenance must bind the exact zone header and hack-specific archive member",
        ));
    }
    Ok(())
}

/// Context tying one map witness to its article, resources, and ROM area.
#[derive(Clone, Copy)]
struct MapWitnessContext<'a> {
    /// Dataset game identity and selected ROM digest.
    dataset: &'a Dataset,
    /// Wiki and vanilla resource rows that support this witness.
    evidence: &'a LocationEvidence,
    /// ROM area whose map header and archive members are checked.
    area: &'a crate::model::AreaRecord,
    /// Pinned article whose revision and hashes must match.
    page: &'a LocationPage,
    /// Human-readable record key for validation diagnostics.
    key: &'a str,
}

/// Validate a complete article → vanilla-resource → exact-ROM witness chain.
fn check_map_witness(
    witness: &crate::provenance::LocationMapWitness,
    context: MapWitnessContext<'_>,
) -> Result<(), ConformanceError> {
    check_rom_witness(
        witness,
        context.dataset,
        context.area,
        context.page,
        context.key,
    )?;
    check_vanilla_sources(witness, context.evidence, context.key)?;
    check_wiki_source(witness, context.evidence, context.page, context.key)?;
    check_topology_witnesses(witness, context.key)
}

/// Bind a witness's zone-header and archive spans to the selected ROM area.
fn check_rom_witness(
    witness: &crate::provenance::LocationMapWitness,
    dataset: &Dataset,
    area: &crate::model::AreaRecord,
    page: &LocationPage,
    key: &str,
) -> Result<(), ConformanceError> {
    let zone_matches = required_origin(&area.provenance, "rom_map", key)?.rom_table_span()
        == Some(RomSpan::new(
            "arm9",
            witness.zone_header.member,
            witness.zone_header.offset,
            witness.zone_header.length,
        ));
    if !zone_matches
        || witness.area != area.area
        || witness.page_id != page.page_id
        || witness.zone_header.path != "arm9"
        || witness.zone_header.member != 0
        || witness.zone_header.length != 24
        || witness
            .zone_header
            .offset
            .checked_add(witness.zone_header.length)
            .is_none()
        || witness.matrix_source.path != "a/0/4/1"
        || witness.matrix_source.member != u32::from(witness.matrix_member)
        || witness.matrix_source.offset != 0
        || witness.matrix_source.length == 0
        || witness
            .matrix_source
            .offset
            .checked_add(witness.matrix_source.length)
            .is_none()
        || witness.event_source.path != "a/0/3/2"
        || witness.event_source.member != u32::from(witness.event_member)
        || witness.event_source.offset != 0
        || witness.event_source.length == 0
        || witness
            .event_source
            .offset
            .checked_add(witness.event_source.length)
            .is_none()
        || witness.rom_sha256 != dataset.game.rom_sha256
    {
        return Err(violation(
            key,
            "ROM witness spans must match this area's map header and selected archive resources",
        ));
    }
    if witness.vanilla_map_resource.trim().is_empty()
        || witness.vanilla_matrix_resource.trim().is_empty()
    {
        return Err(violation(key, "vanilla resource symbols must be non-empty"));
    }
    Ok(())
}

/// Require valid vanilla source locators for the exact map and matrix symbols.
fn check_vanilla_sources(
    witness: &crate::provenance::LocationMapWitness,
    evidence: &LocationEvidence,
    key: &str,
) -> Result<(), ConformanceError> {
    let mut map_source = false;
    let mut matrix_source = false;
    for source in &evidence.vanilla_sources {
        if source.corpus.trim().is_empty()
            || source.path.trim().is_empty()
            || source.line_start == 0
            || source.line_end < source.line_start
            || source.resource.trim().is_empty()
            || source.matrix_resource.trim().is_empty()
        {
            return Err(violation(
                key,
                "vanilla source locators and line ranges must be valid",
            ));
        }
        map_source |= source.resource == witness.vanilla_map_resource
            && source.matrix_resource == witness.vanilla_matrix_resource;
        matrix_source |= source.resource == witness.vanilla_matrix_resource
            && source.matrix_resource == witness.vanilla_matrix_resource;
    }
    if !map_source || !matrix_source {
        return Err(violation(
            key,
            "witness requires exact vanilla map and matrix source rows",
        ));
    }
    Ok(())
}

/// Match one wiki witness to the exact pinned article revision and section.
fn check_wiki_source(
    witness: &crate::provenance::LocationMapWitness,
    evidence: &LocationEvidence,
    page: &LocationPage,
    key: &str,
) -> Result<(), ConformanceError> {
    if !evidence.wiki_sources.iter().any(|source| {
        source.page_id == witness.page_id
            && source.revision_id == page.revision_id
            && source.section_id == witness.section_id
            && source.source_sha256 == page.source_sha256
            && source.readable_sha256 == page.readable_sha256
            && !source.locator.trim().is_empty()
    }) {
        return Err(violation(
            key,
            "wiki witness must match the pinned article revision, heading, and hashes",
        ));
    }
    Ok(())
}

/// Check every topology edge for relevance and valid ROM spans.
fn check_topology_witnesses(
    witness: &crate::provenance::LocationMapWitness,
    key: &str,
) -> Result<(), ConformanceError> {
    for edge in &witness.topology_witnesses {
        if edge.from_area != witness.area && edge.to_area != witness.area {
            return Err(violation(
                key,
                "topology witness is unrelated to the mapped area",
            ));
        }
        if edge.sources.is_empty()
            || edge.sources.iter().any(|source| {
                source.path.trim().is_empty()
                    || source.length == 0
                    || source.offset.checked_add(source.length).is_none()
            })
        {
            return Err(violation(
                key,
                "topology witness requires valid ROM source spans",
            ));
        }
    }
    Ok(())
}

/// Return a structured location-evidence origin for one field group.
fn location_evidence<'a>(
    origins: &'a [FieldOrigin],
    field: &'static str,
    record: &str,
) -> Result<&'a LocationEvidence, ConformanceError> {
    match required_origin(origins, field, record)? {
        Origin::LocationEvidence { evidence } => Ok(evidence),
        _ => Err(violation(
            record,
            "identity provenance must use structured LocationEvidence",
        )),
    }
}

/// Reject coverage dispositions without a useful explanation.
fn check_coverage(record: &str, coverage: &LocationCoverage) -> Result<(), ConformanceError> {
    match coverage {
        LocationCoverage::Unresolved { reason } | LocationCoverage::NotApplicable { reason }
            if reason.trim().is_empty() =>
        {
            Err(violation(
                record,
                "coverage status requires a non-empty reason",
            ))
        }
        _ => Ok(()),
    }
}

/// Require unique area references in ascending order.
fn check_sorted_areas(record: &str, areas: &[AreaId]) -> Result<(), ConformanceError> {
    let mut prior = None;
    for area in areas {
        if prior.is_some_and(|value| value >= area.get()) {
            return Err(violation(record, "area ids must be unique and sorted"));
        }
        prior = Some(area.get());
    }
    Ok(())
}

/// Require unique section references in ascending order.
fn check_sorted_u32(record: &str, ids: &[u32]) -> Result<(), ConformanceError> {
    let mut prior = None;
    for id in ids {
        if prior.is_some_and(|value| value >= *id) {
            return Err(violation(record, "section ids must be unique and sorted"));
        }
        prior = Some(*id);
    }
    Ok(())
}

/// Construct a location-identity conformance violation.
fn violation(record: &str, reason: &str) -> ConformanceError {
    ConformanceError::LocationIdentity {
        record: record.to_owned(),
        reason: reason.to_owned(),
    }
}
