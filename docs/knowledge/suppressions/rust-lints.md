---
type: Suppression Record
title: Rust Lint Suppressions
description: Every allowance in the Rust lint configuration and in source, with the reason it is justified.
tags: [suppression, rust, lint]
status: draft
reason: Each expectation names individual lints and justified locations. Rows group repeated parent-only visibility expectations; they do not permit a blanket source-level allowance.
generated: { by: oh-my-pi/openai-codex-gpt-6.1-sol, at: 2026-10-12T00:00:00Z }
sources:
  - id: lint-config
    resource: ../../../Cargo.toml
    title: Workspace lint levels and allowances
  - id: area
    resource: ../../../crates/api/src/area.rs
    title: Area handler visibility and disposable-schema regression expectations
  - id: location
    resource: ../../../crates/api/src/area/location.rs
    title: Location query, response, and handler visibility expectations
  - id: projection
    resource: ../../../crates/api/src/area/projection.rs
    title: Parent-visible response projection
  - id: errors
    resource: ../../../crates/api/src/error.rs
    title: Parent-visible API errors and fallback
  - id: benchmark
    resource: ../../../crates/bench/benches/encode.rs
    title: Benchmark receipt output expectations
---

# Lint-table allowances

| Lint | Scope | Reason |
| --- | --- | --- |
| `clippy::multiple_crate_versions` | Workspace, `Cargo.toml` | The dependency graph resolves two `syn` major versions through derive macros. Duplicate transitive versions are not actionable in this repository, and disabling the whole `cargo` group to silence one lint would be worse. |

# Source-level expectations

| Expectation | Location | Reason |
| --- | --- | --- |
| `clippy::print_stdout`, `clippy::print_stderr` | `crates/bench/benches/encode.rs` | A benchmark harness reports its receipt and its failures on the standard streams; production code is still banned from printing. |
| `clippy::redundant_pub_crate` | `crates/api/src/area.rs`: query/response types and handlers; `crates/api/src/area/location.rs`: query/response types and handlers; `crates/api/src/area/projection.rs`: response projection; `crates/api/src/error.rs`: error type and API fallback | These items are exposed to their parent within the API binary, not publicly reachable from a library; each expectation carries the parent-only visibility reason. |
| `clippy::too_many_lines` | `crates/api/src/area.rs`: disposable-schema regression test | One regression proves import replacement, read states, identity switching, and rollback together against an isolated schema. |

# Rules

* Every suppression is one lint in one place, and carries an inline reason.
* A blanket `#[allow]` is a gate failure: `clippy::allow_attributes` forces
  `#[expect]`, which self-invalidates once the suppressed condition disappears.
* Lowering a tool's level, or removing a lint family from the workspace table,
  requires a recorded reason here and a review; it is never the fix for a
  failing build.
* Pre-existing violations of a newly enabled lint are handled by a shrink-only
  baseline, never by lowering the level.

# Baseline state

The Rust workspace is currently at zero violations with no baseline file: the
strictness floor was configured before any code was written, so no grandfather
clause exists. A baseline file may only be introduced for code that predates a
newly enabled lint, and may only shrink.

# Testability

Workspace lints compile under `cargo clippy --workspace --all-targets
--all-features`. The suppression rule is edit-time guidance, not a gate that
parses this ledger or proves every suppression has a matching row; reviewers
compare changed suppressions with this record.
