//! The conformance attester: the deterministic no-model check a consumer can
//! point at before it reads a value.
//!
//! Two layers exist on purpose. The types in [`crate::model`] make an
//! out-of-range value unrepresentable, so parsing rejects it. This module
//! rejects what a type cannot express: a record whose provenance does not cover
//! the fields it claims, a key that appears twice, a slot rate exceeding the
//! whole it is part of, a learnset out of level order, a reference to a record
//! no family declares, and a record that contradicts itself.
//!
//! The report is a receipt: counts of what was read, not claims about the game.

use crate::error::ConformanceError;
use crate::model::{Dataset, GameIdentity, SchemaVersion};

/// Provenance coverage and attestation receipt accounting.
mod coverage;
/// Invariants belonging to one dataset family.
mod invariants;
/// Stable human-readable labels used in conformance diagnostics.
mod labels;
/// Canonical location, guide-binding, and encounter-presence invariants.
mod location_identity;
/// Cross-family reference checks.
mod references;
/// Dataset identity and duplicate-key checks.
mod uniqueness;

/// The largest sum a group of slots can carry: the whole, in basis points.
pub const WHOLE_BP: u16 = 10_000;

/// What an attestation observed, reported as a receipt.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub struct Report {
    /// Number of dataset records checked across every family.
    pub records: usize,
    /// Number of provenance entries checked across the dataset.
    pub provenance_entries: usize,
    /// Number of entries attributed to the standard-data fallback.
    pub fallbacks: usize,
}

/// Check a dataset against every rule the types cannot carry.
///
/// # Errors
///
/// Returns the first violation found, naming the record and the rule.
pub fn attest(dataset: &Dataset) -> Result<Report, ConformanceError> {
    check_version(dataset)?;
    check_game(&dataset.game)?;
    let report = coverage::check_coverage(dataset)?;
    uniqueness::check_uniqueness(dataset)?;
    location_identity::check(dataset)?;
    coverage::check_headbutt_location_origins(dataset)?;
    invariants::check_one_way_connection_directions(dataset)?;
    invariants::check_types(dataset)?;
    invariants::check_learnset_orders(dataset)?;
    invariants::check_slots(dataset)?;
    invariants::check_headbutt_tables(dataset)?;
    references::check_references(dataset)?;
    invariants::check_trainer_prize_money(dataset)?;
    references::check_item_and_machine_references(dataset)?;
    coverage::check_placement_region_origins(dataset)?;
    // Endpoint identity presupposes that both endpoint regions exist, so this
    // rule runs after reference resolution and keeps dangling-endpoint
    // diagnostics unchanged.
    invariants::check_access_transition_endpoints(dataset)?;
    Ok(report)
}

/// The dataset must declare a version this build implements.
fn check_version(dataset: &Dataset) -> Result<(), ConformanceError> {
    let supported = SchemaVersion::SUPPORTED;
    if supported.accepts(dataset.schema_version) {
        return Ok(());
    }
    Err(ConformanceError::SchemaVersion {
        found: dataset.schema_version.to_string(),
        expected: supported.to_string(),
    })
}

/// The declared hack and the ROM's game code must agree.
fn check_game(game: &GameIdentity) -> Result<(), ConformanceError> {
    if game
        .game_code
        .as_str()
        .starts_with(game.hack.game_code_prefix())
    {
        return Ok(());
    }
    Err(ConformanceError::GameIdentity {
        hack: game.hack.as_str().to_owned(),
        game_code: game.game_code.as_str().to_owned(),
    })
}
