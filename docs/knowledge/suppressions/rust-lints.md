---
type: Suppression Record
title: Rust Lint Suppressions
description: Every allowance in the Rust lint configuration and in source, with the reason it is justified.
tags: [suppression, rust, lint]
status: draft
reason: Each entry below suppresses exactly one lint in exactly one place, because the alternative is either unfixable or worse than the lint it silences. No rule family is disabled project-wide.
generated: { by: oh-my-pi/openai-codex-gpt-6-luna, at: 2026-10-12T00:00:00Z }
---

# Lint-table allowances

| Lint | Scope | Reason |
| --- | --- | --- |
| `clippy::multiple_crate_versions` | Workspace, `Cargo.toml` | The dependency graph resolves two `syn` major versions through derive macros. Duplicate transitive versions are not actionable in this repository, and disabling the whole `cargo` group to silence one lint would be worse. |

# Source-level expectations

| Expectation | Location | Reason |
| --- | --- | --- |
| `clippy::print_stdout`, `clippy::print_stderr` | `crates/bench/benches/encode.rs` | A benchmark harness reports its receipt and its failures on the standard streams; production code is still banned from printing. |
| `clippy::redundant_pub_crate` | `crates/api/src/area.rs` (`location` module declaration) | The crate root must name the child module's handlers; `pub` is rejected by `unreachable_pub`. |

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
