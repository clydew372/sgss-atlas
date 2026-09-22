---
description: Every suppression is one lint, one place, with an inline reason and a recorded row.
globs: ["crates/**/*.rs", "src/**/*.ts", "src/**/*.tsx", "scripts/**/*.ts", "Cargo.toml", "tsconfig.json", "eslint.config.js"]
condition:
  - "#\\[allow\\("
  - "(?i)//\\s*eslint-disable(?!-next-line\\s+\\S+\\s+--\\s+\\S)"
  - "#\\s*noqa"
  - "#\\s*type:\\s*ignore"
scope: ["tool:edit(*.rs)", "tool:write(*.rs)", "tool:edit(*.ts)", "tool:write(*.ts)", "tool:edit(*.tsx)", "tool:write(*.tsx)"]
---

# Suppressions

A suppression is a claim that a lint is wrong here. That claim is reviewable, so
it is written down where the code is, not only in a config file.

## Rules

- **One lint, one place.** Never a blanket `#[allow(clippy::all)]`, never an
  `/* eslint-disable */` for a whole file.
- **A reason, inline.** Rust: `#[expect(clippy::print_stdout, reason = "…")]`.
  `clippy::allow_attributes` denies `#[allow]` outright and
  `allow_attributes_without_reason` denies a bare one, so this is enforced by
  the compiler rather than by memory.
- **A row in the record.** Every lint-table change, every `#[expect]`, and every
  ESLint scope override gets a row in `docs/knowledge/suppressions/` naming the
  reason. An unrecorded suppression is a gate failure at review.
- **`#[expect]` over `#[allow]`.** An expectation self-invalidates when the
  condition disappears, so a stale suppression surfaces as a compile error
  instead of lingering.
- **Never the fix for a red build.** Lowering a tool's level, removing a lint
  from the workspace table, or disabling a rule family to make a build pass is
  prohibited. If the lint is genuinely wrong, the change is to the lint
  configuration plus a recorded reason, in its own commit.

## Baselines

Code that predates a newly enabled lint gets a shrink-only baseline file.
Removals need no approval; additions need a recorded reason. This project has no
baseline entries yet, because the strictness floor was configured before any
code was written.

## Enforcement

The `condition` above interrupts the edit. `Cargo.toml`'s lint table and
`eslint.config.js` are the compile-time half, and
`docs/knowledge/suppressions/rust-lints.md` and
`docs/knowledge/suppressions/typescript-lints.md` are the audit trail.
