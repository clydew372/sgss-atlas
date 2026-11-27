//! Stable human-readable labels for conformance diagnostics.

use crate::model::{
    AbilityFact, AccessTransition, AreaConnection, AreaRecord, BadgeReceipt, BattleOccurrence,
    EncounterArea, EncounterPlacement, EventEncounter, EvolutionGate, ItemAcquisition, ItemFact,
    ItemLocation, Learnset, MachineFact, MoveFact, TrainerRoster,
};

use super::coverage::machine_key;
use super::uniqueness::{evolution_key, species_of};

/// Name an area record in an attestation diagnostic.
pub(super) fn area_record(record: &AreaRecord) -> String {
    format!("area {}", record.area.get())
}

/// Name an access transition by both region endpoints.
pub(super) fn access_transition(record: &AccessTransition) -> String {
    format!(
        "access transition ({}:{}) to ({}:{})",
        record.from_area.get(),
        record.from_region.get(),
        record.to_area.get(),
        record.to_region.get()
    )
}

/// Name a species fact by species and form.
pub(super) fn species_fact(record: &crate::model::SpeciesFact) -> String {
    species_of(record)
}

/// Name an ability fact by ability id.
pub(super) fn ability_fact(record: &AbilityFact) -> String {
    format!("ability {}", record.ability.get())
}

/// Name a move fact by move id.
pub(super) fn move_fact(record: &MoveFact) -> String {
    format!("move {}", record.move_id.get())
}

/// Name a learnset by its species and form.
pub(super) fn learnset(record: &Learnset) -> String {
    format!(
        "learnset {}",
        super::uniqueness::species_key(record.species.get(), record.form.get())
    )
}

/// Name an encounter table by area.
pub(super) fn encounter_area(record: &EncounterArea) -> String {
    format!("encounter area {}", record.area.get())
}

/// Name an encounter placement by area and method.
pub(super) fn encounter_placement(record: &EncounterPlacement) -> String {
    format!(
        "encounter placement in area {} for {:?}",
        record.area.get(),
        record.method
    )
}

/// Name an evolution gate by its identity.
pub(super) fn evolution_gate(record: &EvolutionGate) -> String {
    format!("evolution gate {}", evolution_key(record))
}

/// Name an item-location fact by item and area.
pub(super) fn item_location_fact(record: &ItemLocation) -> String {
    format!(
        "item {} location in area {}",
        record.item.get(),
        record.area.get()
    )
}
/// Name an item-location reference by record position and item.
pub(super) fn item_location(record: &ItemLocation, index: usize) -> String {
    format!("item location record {index} (item {})", record.item.get())
}

/// Name a trainer roster by trainer id.
pub(super) fn trainer_roster(record: &TrainerRoster) -> String {
    format!("trainer {}", record.trainer.get())
}

/// Name an event encounter reference by record position and species.
pub(super) fn event_encounter(record: &EventEncounter, index: usize) -> String {
    format!(
        "event encounter record {index} (species {})",
        record.species.get()
    )
}
/// Name an event encounter fact by species and level.
pub(super) fn event_encounter_fact(record: &EventEncounter) -> String {
    format!(
        "event encounter for species {} at level {}",
        record.species.get(),
        record.level.get()
    )
}

/// Name an item fact by item id.
pub(super) fn item_fact(record: &ItemFact) -> String {
    format!("item {}", record.item.get())
}

/// Name a machine fact by kind and number.
pub(super) fn machine_fact(record: &MachineFact) -> String {
    format!("machine {}", machine_key(record))
}

/// Name an area connection by its directed endpoints.
pub(super) fn area_connection(record: &AreaConnection) -> String {
    format!(
        "connection {} to {}",
        record.from_area.get(),
        record.to_area.get()
    )
}

/// Name a battle occurrence by stable identity.
pub(super) fn battle_occurrence(record: &BattleOccurrence) -> String {
    format!("battle occurrence {}", record.occurrence_id.0)
}

/// Name a badge receipt by stable identity.
pub(super) fn badge_receipt(record: &BadgeReceipt) -> String {
    format!("badge receipt {}", record.occurrence_id.0)
}

/// Name an item acquisition by stable identity.
pub(super) fn item_acquisition(record: &ItemAcquisition) -> String {
    format!("item acquisition {}", record.occurrence_id.0)
}
