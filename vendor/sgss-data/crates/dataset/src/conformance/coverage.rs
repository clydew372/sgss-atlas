//! Provenance coverage and attestation receipt accounting.

use super::Report;
use super::labels;
use crate::error::ConformanceError;
use crate::model::{Dataset, DatasetFamily, LocationIdentity, MachineFact, MachineKind};
use crate::provenance::{
    FieldOrigin, Origin, RomSpan, check_coverage as check_field_coverage, field_origin,
};

/// Archive holding the Headbutt tree tables.
const HEADBUTT_ARCHIVE: &str = "a/2/5/2";

/// Forward one family slice to the generic provenance checker.
macro_rules! cover_family {
    ($records:expr, $groups:expr, $key:expr, $report:expr) => {
        cover(
            $records.iter(),
            $groups,
            $key,
            |record| record.provenance.as_slice(),
            $report,
        )
    };
}

/// Check provenance coverage for every dataset family.
pub(super) fn check_coverage(dataset: &Dataset) -> Result<Report, ConformanceError> {
    let mut report = Report::default();
    for family in dataset.families() {
        cover_family(family, &mut report)?;
    }
    check_headbutt_origins(dataset)?;
    check_location_containers(dataset, &mut report)?;
    check_access_fact_origins(dataset)?;
    Ok(report)
}

/// Require Headbutt provenance to identify the exact area header and table spans.
fn check_headbutt_origins(dataset: &Dataset) -> Result<(), ConformanceError> {
    for record in &dataset.headbutt_encounters {
        let area = record.area.get();
        let Some(area_record) = dataset
            .areas
            .iter()
            .find(|candidate| candidate.area == record.area)
        else {
            continue;
        };
        let area_span = field_origin(&record.provenance, "area").and_then(Origin::rom_table_span);
        let map_span =
            field_origin(&area_record.provenance, "rom_map").and_then(Origin::rom_table_span);
        let area_matches = area_span
            .zip(map_span)
            .is_some_and(|(area_span, map_span)| {
                map_span.path == "arm9"
                    && map_span.member == 0
                    && map_span.length == 24
                    && map_span
                        .offset
                        .checked_add(1)
                        .is_some_and(|offset| area_span == RomSpan::new("arm9", 0, offset, 1))
            });
        if !area_matches {
            return Err(ConformanceError::HeadbuttProvenance {
                area,
                field: "area",
            });
        }

        let member = u32::from(area);
        if !headbutt_rom_span(record, "tree_counts", member, 0, 4) {
            return Err(ConformanceError::HeadbuttProvenance {
                area,
                field: "tree_counts",
            });
        }

        let expected_groups = [
            (record.normal_tree_count.get() > 0, 4),
            (record.normal_tree_count.get() > 0, 28),
            (record.special_tree_count.get() > 0, 52),
        ];
        let expected_count = expected_groups
            .iter()
            .filter(|(applies, _)| *applies)
            .count();
        let groups_origin = field_origin(&record.provenance, "groups");
        if expected_count == 0 {
            if !headbutt_rom_span(record, "groups", member, 0, 4) {
                return Err(ConformanceError::HeadbuttProvenance {
                    area,
                    field: "groups",
                });
            }
        } else {
            let Some(sources) = groups_origin.and_then(Origin::rom_table_sources) else {
                return Err(ConformanceError::HeadbuttProvenance {
                    area,
                    field: "groups",
                });
            };
            if sources.len() != expected_count
                || sources
                    .iter()
                    .zip(expected_groups.into_iter().filter(|(applies, _)| *applies))
                    .any(|(source, (_, offset))| {
                        source.span() != RomSpan::new(HEADBUTT_ARCHIVE, member, offset, 24)
                    })
            {
                return Err(ConformanceError::HeadbuttProvenance {
                    area,
                    field: "groups",
                });
            }
        }
    }
    Ok(())
}

/// Check every special-tree location's source chain.
///
/// The chain presupposes an attested location catalog and area identity, so
/// this runs after `location_identity::check` and keeps its diagnostics first.
pub(super) fn check_headbutt_location_origins(dataset: &Dataset) -> Result<(), ConformanceError> {
    for record in &dataset.headbutt_encounters {
        let Some(area_record) = dataset
            .areas
            .iter()
            .find(|candidate| candidate.area == record.area)
        else {
            continue;
        };
        check_headbutt_location_origin(dataset, record, area_record)?;
    }
    Ok(())
}

/// Check the article-to-area chain for a published special-tree description,
/// and require ROM count provenance when that optional source is absent.
fn check_headbutt_location_origin(
    dataset: &Dataset,
    record: &crate::model::HeadbuttEncounterArea,
    area_record: &crate::model::AreaRecord,
) -> Result<(), ConformanceError> {
    let area = record.area.get();
    let invalid = |reason| ConformanceError::HeadbuttLocationEvidence { area, reason };
    if record.special_tree_location.as_ref().is_none() {
        if headbutt_rom_span(record, "special_tree_location", u32::from(area), 0, 4) {
            return Ok(());
        }
        return Err(ConformanceError::HeadbuttProvenance {
            area,
            field: "special_tree_location",
        });
    }
    if record.special_tree_count.get() == 0 {
        return Err(invalid("a description requires at least one special tree"));
    }
    let LocationIdentity::Mapped { page_id, .. } = &area_record.location_identity else {
        return Err(invalid("area identity is not mapped to a location article"));
    };
    let Some(Origin::LocationEvidence { evidence }) =
        field_origin(&record.provenance, "special_tree_location")
    else {
        return Err(invalid("description provenance is not LocationEvidence"));
    };
    let Some(page) = dataset
        .location_catalog
        .pages
        .iter()
        .find(|page| page.page_id == *page_id)
    else {
        return Err(invalid("mapped page is absent from the location catalog"));
    };
    let Some(Origin::WikiArticle {
        page_id: source_page,
        revision_id,
        source_sha256,
        readable_sha256,
        ..
    }) = field_origin(&page.provenance, "article")
    else {
        return Err(invalid("mapped page has no pinned article source"));
    };
    let area_evidence = field_origin(&area_record.provenance, "location_identity")
        .and_then(|origin| match origin {
            Origin::LocationEvidence { evidence } => Some(evidence),
            _ => None,
        })
        .ok_or_else(|| invalid("area identity has no structured location evidence"))?;
    let wiki_matches = evidence.wiki_sources.len() == 1
        && evidence.wiki_sources.iter().any(|source| {
            source.page_id == *source_page
                && source.page_id == *page_id
                && source.revision_id == *revision_id
                && source.section_id.get().is_none()
                && source.source_sha256 == *source_sha256
                && source.readable_sha256 == *readable_sha256
                && !source.locator.trim().is_empty()
        });
    let witness_matches = evidence.map_witnesses.len() == 1
        && evidence.map_witnesses.iter().any(|witness| {
            witness.area.get() == area
                && witness.page_id == *page_id
                && witness.rom_sha256 == dataset.game.rom_sha256
                && area_evidence.map_witnesses.contains(witness)
        });
    if !wiki_matches
        || !witness_matches
        || evidence.vanilla_sources != area_evidence.vanilla_sources
        || evidence.guide_block.get().is_some()
        || evidence.notes.is_empty()
    {
        return Err(invalid(
            "description source does not match the pinned article and area witness",
        ));
    }
    Ok(())
}

/// Match a single Headbutt group to its exact archive-member span.
fn headbutt_rom_span(
    record: &crate::model::HeadbuttEncounterArea,
    field: &str,
    member: u32,
    offset: u32,
    length: u32,
) -> bool {
    field_origin(&record.provenance, field).and_then(Origin::rom_table_span)
        == Some(RomSpan::new(HEADBUTT_ARCHIVE, member, offset, length))
}

/// Generate an exhaustive dispatcher from the per-family coverage policies.
macro_rules! coverage_families {
    ($( $variant:ident => ($record:ty, $key:expr), )+ $(,)?) => {
        fn cover_family(
            family: DatasetFamily<'_>,
            report: &mut Report,
        ) -> Result<(), ConformanceError> {
            match family {
                $(DatasetFamily::$variant(records) => cover_family!(
                    records,
                    <$record>::PROVENANCE_GROUPS,
                    $key,
                    report
                )?,)+
            }
            Ok(())
        }
    };
}

coverage_families! {
    Areas => (crate::model::AreaRecord, labels::area_record),
    AccessRegions => (
        crate::model::AccessRegion,
        |record| format!("access region {} in area {}", record.region_id.get(), record.area.get())
    ),
    AccessTransitions => (crate::model::AccessTransition, labels::access_transition),
    Species => (crate::model::SpeciesFact, labels::species_fact),
    Abilities => (crate::model::AbilityFact, labels::ability_fact),
    Moves => (crate::model::MoveFact, labels::move_fact),
    Learnsets => (crate::model::Learnset, labels::learnset),
    Encounters => (crate::model::EncounterArea, labels::encounter_area),
    HeadbuttEncounters => (
        crate::model::HeadbuttEncounterArea,
        |record| format!("Headbutt encounter area {}", record.area.get())
    ),
    EncounterPlacements => (crate::model::EncounterPlacement, labels::encounter_placement),
    EvolutionGates => (crate::model::EvolutionGate, labels::evolution_gate),
    ItemLocations => (crate::model::ItemLocation, labels::item_location_fact),
    Trainers => (crate::model::TrainerRoster, labels::trainer_roster),
    EventEncounters => (crate::model::EventEncounter, labels::event_encounter_fact),
    Items => (crate::model::ItemFact, labels::item_fact),
    Machines => (MachineFact, labels::machine_fact),
    AreaConnections => (crate::model::AreaConnection, labels::area_connection),
    BattleOccurrences => (crate::model::BattleOccurrence, labels::battle_occurrence),
    BadgeReceipts => (crate::model::BadgeReceipt, labels::badge_receipt),
    LocationPages => (
        crate::model::LocationPage,
        |page| format!("location page {} ({})", page.page_id, page.canonical_title)
    ),
    GuideBindings => (
        crate::model::GuideLocationBinding,
        |binding| format!("guide block {}", binding.sequence)
    ),
    ItemAcquisitions => (crate::model::ItemAcquisition, labels::item_acquisition),
}

/// Cover location catalog, page, and section provenance containers.
fn check_location_containers(
    dataset: &Dataset,
    report: &mut Report,
) -> Result<(), ConformanceError> {
    cover(
        std::iter::once(&dataset.location_catalog),
        crate::model::LocationCatalog::PROVENANCE_GROUPS,
        |_| "location catalog".to_owned(),
        |catalog| catalog.provenance.as_slice(),
        report,
    )?;
    for page in &dataset.location_catalog.pages {
        cover(
            page.sections.iter(),
            crate::model::LocationSection::PROVENANCE_GROUPS,
            |section| {
                format!(
                    "location section {} on page {}",
                    section.section_id, page.page_id
                )
            },
            |section| section.provenance.as_slice(),
            report,
        )?;
    }
    cover(
        std::iter::once(&dataset.guide_locations),
        crate::model::GuideLocations::PROVENANCE_GROUPS,
        |_| "pinned location guide".to_owned(),
        |guide| guide.provenance.as_slice(),
        report,
    )
}

/// Require ROM-table provenance for access regions and their transitions.
fn check_access_fact_origins(dataset: &Dataset) -> Result<(), ConformanceError> {
    for region in &dataset.access_regions {
        require_rom_origins(
            &format!(
                "access region {} in area {}",
                region.region_id.get(),
                region.area.get()
            ),
            &region.provenance,
        )?;
    }
    for transition in &dataset.access_transitions {
        require_rom_origins(
            &format!(
                "access transition ({}:{}) to ({}:{})",
                transition.from_area.get(),
                transition.from_region.get(),
                transition.to_area.get(),
                transition.to_region.get()
            ),
            &transition.provenance,
        )?;
    }
    for placement in &dataset.encounter_placements {
        require_rom_origins(
            &format!(
                "encounter placement in area {} for {:?}",
                placement.area.get(),
                placement.method
            ),
            &placement.provenance,
        )?;
    }
    Ok(())
}

/// Check that every assigned placement region and its area anchor have ROM sources.
pub(super) fn check_placement_region_origins(dataset: &Dataset) -> Result<(), ConformanceError> {
    for (index, location) in dataset.item_locations.iter().enumerate() {
        require_placement_region_origin(
            &format!(
                "item location record {index} (item {})",
                location.item.get()
            ),
            "area",
            location.access_region.get().is_some(),
            &location.provenance,
        )?;
    }
    for acquisition in &dataset.item_acquisitions {
        require_placement_region_origin(
            &format!("item acquisition {}", acquisition.occurrence_id.0),
            "area",
            acquisition.access_region.get().is_some(),
            &acquisition.provenance,
        )?;
    }
    for battle in &dataset.battle_occurrences {
        require_placement_region_origin(
            &format!("battle occurrence {}", battle.occurrence_id.0),
            "placement",
            battle.access_region.get().is_some(),
            &battle.provenance,
        )?;
    }
    for receipt in &dataset.badge_receipts {
        require_placement_region_origin(
            &format!("badge receipt {}", receipt.occurrence_id.0),
            "area",
            receipt.access_region.get().is_some(),
            &receipt.provenance,
        )?;
    }
    for (index, event) in dataset.event_encounters.iter().enumerate() {
        require_placement_region_origin(
            &format!(
                "event encounter record {index} (species {})",
                event.species.get()
            ),
            "location",
            event.access_region.get().is_some(),
            &event.provenance,
        )?;
    }
    Ok(())
}

/// A non-null placement region and its area anchor must be sourced from ROM layout.
fn require_placement_region_origin(
    record: &str,
    area_field: &'static str,
    has_region: bool,
    entries: &[FieldOrigin],
) -> Result<(), ConformanceError> {
    if !has_region {
        return Ok(());
    }
    for field in [area_field, "access_region"] {
        let Some(origin) = field_origin(entries, field) else {
            return Err(ConformanceError::ProvenanceGap {
                record: record.to_owned(),
                field,
            });
        };
        if !origin.is_rom() {
            return Err(ConformanceError::NonRomAccessProvenance {
                record: record.to_owned(),
                field: field.to_owned(),
            });
        }
    }
    Ok(())
}

/// Access topology and its gate must be grounded in ROM bytes.
fn require_rom_origins(record: &str, entries: &[FieldOrigin]) -> Result<(), ConformanceError> {
    for entry in entries {
        if !entry.origin.is_rom() {
            return Err(ConformanceError::NonRomAccessProvenance {
                record: record.to_owned(),
                field: entry.field.clone(),
            });
        }
    }
    Ok(())
}
/// Count provenance entries and labelled fallbacks for one record.
fn count_provenance(entries: &[FieldOrigin], report: &mut Report) {
    for entry in entries {
        report.provenance_entries = report.provenance_entries.saturating_add(1);
        if entry.is_fallback() {
            report.fallbacks = report.fallbacks.saturating_add(1);
        }
    }
}

/// Record one family's records and check provenance coverage, naming each
/// record by its own identity rather than by the family it belongs to.
///
/// The key matters: two species with a coverage gap must not produce the same
/// sentence, or the report cannot say which record to open.
fn cover<'a, T, I, F, P>(
    records: I,
    groups: &[&'static str],
    key: F,
    entries: P,
    report: &mut Report,
) -> Result<(), ConformanceError>
where
    T: 'a,
    I: Iterator<Item = &'a T>,
    F: Fn(&T) -> String,
    P: Fn(&'a T) -> &'a [FieldOrigin],
{
    for record in records {
        let provenance = entries(record);
        check_field_coverage(&key(record), groups, provenance)?;
        report.records = report.records.saturating_add(1);
        count_provenance(provenance, report);
    }
    Ok(())
}

/// A machine record's key: its kind and number, which together are its identity.
pub(super) fn machine_key(record: &MachineFact) -> String {
    let kind = match record.kind {
        MachineKind::Tm => "TM",
        MachineKind::Hm => "HM",
    };
    format!("{kind}{:02}", record.number.get())
}
