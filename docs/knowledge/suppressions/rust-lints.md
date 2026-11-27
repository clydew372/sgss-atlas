---
type: Suppression Record
title: Rust Lint Suppressions
description: Every allowance in the Rust lint configuration and in source, with the reason it is justified.
tags: [suppression, rust, lint]
status: draft
reason: Each expectation names individual lints and justified locations; none permits a blanket source-level allowance.
generated: { by: oh-my-pi/openai-codex-gpt-6.1-sol, at: 2026-10-12T00:00:00Z }
sources:
  - id: lint-config
    resource: ../../../Cargo.toml
    title: Workspace lint levels and allowances
  - id: area
    resource: ../../../crates/api/src/area.rs
    title: Area handler error mapping and disposable-schema regression expectations
---

# Lint-table allowances

The table is the Pragmatic Rust Guidelines M-STATIC-VERIFICATION set; CI runs
clippy with `-D warnings`. Departures from that set:

| Lint | Scope | Reason |
| --- | --- | --- |
| `clippy::literal_string_with_formatting_args` | Workspace, `Cargo.toml` | Allowed by the guideline table itself: structured log message templates contain braces. |
| `clippy::multiple_crate_versions` | Workspace, `Cargo.toml` | The dependency graph resolves two `syn` major versions through derive macros. Duplicate transitive versions are not actionable in this repository, and disabling the whole `cargo` group to silence one lint would be worse. |
| `clippy::float_arithmetic` (added) | Workspace, `Cargo.toml` | Encounter rates are integer basis points; float arithmetic would lose their exactness. |
| `unsafe_code = "forbid"` (added) | Workspace, `Cargo.toml` | No code here needs `unsafe` (M-UNSAFE). |

# Source-level expectations

| Expectation | Location | Reason |
| --- | --- | --- |
| `clippy::map_err_ignore` | `crates/api/src/area.rs` (module) | Query rejections and corrupt rows map to fixed, client-safe error messages; the discarded detail is never returned to the client. |
| `clippy::too_many_lines` | `crates/api/src/area.rs`: disposable-schema regression test | One regression proves import replacement, read states, identity switching, and rollback together against an isolated schema. |

# Rules

* Every suppression is one lint in one place, and carries an inline reason.
* Overrides use `#[expect]` (M-LINT-OVERRIDE-EXPECT), which self-invalidates
  once the suppressed condition disappears; `allow_attributes_without_reason`
  rejects a bare attribute.
* Lowering a tool's level, or removing a lint family from the workspace table,
  requires a recorded reason here and a review; it is never the fix for a
  failing build.

# Testability

Workspace lints compile under `cargo clippy --workspace --all-targets
--all-features`. The suppression rule is edit-time guidance, not a gate that
parses this ledger or proves every suppression has a matching row; reviewers
compare changed suppressions with this record.
