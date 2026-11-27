//! Cross-family reference checks.

use std::collections::BTreeSet;

use super::coverage::machine_key;
use super::labels;
use super::uniqueness::species_key;
use crate::error::ConformanceError;
use crate::model::{Condition, Dataset, EvolutionMethod, MachineKind, Prerequisite};
use crate::scalars::{AccessRegionId, HmNumber, ItemId};

/// Every referenced species, form, move, and area must be declared.
///
/// A record's own key fields count as references too: a learnset names the
/// species it belongs to, a party member and an encounter slot name a species
/// and a form, and an evolution gate names the species it leaves and reaches —
/// and two method payloads are references rather than values, the move a
/// `KnowsMove` gate requires and the species a `PartyPresence` gate requires.
/// A consumer that cannot resolve any of them has a datum it cannot name.
pub(super) fn check_references(dataset: &Dataset) -> Result<(), ConformanceError> {
    let species: BTreeSet<(u16, u16)> = dataset
        .species
        .iter()
        .map(|record| (record.species.get(), record.form.get()))
        .collect();
    let moves: BTreeSet<u16> = dataset
        .moves
        .iter()
        .map(|record| record.move_id.get())
        .collect();
    let areas: BTreeSet<u16> = dataset
        .areas
        .iter()
        .map(|record| record.area.get())
        .collect();
    let headbutt_areas: BTreeSet<u16> = dataset
        .headbutt_encounters
        .iter()
        .map(|record| record.area.get())
        .collect();
    if let Some(area) = areas.difference(&headbutt_areas).next() {
        return Err(ConformanceError::MissingHeadbuttArea { area: *area });
    }
    let access_regions: BTreeSet<(u16, AccessRegionId)> = dataset
        .access_regions
        .iter()
        .map(|record| (record.area.get(), record.region_id))
        .collect();
    // A `PartyPresence` gate names a species without a form: the gate asks
    // whether the species is in the party, not which form it has, so its
    // reference is checked against the species the family declares rather than
    // against one (species, form) pair.
    let species_ids: BTreeSet<u16> = dataset
        .species
        .iter()
        .map(|record| record.species.get())
        .collect();
    let trainers: BTreeSet<u16> = dataset
        .trainers
        .iter()
        .map(|record| record.trainer.get())
        .collect();
    let items: BTreeSet<u16> = dataset
        .items
        .iter()
        .map(|record| record.item.get())
        .collect();
    let acquisition_ids: BTreeSet<String> = dataset
        .item_acquisitions
        .iter()
        .map(|record| record.occurrence_id.0.clone())
        .collect();
    check_access_graph_references(dataset, &areas, &access_regions)?;

    for record in &dataset.learnsets {
        let key = labels::learnset(record);
        require_species(&species, &key, record.species.get(), record.form.get())?;
        for entry in &record.level_up {
            require_move(&moves, &key, entry.move_id.get())?;
        }
    }
    let mut expected_placements = BTreeSet::new();
    for record in &dataset.encounters {
        let key = labels::encounter_area(record);
        require_area(&areas, &key, record.area.get())?;
        for slot in &record.slots {
            require_species(&species, &key, slot.species.get(), slot.form.get())?;
            expected_placements.insert((record.area.get(), slot.method));
        }
    }
    check_headbutt_references(dataset, &areas, &species)?;
    let mut actual_placements = BTreeSet::new();
    for placement in &dataset.encounter_placements {
        let key = labels::encounter_placement(placement);
        require_area(&areas, &key, placement.area.get())?;
        actual_placements.insert((placement.area.get(), placement.method));
        if let Some(regions) = placement.access_regions.as_ref() {
            for &region in regions {
                require_access_region(&access_regions, &key, placement.area.get(), region)?;
            }
        }
        check_condition(&placement.condition, &key, &items, &trainers)?;
    }
    if let Some((area, method)) = expected_placements.difference(&actual_placements).next() {
        return Err(ConformanceError::MissingEncounterPlacement {
            area: *area,
            method: format!("{method:?}"),
        });
    }
    if let Some((area, method)) = actual_placements.difference(&expected_placements).next() {
        return Err(ConformanceError::UnexpectedEncounterPlacement {
            area: *area,
            method: format!("{method:?}"),
        });
    }
    check_gate_references(dataset, &species, &species_ids, &moves)?;
    check_position_references(dataset, &areas, &access_regions, &species, &moves)?;
    check_progression_references(dataset, &areas, &items, &trainers, &acquisition_ids)?;
    Ok(())
}
/// Check Headbutt area and species references.
fn check_headbutt_references(
    dataset: &Dataset,
    areas: &BTreeSet<u16>,
    species: &BTreeSet<(u16, u16)>,
) -> Result<(), ConformanceError> {
    for record in &dataset.headbutt_encounters {
        let key = format!("Headbutt encounter area {}", record.area.get());
        require_area(areas, &key, record.area.get())?;
        for group in &record.groups {
            for slot in &group.slots {
                require_species(species, &key, slot.species.get(), 0)?;
            }
        }
    }
    Ok(())
}

/// Check area-qualified region references on the access graph.
fn check_access_graph_references(
    dataset: &Dataset,
    areas: &BTreeSet<u16>,
    access_regions: &BTreeSet<(u16, AccessRegionId)>,
) -> Result<(), ConformanceError> {
    for region in &dataset.access_regions {
        let key = format!("access region {}", region.region_id.get());
        require_area(areas, &key, region.area.get())?;
    }
    for transition in &dataset.access_transitions {
        let key = labels::access_transition(transition);
        require_area(areas, &key, transition.from_area.get())?;
        require_area(areas, &key, transition.to_area.get())?;
        require_access_region(
            access_regions,
            &key,
            transition.from_area.get(),
            transition.from_region,
        )?;
        require_access_region(
            access_regions,
            &key,
            transition.to_area.get(),
            transition.to_region,
        )?;
    }
    Ok(())
}

/// Check source-location, trainer, event and placed-region references.
fn check_position_references(
    dataset: &Dataset,
    areas: &BTreeSet<u16>,
    access_regions: &BTreeSet<(u16, AccessRegionId)>,
    species: &BTreeSet<(u16, u16)>,
    moves: &BTreeSet<u16>,
) -> Result<(), ConformanceError> {
    for (index, record) in dataset.item_locations.iter().enumerate() {
        let key = labels::item_location(record, index);
        require_area(areas, &key, record.area.get())?;
        if let Some(region_id) = record.access_region.get() {
            require_access_region(access_regions, &key, record.area.get(), region_id)?;
        }
    }
    for record in &dataset.trainers {
        for member in &record.party {
            let key = labels::trainer_roster(record);
            require_species(species, &key, member.species.get(), member.form.get())?;
            for candidate in &member.moves {
                require_move(moves, &key, candidate.get())?;
            }
        }
    }
    for (index, record) in dataset.event_encounters.iter().enumerate() {
        let key = labels::event_encounter(record, index);
        if let Some(area) = record.location.get() {
            require_area(areas, &key, area.get())?;
        }
        if let Some(region_id) = record.access_region.get() {
            let Some(area) = record.location.get() else {
                return Err(ConformanceError::AccessRegionWithoutLocation {
                    record: key,
                    region_id: region_id.get(),
                });
            };
            require_access_region(access_regions, &key, area.get(), region_id)?;
        }
    }
    for record in &dataset.item_acquisitions {
        if let Some(region_id) = record.access_region.get() {
            require_access_region(
                access_regions,
                &labels::item_acquisition(record),
                record.area.get(),
                region_id,
            )?;
        }
    }
    for record in &dataset.battle_occurrences {
        if let Some(region_id) = record.access_region.get() {
            require_access_region(
                access_regions,
                &labels::battle_occurrence(record),
                record.area.get(),
                region_id,
            )?;
        }
    }
    for record in &dataset.badge_receipts {
        if let Some(region_id) = record.access_region.get() {
            require_access_region(
                access_regions,
                &labels::badge_receipt(record),
                record.area.get(),
                region_id,
            )?;
        }
    }
    Ok(())
}

/// Check references made by progression records.
fn check_progression_references(
    dataset: &Dataset,
    areas: &BTreeSet<u16>,
    items: &BTreeSet<u16>,
    trainers: &BTreeSet<u16>,
    acquisition_ids: &BTreeSet<String>,
) -> Result<(), ConformanceError> {
    for transition in &dataset.access_transitions {
        let key = labels::access_transition(transition);
        check_condition(&transition.condition, &key, items, trainers)?;
    }
    for record in &dataset.area_connections {
        let key = labels::area_connection(record);
        require_area(areas, &key, record.from_area.get())?;
        require_area(areas, &key, record.to_area.get())?;
        check_condition(&record.condition, &key, items, trainers)?;
    }
    for record in &dataset.item_acquisitions {
        let key = labels::item_acquisition(record);
        require_reference(items, &key, "item", &record.item.get(), u16::to_string)?;
        require_area(areas, &key, record.area.get())?;
        check_condition(&record.condition, &key, items, trainers)?;
    }
    for record in &dataset.battle_occurrences {
        let key = labels::battle_occurrence(record);
        require_reference(
            trainers,
            &key,
            "trainer",
            &record.trainer.get(),
            u16::to_string,
        )?;
        require_area(areas, &key, record.area.get())?;
        check_condition(&record.unlock_condition, &key, items, trainers)?;
        for condition in &record.victory_milestones {
            check_condition(condition, &key, items, trainers)?;
        }
        for reward in &record.victory_rewards {
            require_reference(
                acquisition_ids,
                &key,
                "item acquisition",
                &reward.0,
                Clone::clone,
            )?;
        }
    }
    for record in &dataset.badge_receipts {
        let key = labels::badge_receipt(record);
        require_area(areas, &key, record.area.get())?;
        check_condition(&record.condition, &key, items, trainers)?;
    }
    Ok(())
}

/// Check item and trainer references nested in a progression condition.
fn check_condition(
    condition: &Condition,
    record: &str,
    items: &BTreeSet<u16>,
    trainers: &BTreeSet<u16>,
) -> Result<(), ConformanceError> {
    match condition {
        Condition::ItemPossession { item } => {
            require_reference(items, record, "item", &item.get(), u16::to_string)
        }
        Condition::DefeatedTrainer { trainer } => {
            require_reference(trainers, record, "trainer", &trainer.get(), u16::to_string)
        }
        Condition::AllOf { conditions } | Condition::AnyOf { conditions } => {
            for nested in conditions {
                check_condition(nested, record, items, trainers)?;
            }
            Ok(())
        }
        Condition::None
        | Condition::Badge { .. }
        | Condition::FieldMove { .. }
        | Condition::StoryMilestone { .. }
        | Condition::UnknownGate { .. } => Ok(()),
    }
}

/// Validate the references encoded by each evolution gate.
///
/// Every gate names its source and target species; `KnowsMove` and
/// `PartyPresence` also name a move or species.
/// The pair is checked as a (species, form) pair; the payload is checked against
/// the species the family declares, because a gate asks whether the species is
/// present, not which form it has.
///
/// # Errors
///
/// Returns [`ConformanceError::DanglingReference`] for the first reference no
/// family declares.
fn check_gate_references(
    dataset: &Dataset,
    species: &BTreeSet<(u16, u16)>,
    species_ids: &BTreeSet<u16>,
    moves: &BTreeSet<u16>,
) -> Result<(), ConformanceError> {
    for record in &dataset.evolution_gates {
        let key = format!(
            "evolution from {} to {}",
            record.from.get(),
            record.to.get()
        );
        require_species(species, &key, record.from.get(), record.from_form.get())?;
        require_species(species, &key, record.to.get(), record.to_form.get())?;
        match &record.method {
            EvolutionMethod::KnowsMove { move_id } => {
                require_move(moves, &key, move_id.get())?;
            }
            EvolutionMethod::PartyPresence { species: required } => {
                require_species_id(species_ids, &key, required.get())?;
            }
            _ => {}
        }
    }
    Ok(())
}

/// Require a candidate key to be present in a declared reference set.
fn require_reference<T: Ord>(
    set: &BTreeSet<T>,
    record: &str,
    kind: &'static str,
    candidate: &T,
    key: impl FnOnce(&T) -> String,
) -> Result<(), ConformanceError> {
    if set.contains(candidate) {
        return Ok(());
    }
    Err(ConformanceError::DanglingReference {
        record: record.to_owned(),
        kind,
        key: key(candidate),
    })
}

/// Require a declared species-and-form pair.
fn require_species(
    species: &BTreeSet<(u16, u16)>,
    record: &str,
    species_id: u16,
    form: u16,
) -> Result<(), ConformanceError> {
    let candidate = (species_id, form);
    require_reference(species, record, "species", &candidate, |(id, form)| {
        species_key(*id, *form)
    })
}

/// Require a declared species id without a form.
fn require_species_id(
    species_ids: &BTreeSet<u16>,
    record: &str,
    candidate: u16,
) -> Result<(), ConformanceError> {
    require_reference(species_ids, record, "species", &candidate, u16::to_string)
}

/// Require a declared area id.
fn require_area(areas: &BTreeSet<u16>, record: &str, area: u16) -> Result<(), ConformanceError> {
    require_reference(areas, record, "area", &area, u16::to_string)
}

/// Require a region declared within the source record's area.
fn require_access_region(
    regions: &BTreeSet<(u16, AccessRegionId)>,
    record: &str,
    area: u16,
    region_id: AccessRegionId,
) -> Result<(), ConformanceError> {
    let candidate = (area, region_id);
    require_reference(
        regions,
        record,
        "access region",
        &candidate,
        |(area, region)| format!("area {area} region {}", region.get()),
    )
}

/// Require a declared move id.
fn require_move(
    moves: &BTreeSet<u16>,
    record: &str,
    candidate: u16,
) -> Result<(), ConformanceError> {
    require_reference(moves, record, "move", &candidate, u16::to_string)
}

/// Every item a record references, and every machine a learnset names, must be
/// declared.
///
/// The `items` family is the range an item reference is checked against, so an
/// item a held-item slot, a placement, a party member, an evolution method or an
/// event prerequisite names is refused here when no record declares it. A
/// machine is checked against `items` and `moves` for its own two references,
/// against its kind for its number, and every learnset's `tms` and `hms` numbers
/// are checked against the machine records of their kind.
///
/// # Errors
///
/// Returns [`ConformanceError::DanglingReference`] for the first reference no
/// record declares, and [`ConformanceError::MachineNumberKind`] for a machine
/// whose number its kind does not admit.
pub(super) fn check_item_and_machine_references(dataset: &Dataset) -> Result<(), ConformanceError> {
    let items: BTreeSet<u16> = dataset
        .items
        .iter()
        .map(|record| record.item.get())
        .collect();
    check_item_references(dataset, &items)?;
    check_machine_references(dataset, &items)?;
    Ok(())
}

/// Check held-item and placement-item references.
///
/// # Errors
/// Returns [`ConformanceError::DanglingReference`] with kind `item` for the
/// first reference no record declares.
fn check_item_references(dataset: &Dataset, items: &BTreeSet<u16>) -> Result<(), ConformanceError> {
    for record in &dataset.species {
        let key = format!(
            "species {} form {}",
            record.species.get(),
            record.form.get()
        );
        for slot in &record.held_items {
            require_reference(items, &key, "item", &slot.item.get(), u16::to_string)?;
        }
    }
    for (index, record) in dataset.item_locations.iter().enumerate() {
        let key = format!("item location record {index} (item {})", record.item.get());
        require_reference(items, &key, "item", &record.item.get(), u16::to_string)?;
        for prerequisite in &record.prerequisites {
            if let Prerequisite::ItemPossession { item } = prerequisite {
                require_reference(items, &key, "item", &item.get(), u16::to_string)?;
            }
        }
    }
    for record in &dataset.trainers {
        let key = format!("trainer {}", record.trainer.get());
        for member in &record.party {
            if let Some(item) = member.held_item.get() {
                require_reference(items, &key, "item", &item.get(), u16::to_string)?;
            }
        }
    }
    for record in &dataset.evolution_gates {
        let key = format!(
            "evolution from {} to {}",
            record.from.get(),
            record.to.get()
        );
        for item in method_items(&record.method) {
            require_reference(items, &key, "item", &item.get(), u16::to_string)?;
        }
    }
    for (index, record) in dataset.event_encounters.iter().enumerate() {
        let key = format!(
            "event encounter record {index} (species {})",
            record.species.get()
        );
        for prerequisite in &record.prerequisites {
            if let Prerequisite::ItemPossession { item } = prerequisite {
                require_reference(items, &key, "item", &item.get(), u16::to_string)?;
            }
        }
    }
    Ok(())
}

/// Every machine's item and move, and every machine a learnset names, must be
/// declared, and a machine's number must be one its kind admits.
///
/// # Errors
///
/// Returns [`ConformanceError::DanglingReference`] for a reference no record
/// declares, and [`ConformanceError::MachineNumberKind`] for a machine whose
/// number its kind does not admit.
fn check_machine_references(
    dataset: &Dataset,
    items: &BTreeSet<u16>,
) -> Result<(), ConformanceError> {
    let moves: BTreeSet<u16> = dataset
        .moves
        .iter()
        .map(|record| record.move_id.get())
        .collect();
    let tms: BTreeSet<u16> = dataset
        .machines
        .iter()
        .filter(|record| record.kind == MachineKind::Tm)
        .map(|record| record.number.get())
        .collect();
    let hms: BTreeSet<u16> = dataset
        .machines
        .iter()
        .filter(|record| record.kind == MachineKind::Hm)
        .map(|record| record.number.get())
        .collect();
    for record in &dataset.machines {
        let key = format!("machine {}", machine_key(record));
        if record.kind == MachineKind::Hm && record.number.get() > HmNumber::MAX {
            return Err(ConformanceError::MachineNumberKind {
                machine: key,
                number: record.number.get(),
                limit: HmNumber::MAX,
            });
        }
        require_reference(items, &key, "item", &record.item.get(), u16::to_string)?;
        require_reference(&moves, &key, "move", &record.move_id.get(), u16::to_string)?;
    }
    for record in &dataset.learnsets {
        let key = format!(
            "learnset {}",
            species_key(record.species.get(), record.form.get())
        );
        for tm in &record.tms {
            require_machine(&tms, &key, "TM", tm.get())?;
        }
        for hm in &record.hms {
            require_machine(&hms, &key, "HM", hm.get())?;
        }
    }
    Ok(())
}

/// Require a machine number to be declared with its TM/HM prefix.
fn require_machine(
    declared: &BTreeSet<u16>,
    record: &str,
    prefix: &'static str,
    number: u16,
) -> Result<(), ConformanceError> {
    require_reference(declared, record, "machine", &number, |number| {
        format!("{prefix}{number:02}")
    })
}

/// The items an evolution method names, if any.
///
/// The four item-carrying variants each hold one `ItemId`; the rest hold a
/// level, a move, a species, a beauty figure or a discriminator.
fn method_items(method: &EvolutionMethod) -> Vec<ItemId> {
    match method {
        EvolutionMethod::UseItem { item }
        | EvolutionMethod::TradeHolding { item }
        | EvolutionMethod::UseItemForSex { item, .. }
        | EvolutionMethod::HeldItemAtTimeOfDay { item, .. } => vec![*item],
        _ => Vec::new(),
    }
}
