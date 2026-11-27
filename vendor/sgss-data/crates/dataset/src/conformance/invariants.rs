//! Invariants that belong to one dataset family.

use std::collections::BTreeSet;

use crate::error::ConformanceError;
use crate::model::{Dataset, TrainerRoster, TypePair};
use crate::provenance::{Origin, RomSpan, field_origin};
use crate::scalars::{EncounterMethod, HeadbuttGroup, Level, TimeOfDay, TypeId};

use super::WHOLE_BP;
use super::uniqueness::species_key;
use super::uniqueness::species_of;

/// Legacy area ledges cannot be declared bidirectional.
pub(super) fn check_one_way_connection_directions(
    dataset: &Dataset,
) -> Result<(), ConformanceError> {
    use crate::model::{AreaConnectionKind, ConnectionDirection};
    for connection in &dataset.area_connections {
        if connection.direction == ConnectionDirection::BothWays
            && connection.connection_kind == AreaConnectionKind::OneWayLedge
        {
            return Err(ConformanceError::InvalidAreaConnectionDirection {
                record: format!(
                    "area connection from {} to {}",
                    connection.from_area.get(),
                    connection.to_area.get()
                ),
            });
        }
    }
    Ok(())
}

/// An access transition must connect two distinct regions, and a matrix
/// boundary must connect two different areas.
///
/// A self-loop publishes a region as its own destination, which a consumer
/// cannot distinguish from missing connectivity; the within-region adjacency is
/// already implied by region membership. A same-area `matrix_boundary` would
/// duplicate the within-area walk connectivity that the producer collapses into
/// one region. Referenced regions are resolved before this rule so that a
/// dangling endpoint keeps its `DanglingReference` diagnostic.
pub(super) fn check_access_transition_endpoints(dataset: &Dataset) -> Result<(), ConformanceError> {
    use crate::model::AccessTransitionKind;
    for transition in &dataset.access_transitions {
        let record = format!(
            "access transition ({}:{}) to ({}:{})",
            transition.from_area.get(),
            transition.from_region.get(),
            transition.to_area.get(),
            transition.to_region.get()
        );
        if transition.from_area == transition.to_area
            && transition.from_region == transition.to_region
        {
            return Err(ConformanceError::AccessTransitionSelfLoop {
                record,
                area: transition.from_area.get(),
                region_id: transition.from_region.get(),
            });
        }
        if transition.connection_kind == AccessTransitionKind::MatrixBoundary
            && transition.from_area == transition.to_area
        {
            return Err(ConformanceError::MatrixBoundarySameArea {
                record,
                area: transition.from_area.get(),
            });
        }
    }
    Ok(())
}

/// A species' two types must differ.
pub(super) fn check_types(dataset: &Dataset) -> Result<(), ConformanceError> {
    for record in &dataset.species {
        let TypePair { primary, secondary } = record.types;
        if secondary.get() == Some(primary) {
            return Err(ConformanceError::SameType {
                record: species_of(record),
                type_name: type_name(primary).to_owned(),
            });
        }
    }
    Ok(())
}

/// Render a type id using the vocabulary in conformance errors.
const fn type_name(value: TypeId) -> &'static str {
    use TypeId::{
        Bug, Dark, Dragon, Electric, Fighting, Fire, Flying, Ghost, Grass, Ground, Ice, Normal,
        Poison, Psychic, Rock, Steel, Unknown, Water,
    };
    match value {
        Normal => "normal",
        Fighting => "fighting",
        Flying => "flying",
        Poison => "poison",
        Ground => "ground",
        Rock => "rock",
        Bug => "bug",
        Ghost => "ghost",
        Steel => "steel",
        Unknown => "unknown",
        Fire => "fire",
        Water => "water",
        Grass => "grass",
        Electric => "electric",
        Psychic => "psychic",
        Ice => "ice",
        Dragon => "dragon",
        Dark => "dark",
    }
}

/// A level-up learnset must not go backwards.
pub(super) fn check_learnset_orders(dataset: &Dataset) -> Result<(), ConformanceError> {
    for record in &dataset.learnsets {
        let mut previous: Option<Level> = None;
        for (index, entry) in record.level_up.iter().enumerate() {
            if let Some(last) = previous
                && entry.level < last
            {
                return Err(ConformanceError::LearnsetOrder {
                    path: species_key(record.species.get(), record.form.get()),
                    index,
                    level: entry.level.get(),
                    previous: last.get(),
                });
            }
            previous = Some(entry.level);
        }
    }
    Ok(())
}

/// Slot level floors, slot rates, and encounter-area membership.
pub(super) fn check_slots(dataset: &Dataset) -> Result<(), ConformanceError> {
    for record in &dataset.encounters {
        for slot in &record.slots {
            if slot.min_level > slot.max_level {
                return Err(ConformanceError::InvertedRange {
                    path: format!(
                        "encounter area {} slot {}",
                        record.area.get(),
                        slot.slot.get()
                    ),
                    min: u64::from(slot.min_level.get()),
                    max: u64::from(slot.max_level.get()),
                });
            }
        }
        let mut identities: BTreeSet<(u16, &'static str, &'static str)> = BTreeSet::new();
        for slot in &record.slots {
            let identity = (
                slot.slot.get(),
                method_name(slot.method),
                time_name(slot.time_of_day),
            );
            if !identities.insert(identity) {
                return Err(ConformanceError::Duplicate {
                    kind: "encounter slot",
                    key: format!(
                        "area {} slot {} {} {}",
                        record.area.get(),
                        slot.slot.get(),
                        method_name(slot.method),
                        time_name(slot.time_of_day)
                    ),
                });
            }
        }
        let mut groups: Vec<(&'static str, &'static str, u64)> = Vec::new();
        for slot in &record.slots {
            let method = method_name(slot.method);
            let time = time_name(slot.time_of_day);
            let rate = u64::from(slot.rate_bp.get());
            match groups
                .iter_mut()
                .find(|(candidate_method, candidate_time, _)| {
                    *candidate_method == method && *candidate_time == time
                }) {
                Some(group) => group.2 = group.2.saturating_add(rate),
                None => groups.push((method, time, rate)),
            }
        }
        for (method, time, total) in groups {
            if total > u64::from(WHOLE_BP) {
                return Err(ConformanceError::RateSumOverflow {
                    path: format!("encounter area {} {method} {time}", record.area.get()),
                    total_bp: total,
                });
            }
        }
    }
    Ok(())
}

/// Headbutt table groups and slot shares must preserve the ROM's selectable tables.
pub(super) fn check_headbutt_tables(dataset: &Dataset) -> Result<(), ConformanceError> {
    for record in &dataset.headbutt_encounters {
        let has_normal_trees = record.normal_tree_count.get() > 0;
        let has_special_trees = record.special_tree_count.get() > 0;
        let expected_groups = match (has_normal_trees, has_special_trees) {
            (false, false) => 0,
            (true, false) => 2,
            (false, true) => 1,
            (true, true) => 3,
        };
        if record.groups.len() != expected_groups {
            return Err(ConformanceError::HeadbuttTable {
                area: record.area.get(),
                reason: "group tables do not match the area's normal and special tree counts",
            });
        }
        let applicable_groups = [HeadbuttGroup::A, HeadbuttGroup::B, HeadbuttGroup::C]
            .into_iter()
            .filter(|group| match group {
                HeadbuttGroup::A | HeadbuttGroup::B => has_normal_trees,
                HeadbuttGroup::C => has_special_trees,
            });
        for (table, group) in record.groups.iter().zip(applicable_groups) {
            if table.group != group {
                return Err(ConformanceError::HeadbuttTable {
                    area: record.area.get(),
                    reason: "group tables are not in A/B/C order",
                });
            }
            if table.slots.len() != 6 {
                return Err(ConformanceError::HeadbuttTable {
                    area: record.area.get(),
                    reason: "each applicable group table must contain all six source slots",
                });
            }
            let mut previous = None;
            for slot in &table.slots {
                let rate = headbutt_share(slot.slot.get());
                if previous.is_some_and(|prior| prior >= slot.slot)
                    || rate != Some(slot.rate_bp.get())
                {
                    return Err(ConformanceError::HeadbuttTable {
                        area: record.area.get(),
                        reason: "slots must be unique, ascending, and use the game's fixed shares",
                    });
                }
                if slot.min_level > slot.max_level {
                    return Err(ConformanceError::InvertedRange {
                        path: format!(
                            "Headbutt encounter area {} group {:?} slot {}",
                            record.area.get(),
                            table.group,
                            slot.slot.get()
                        ),
                        min: u64::from(slot.min_level.get()),
                        max: u64::from(slot.max_level.get()),
                    });
                }
                previous = Some(slot.slot);
            }
        }
    }
    Ok(())
}

/// The share the game assigns to a six-slot Headbutt table position.
const fn headbutt_share(slot: u8) -> Option<u16> {
    match slot {
        0 => Some(5000),
        1 | 2 => Some(1500),
        3 => Some(1000),
        4 | 5 => Some(500),
        _ => None,
    }
}

/// Render an encounter method using its serialized vocabulary.
const fn method_name(method: EncounterMethod) -> &'static str {
    match method {
        EncounterMethod::Grass => "grass",
        EncounterMethod::Cave => "cave",
        EncounterMethod::Building => "building",
        EncounterMethod::Surf => "surf",
        EncounterMethod::RockSmash => "rock_smash",
        EncounterMethod::OldRod => "old_rod",
        EncounterMethod::GoodRod => "good_rod",
        EncounterMethod::SuperRod => "super_rod",
        EncounterMethod::Swarm => "swarm",
        EncounterMethod::SurfSwarm => "surf_swarm",
        EncounterMethod::NightFishing => "night_fishing",
        EncounterMethod::MeridianSound => "meridian_sound",
        EncounterMethod::PastoralSound => "pastoral_sound",
    }
}

/// Return a time-of-day's serialized name.
pub(super) const fn time_name(time: TimeOfDay) -> &'static str {
    match time {
        TimeOfDay::Morning => "morning",
        TimeOfDay::Day => "day",
        TimeOfDay::Night => "night",
        TimeOfDay::All => "all",
    }
}

/// Every trainer publishes a nominal award or a named absence, grounded in
/// its class row and the source inputs used by the game calculation.
pub(super) fn check_trainer_prize_money(dataset: &Dataset) -> Result<(), ConformanceError> {
    for trainer in &dataset.trainers {
        check_trainer_prize_money_absence(trainer)?;
        if trainer.prize_money.get().is_some() && !has_plausible_trainer_prize_money(trainer) {
            return Err(ConformanceError::TrainerPrizeMoneyCalculation {
                trainer: trainer.trainer.get(),
            });
        }
        if !has_class_id_origin(trainer) {
            return Err(ConformanceError::TrainerClassIdProvenance {
                trainer: trainer.trainer.get(),
            });
        }
        if !has_trainer_prize_money_provenance(trainer) {
            return Err(ConformanceError::TrainerPrizeMoneyProvenance {
                trainer: trainer.trainer.get(),
            });
        }
    }
    Ok(())
}

/// Enforce exactly one payout result and the absence reason's precondition.
fn check_trainer_prize_money_absence(trainer: &TrainerRoster) -> Result<(), ConformanceError> {
    let has_value = trainer.prize_money.get().is_some();
    let class = trainer.class_id.get();
    let valid_absence = match (has_value, trainer.prize_money_absence.get()) {
        (false, None) | (true, Some(_)) => {
            return Err(ConformanceError::TrainerPrizeMoneyAbsence {
                trainer: trainer.trainer.get(),
            });
        }
        (true, None) => class < 129 && !trainer.party.is_empty(),
        (false, Some(crate::model::TrainerPrizeMoneyAbsence::ClassNotInPayoutTable)) => {
            class >= 129
        }
        (false, Some(crate::model::TrainerPrizeMoneyAbsence::EmptyParty)) => {
            class < 129 && trainer.party.is_empty()
        }
    };
    if valid_absence {
        Ok(())
    } else {
        Err(ConformanceError::TrainerPrizeMoneyAbsenceReason {
            trainer: trainer.trainer.get(),
        })
    }
}

/// Reject awards impossible for any class gold or battle multiplier.
fn has_plausible_trainer_prize_money(trainer: &TrainerRoster) -> bool {
    let Some(amount) = trainer.prize_money.get() else {
        return true;
    };
    let Some(last_member) = trainer.party.last() else {
        return false;
    };
    let level = u32::from(last_member.level.get());
    let Some(minimum_multiple) = level.checked_mul(4) else {
        return false;
    };
    let Some(maximum) = level
        .checked_mul(8)
        .and_then(|value| value.checked_mul(u32::from(u16::MAX)))
    else {
        return false;
    };
    let value = amount.get();
    if value.checked_rem(minimum_multiple) != Some(0) || value > maximum {
        return false;
    }
    let Some(gold_times_multiplier) = value.checked_div(minimum_multiple) else {
        return false;
    };
    u16::try_from(gold_times_multiplier).is_ok() || gold_times_multiplier.checked_rem(2) == Some(0)
}
/// Require the published class id to cite its properties-record byte.
fn has_class_id_origin(trainer: &TrainerRoster) -> bool {
    field_origin(&trainer.provenance, "class_id").and_then(Origin::rom_table_span)
        == Some(RomSpan::new(
            "a/0/5/5",
            u32::from(trainer.trainer.get()),
            1,
            1,
        ))
}

/// Check that every payout input has its required source span.
fn has_trainer_prize_money_provenance(trainer: &TrainerRoster) -> bool {
    let Some(sources) =
        field_origin(&trainer.provenance, "prize_money").and_then(Origin::rom_table_sources)
    else {
        return false;
    };
    let trainer_id = u32::from(trainer.trainer.get());
    let class = trainer.class_id.get();
    let has_span = |span: RomSpan<'_>| sources.iter().any(|source| source.span() == span);
    let has_class_byte = has_span(RomSpan::new("a/0/5/5", trainer_id, 1, 1));
    let has_fight_type = has_span(RomSpan::new("a/0/5/5", trainer_id, 16, 4));
    let has_party_input = if trainer.party.is_empty() {
        has_span(RomSpan::new("a/0/5/5", trainer_id, 3, 1))
    } else {
        last_party_level_span(trainer, trainer_id).is_some_and(|(offset, length)| {
            has_span(RomSpan::new("a/0/5/6", trainer_id, offset, length))
        })
    };
    let has_payout_row = sources.iter().any(|source| {
        source.path == "overlay"
            && source.member == 12
            && if class < 129 {
                (0x34c04..0x34e08).contains(&source.offset)
                    && source
                        .offset
                        .checked_sub(0x34c04)
                        .and_then(|delta| delta.checked_rem(4))
                        == Some(0)
                    && source.length == 4
            } else {
                source.offset == 0x34c04 && source.length == 516
            }
    });
    sources.len() == 4 && has_class_byte && has_fight_type && has_party_input && has_payout_row
}

/// Derive the final declared member's level halfword from the party evidence.
fn last_party_level_span(trainer: &TrainerRoster, trainer_id: u32) -> Option<(u32, u32)> {
    let count = u32::try_from(trainer.party.len()).ok()?;
    let party = field_origin(&trainer.provenance, "party").and_then(Origin::rom_table_span)?;
    if party.path != "a/0/5/6" || party.member != trainer_id || party.offset != 0 {
        return None;
    }
    let party_length = party.length;
    if party_length.checked_rem(count)? != 0 {
        return None;
    }
    let width = party_length.checked_div(count)?;
    let last_index = count.checked_sub(1)?;
    let offset = last_index.checked_mul(width)?.checked_add(2)?;
    if !matches!(width, 8 | 10 | 16 | 18) {
        return None;
    }
    Some((offset, 2))
}
