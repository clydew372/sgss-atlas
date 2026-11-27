//! Dataset identity and duplicate-key checks.

use std::collections::BTreeSet;

use super::coverage::machine_key;
use super::invariants::time_name;
use crate::error::ConformanceError;
use crate::model::{ConnectionDirection, Dataset, EvolutionGate, EvolutionMethod, SpeciesFact};

/// Reject a repeated record key within any dataset family.
pub(super) fn check_uniqueness(dataset: &Dataset) -> Result<(), ConformanceError> {
    let families: [(&'static str, Vec<String>); 11] = [
        (
            "area",
            dataset
                .areas
                .iter()
                .map(|record| record.area.get().to_string())
                .collect(),
        ),
        ("species", dataset.species.iter().map(species_of).collect()),
        (
            "ability",
            dataset
                .abilities
                .iter()
                .map(|record| record.ability.get().to_string())
                .collect(),
        ),
        (
            "move",
            dataset
                .moves
                .iter()
                .map(|record| record.move_id.get().to_string())
                .collect(),
        ),
        (
            "learnset",
            dataset
                .learnsets
                .iter()
                .map(|record| species_key(record.species.get(), record.form.get()))
                .collect(),
        ),
        (
            "encounter",
            dataset
                .encounters
                .iter()
                .map(|record| record.area.get().to_string())
                .collect(),
        ),
        (
            "Headbutt encounter",
            dataset
                .headbutt_encounters
                .iter()
                .map(|record| record.area.get().to_string())
                .collect(),
        ),
        (
            "evolution gate",
            dataset.evolution_gates.iter().map(evolution_key).collect(),
        ),
        (
            "trainer",
            dataset
                .trainers
                .iter()
                .map(|record| record.trainer.get().to_string())
                .collect(),
        ),
        (
            "item",
            dataset
                .items
                .iter()
                .map(|record| record.item.get().to_string())
                .collect(),
        ),
        (
            "machine",
            dataset.machines.iter().map(machine_key).collect(),
        ),
    ];

    for (kind, keys) in families {
        let mut seen = BTreeSet::new();
        for key in keys {
            if !seen.insert(key.clone()) {
                return Err(ConformanceError::Duplicate { kind, key });
            }
        }
    }
    let mut seen_regions = BTreeSet::new();
    for region in &dataset.access_regions {
        let key = (region.area.get(), region.region_id.get());
        if !seen_regions.insert(key) {
            return Err(ConformanceError::Duplicate {
                kind: "access region",
                key: format!("area {} region {}", key.0, key.1),
            });
        }
    }
    check_encounter_placements(dataset)?;
    check_progression_uniqueness(dataset)
}

/// Reject duplicate placements and non-canonical known region sets.
fn check_encounter_placements(dataset: &Dataset) -> Result<(), ConformanceError> {
    let mut encounter_placements = BTreeSet::new();
    for placement in &dataset.encounter_placements {
        let key = (placement.area.get(), placement.method);
        if !encounter_placements.insert(key) {
            return Err(ConformanceError::Duplicate {
                kind: "encounter placement",
                key: format!("area {} method {:?}", key.0, key.1),
            });
        }
        if let Some(regions) = placement.access_regions.as_ref()
            && (regions.is_empty()
                || regions
                    .windows(2)
                    .any(|pair| matches!(pair, [first, second] if first >= second)))
        {
            return Err(ConformanceError::InvalidEncounterRegions {
                area: key.0,
                method: format!("{:?}", key.1),
            });
        }
    }
    Ok(())
}

/// Reject duplicate progression records within each family.
fn check_progression_uniqueness(dataset: &Dataset) -> Result<(), ConformanceError> {
    let families = [
        (
            "access transition",
            dataset
                .access_transitions
                .iter()
                .map(access_transition_key)
                .collect::<Vec<_>>(),
        ),
        (
            "area connection",
            dataset
                .area_connections
                .iter()
                .map(|record| {
                    format!(
                        "{}:{}:{:?}",
                        record.from_area.get(),
                        record.to_area.get(),
                        record.connection_kind
                    )
                })
                .collect::<Vec<_>>(),
        ),
        (
            "battle occurrence",
            dataset
                .battle_occurrences
                .iter()
                .map(|record| record.occurrence_id.0.clone())
                .collect::<Vec<_>>(),
        ),
        (
            "item acquisition",
            dataset
                .item_acquisitions
                .iter()
                .map(|record| record.occurrence_id.0.clone())
                .collect::<Vec<_>>(),
        ),
        (
            "badge receipt",
            dataset
                .badge_receipts
                .iter()
                .map(|record| record.occurrence_id.0.clone())
                .collect::<Vec<_>>(),
        ),
    ];
    for (kind, keys) in families {
        let mut seen = BTreeSet::new();
        for key in keys {
            if !seen.insert(key.clone()) {
                return Err(ConformanceError::Duplicate { kind, key });
            }
        }
    }
    Ok(())
}

/// Build an order-normalized identity for a region transition.
fn access_transition_key(record: &crate::model::AccessTransition) -> String {
    let from = (record.from_area.get(), record.from_region.get());
    let to = (record.to_area.get(), record.to_region.get());
    let endpoints = if record.direction == ConnectionDirection::BothWays && to < from {
        (to, from)
    } else {
        (from, to)
    };
    format!(
        "{}:{}:{}:{}:{}:{}:{}",
        endpoints.0.0,
        endpoints.0.1,
        endpoints.1.0,
        endpoints.1.1,
        direction_name(record.direction),
        connection_kind_name(record.connection_kind),
        serde_json::to_string(&record.condition)
            .unwrap_or_else(|_| "condition_serialization_error".to_owned())
    )
}

/// Return the serialized direction name used in transition identities.
const fn direction_name(direction: ConnectionDirection) -> &'static str {
    match direction {
        ConnectionDirection::BothWays => "both_ways",
        ConnectionDirection::OneWay => "one_way",
    }
}

/// Return the serialized access-transition kind used in transition identities.
const fn connection_kind_name(kind: crate::model::AccessTransitionKind) -> &'static str {
    use crate::model::AccessTransitionKind;
    match kind {
        AccessTransitionKind::Warp => "warp",
        AccessTransitionKind::MatrixBoundary => "matrix_boundary",
        AccessTransitionKind::SurfWater => "surf_water",
    }
}

/// An evolution gate's key: the pair it connects, under the gate that connects
/// them. Two gates for the same pair with different methods are different
/// facts; the same fact twice is a duplicated record.
pub(super) fn evolution_key(record: &EvolutionGate) -> String {
    format!(
        "{} form {} -> {} form {} by {}",
        record.from.get(),
        record.from_form.get(),
        record.to.get(),
        record.to_form.get(),
        method_key(&record.method)
    )
}

/// A stable name for an evolution method, for a record key.
///
/// Two gates for one pair are different facts only while this name differs, so
/// every variant that can hold the same level or item states its discriminator
/// too.
pub(super) fn method_key(method: &EvolutionMethod) -> String {
    use crate::model::EvolutionMethod;
    match method {
        EvolutionMethod::LevelUp { level } => format!("level {}", level.get()),
        EvolutionMethod::UseItem { item } => format!("use item {}", item.get()),
        EvolutionMethod::TradeHolding { item } => format!("trade holding {}", item.get()),
        EvolutionMethod::Trade {} => "trade".to_owned(),
        EvolutionMethod::Friendship {} => "friendship".to_owned(),
        EvolutionMethod::FriendshipAtTimeOfDay { time_of_day } => {
            format!("friendship {}", time_name(*time_of_day))
        }
        EvolutionMethod::LevelUpForSex { level, sex } => {
            format!("level {} for {sex:?}", level.get())
        }
        EvolutionMethod::UseItemForSex { item, sex } => {
            format!("use item {} for {sex:?}", item.get())
        }
        EvolutionMethod::HeldItemAtTimeOfDay { item, time_of_day } => {
            format!("hold item {} at {}", item.get(), time_name(*time_of_day))
        }
        EvolutionMethod::LevelUpWithStatRelation { level, relation } => {
            format!("level {} with {relation:?}", level.get())
        }
        EvolutionMethod::LevelUpByPersonality { level, test } => {
            format!("level {} by personality {test:?}", level.get())
        }
        EvolutionMethod::LevelUpWithFreePartySlot { level } => {
            format!("level {} with a free party slot", level.get())
        }
        EvolutionMethod::LevelUpWithSpareBall { level } => {
            format!("level {} with a spare ball", level.get())
        }
        EvolutionMethod::BeautyThreshold { beauty } => {
            format!("beauty at or above {}", beauty.get())
        }
        EvolutionMethod::KnowsMove { move_id } => format!("knows move {}", move_id.get()),
        EvolutionMethod::PartyPresence { species } => format!("with species {}", species.get()),
        EvolutionMethod::LevelUpAtSite { site } => format!("level up at {site:?}"),
        EvolutionMethod::Other { detail } => format!("other {detail}"),
    }
}

/// Identify a species fact by both its species id and form.
pub(super) fn species_of(record: &SpeciesFact) -> String {
    species_key(record.species.get(), record.form.get())
}

/// Format a species key so forms remain distinct.
pub(super) fn species_key(species: u16, form: u16) -> String {
    format!("species {species} form {form}")
}
