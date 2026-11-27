//! The SGSS dataset schema, the conformance attester, and the CLI that runs
//! them.
//!
//! This crate owns the versioned JSON Schema, generated from the types in
//! [`model`]. Two repositories ingest datasets that conform to it — one builds
//! species dossiers, one builds a map browser — and neither deploys in lockstep
//! with this one, which is why a field is added and never retracted in place.
//!
//! Three boundaries are worth stating up front:
//!
//! * **Facts, not judgments.** No viability, tier, score, ranking, recommended
//!   set, count, or ordering guarantee is representable here. A consumer that
//!   received one would stop reasoning for itself.
//! * **Absence is a value.** A fact that is genuinely absent is a `null`, and a
//!   missing key is a conformance failure. Zero and absent are different facts
//!   and the schema stores them differently.
//! * **Provenance is total.** Every record carries the origin of each field
//!   group, and [`conformance::attest`] rejects a record whose coverage has a
//!   gap or a name the record does not declare.

pub mod cli;
pub mod conformance;
pub mod contract;
pub mod error;
pub mod fixtures;
pub mod model;
pub mod provenance;
pub mod scalars;
pub mod schema;
