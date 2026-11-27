//! Reasons a dataset does not conform to the schema, or to a rule the schema's
//! types cannot express.
//!
//! Parse failures carry the document path and the parser's diagnostic. Attester
//! failures identify the violated rule and the relevant record or value when
//! that rule has one; not every parse failure has a record-level path.

use std::io;

/// A quantity's declared range, for reporting a construction failure.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Range {
    /// Smallest value the quantity admits.
    pub min: u64,
    /// Largest value the quantity admits.
    pub max: u64,
}

impl Range {
    /// Inclusive range admitted for this quantity.
    #[must_use]
    pub const fn new(min: u64, max: u64) -> Self {
        Self { min, max }
    }
}

/// Why a dataset was rejected.
#[derive(Debug, thiserror::Error)]
pub enum ConformanceError {
    /// The dataset declares a schema version this crate does not implement.
    #[error("schema version {found} is not supported; this build implements {expected}")]
    SchemaVersion {
        /// Version the dataset declared.
        found: String,
        /// Version this build implements.
        expected: String,
    },

    /// A scalar is outside the range its type admits.
    #[error("{quantity} {value} is outside {range:?}")]
    Range {
        /// Name of the quantity's type.
        quantity: &'static str,
        /// The rejected value.
        value: u64,
        /// The range the type admits.
        range: Range,
    },

    /// A text field that carries a fixed-width identifier is malformed.
    #[error("{quantity} {value:?} is not {expected}")]
    Text {
        /// Name of the quantity's type.
        quantity: &'static str,
        /// The rejected value.
        value: String,
        /// What the type requires.
        expected: &'static str,
    },

    /// The ROM identity fields disagree with the declared hack.
    #[error("hack {hack} cannot have game code {game_code}")]
    GameIdentity {
        /// The declared hack.
        hack: String,
        /// The game code found in the same record.
        game_code: String,
    },

    /// A record's provenance does not cover a field whose value it must explain.
    #[error("{record} has no provenance for field {field}")]
    ProvenanceGap {
        /// The record's key.
        record: String,
        /// The field whose provenance is missing.
        field: &'static str,
    },
    /// A ROM table-set provenance entry has no source records.
    #[error("{record} field {field} has an empty composite source set")]
    EmptyRomTableSet {
        /// The record's key.
        record: String,
        /// The field whose source set is empty.
        field: String,
    },

    /// A ROM source span has no physical bytes or archive path.
    #[error("{record} field {field} must cite a non-empty ROM byte span")]
    InvalidRomTableSpan {
        /// The record's key.
        record: String,
        /// The field whose source span is invalid.
        field: String,
    },
    /// A location, section, guide, or encounter-source relation is inconsistent.
    #[error("{record} violates location identity rule: {reason}")]
    LocationIdentity {
        /// Record or family whose identity relation is invalid.
        record: String,
        /// The invariant that was violated.
        reason: String,
    },
    /// A provenance entry names a field the record does not declare.
    #[error("{record} claims provenance for undeclared field {field:?}")]
    ProvenanceField {
        /// The record's key.
        record: String,
        /// The field name found in the provenance list.
        field: String,
    },

    /// Two records claim the same key.
    #[error("{kind} {key} appears more than once")]
    Duplicate {
        /// The record family.
        kind: &'static str,
        /// The duplicated key.
        key: String,
    },

    /// A record references a value no record in this dataset declares.
    #[error("{record} references {kind} {key}, which no record declares")]
    DanglingReference {
        /// The referring record's key.
        record: String,
        /// The family referenced.
        kind: &'static str,
        /// The missing key.
        key: String,
    },

    /// An event's access region has no sourced physical location.
    #[error("{record} has access region {region_id} but no sourced location")]
    AccessRegionWithoutLocation {
        /// The event record's key.
        record: String,
        /// The region id that cannot be anchored to an area.
        region_id: u32,
    },

    /// A legacy area ledge is declared bidirectional.
    #[error(
        "{record} has connection kind one_way_ledge but direction both_ways; one-way connections must use direction one_way"
    )]
    InvalidAreaConnectionDirection {
        /// The area connection's record key.
        record: String,
    },
    /// An access transition names the same region at both endpoints.
    #[error("{record} is a self-loop: connects region {region_id} in area {area} to itself")]
    AccessTransitionSelfLoop {
        /// The transition's record key.
        record: String,
        /// The area both endpoints share.
        area: u16,
        /// The region id both endpoints share.
        region_id: u32,
    },
    /// A matrix boundary names both endpoints within the same area.
    #[error("{record} has connection kind matrix_boundary but both endpoints are in area {area}")]
    MatrixBoundarySameArea {
        /// The transition's record key.
        record: String,
        /// The area both endpoints share.
        area: u16,
    },
    /// Encounter placement regions must be a non-empty ascending set when known.
    #[error(
        "encounter placement in area {area} for {method} has empty, duplicate, or unsorted regions"
    )]
    InvalidEncounterRegions {
        /// Area whose region set is invalid.
        area: u16,
        /// Encounter method with the invalid region set.
        method: String,
    },
    /// An encounter table method has no placement record.
    #[error("encounter area {area} method {method} has no placement")]
    MissingEncounterPlacement {
        /// Encounter area whose method is missing a placement.
        area: u16,
        /// Method with no placement.
        method: String,
    },
    /// A placement has no corresponding encounter table method.
    #[error("encounter placement in area {area} for {method} has no matching encounter slots")]
    UnexpectedEncounterPlacement {
        /// Area whose placement has no encounter slots.
        area: u16,
        /// Encounter method with no slots.
        method: String,
    },

    /// A Headbutt area's group tables or source slots do not match their ROM shape.
    #[error("Headbutt encounter area {area} violates table rule: {reason}")]
    HeadbuttTable {
        /// Zone whose Headbutt tables are invalid.
        area: u16,
        /// The first violated relationship.
        reason: &'static str,
    },
    /// A declared map area has no Headbutt count record.
    #[error("area {area} has no Headbutt encounter record")]
    MissingHeadbuttArea {
        /// Area without an explicit Headbutt source count.
        area: u16,
    },
    /// A Headbutt field's source does not match its ROM bytes.
    #[error("Headbutt encounter area {area} field {field} does not cite its exact ROM source")]
    HeadbuttProvenance {
        /// Area whose source coordinates are invalid.
        area: u16,
        /// Field whose provenance is invalid.
        field: &'static str,
    },
    /// A published special-tree description is not joined to its pinned article and map.
    #[error("Headbutt encounter area {area} has invalid special-tree location evidence: {reason}")]
    HeadbuttLocationEvidence {
        /// Zone whose article-to-map evidence is invalid.
        area: u16,
        /// The failed relationship.
        reason: &'static str,
    },
    /// An access graph or assigned placement-region fact cites a non-ROM origin.
    #[error("{record} field {field} must be sourced from ROM bytes")]
    NonRomAccessProvenance {
        /// The record with the unsupported origin.
        record: String,
        /// The field group whose origin is not ROM-backed.
        field: String,
    },
    /// A machine's number is above what its kind admits.
    #[error("{machine} states number {number}, above the {limit} the game ships for that kind")]
    MachineNumberKind {
        /// The machine's key.
        machine: String,
        /// The number it states.
        number: u16,
        /// The largest number its kind admits.
        limit: u16,
    },

    /// A species declares the same type twice.
    #[error("{record} declares {type_name} as both of its types")]
    SameType {
        /// The record's key.
        record: String,
        /// The type declared twice.
        type_name: String,
    },

    /// A record's end is before its start.
    #[error("{path}: minimum {min} exceeds maximum {max}")]
    InvertedRange {
        /// JSON-pointer-like path to the record.
        path: String,
        /// The smaller bound.
        min: u64,
        /// The larger bound, which is below `min`.
        max: u64,
    },

    /// Encounter rates within one slot group sum above the whole.
    #[error("{path}: slot rates sum to {total_bp} basis points, above 10000")]
    RateSumOverflow {
        /// Path to the slot group.
        path: String,
        /// The sum, which cannot be exact in the data because it exceeds the total.
        total_bp: u64,
    },

    /// Learnset entries are not ordered by the level they are learned at.
    #[error("{path}: learnset entry {index} at level {level} follows level {previous}")]
    LearnsetOrder {
        /// Path to the learnset.
        path: String,
        /// Index of the out-of-order entry.
        index: usize,
        /// The level it declares.
        level: u16,
        /// The level of the entry before it.
        previous: u16,
    },

    /// A consumer's expected input domain is not spanned by the produced schema.
    #[error("consumer {consumer} requires {fact}: {detail}")]
    ConsumerSpan {
        /// The consumer repository.
        consumer: String,
        /// The fact it requires.
        fact: String,
        /// What does not line up.
        detail: String,
    },

    /// A trainer's nullable payout value and absence reason disagree.
    #[error("trainer {trainer} must publish exactly one of prize_money or its absence reason")]
    TrainerPrizeMoneyAbsence {
        /// Trainer id whose payout representation is inconsistent.
        trainer: u16,
    },

    /// A trainer's payout absence reason does not match its class or party.
    #[error(
        "trainer {trainer} has a prize-money absence reason inconsistent with its class id or party"
    )]
    TrainerPrizeMoneyAbsenceReason {
        /// Trainer id whose payout absence reason is invalid.
        trainer: u16,
    },

    /// A trainer award violates the level-scaled payout arithmetic.
    #[error("trainer {trainer} has prize money incompatible with its last declared party level")]
    TrainerPrizeMoneyCalculation {
        /// Trainer id whose payout is outside the possible image calculation.
        trainer: u16,
    },

    /// A trainer's class id does not cite its properties-record byte.
    #[error("trainer {trainer} has invalid class_id provenance")]
    TrainerClassIdProvenance {
        /// Trainer id whose class-id source span is invalid.
        trainer: u16,
    },

    /// A trainer payout does not cite its class row and runtime source inputs.
    #[error("trainer {trainer} has invalid prize-money provenance")]
    TrainerPrizeMoneyProvenance {
        /// Trainer id whose payout source spans are invalid.
        trainer: u16,
    },

    /// The committed schema differs from the one this build generates.
    #[error("committed schema {path} does not match the generated schema: {detail}")]
    SchemaDrift {
        /// Path to the committed schema.
        path: String,
        /// How the two differ.
        detail: String,
    },

    /// A file the attester needs could not be read.
    #[error("cannot read {path}: {source}")]
    Io {
        /// Path that could not be read.
        path: String,
        /// The underlying failure.
        source: io::Error,
    },

    /// A document does not conform to the schema's types.
    #[error("{path} does not conform to the schema: {source}")]
    Type {
        /// Path of the offending document.
        path: String,
        /// The parser's report, naming the value and its position.
        source: serde_json::Error,
    },

    /// JSON that should have been well formed was not.
    #[error("{path} is not valid JSON: {source}")]
    Json {
        /// Path of the malformed document.
        path: String,
        /// The parser's report, which names the position.
        source: serde_json::Error,
    },

    /// The command line could not be understood.
    #[error("{0}")]
    Usage(String),
}
