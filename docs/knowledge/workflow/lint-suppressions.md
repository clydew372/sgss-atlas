---
type: Suppression Record
title: Lint Suppressions
description: Every Rust, TypeScript and Python lint relief and checker exclusion, with the reason it is justified.
status: draft
reason: Each relief names one rule and one scope with its justification; no checker is skipped and no correctness rule family is disabled.
generated: { by: oh-my-pi/anthropic-claude-opus-5-5, at: 2026-11-27T00:00:00Z }
sources:
  - { id: cargo, resource: ../../../Cargo.toml }
  - { id: eslint, resource: ../../../eslint.config.js }
  - { id: tsconfig, resource: ../../../tsconfig.json }
  - { id: python, resource: ../../../tools/overworld-map/pyproject.toml }
---

# Rules

* A suppression names one rule in one place and carries an inline reason.
  Rust uses `#[expect]`, which fails once the condition disappears.
* A new suppression or disabled rule needs a row here and a review. Lowering a
  level is never the fix for a failing build; nothing checks this ledger
  against source, so reviewers compare changes with it.

# Rust

Workspace lints are the Pragmatic Rust Guidelines M-STATIC-VERIFICATION set;
the gate runs clippy with `-D warnings`.

| Relief | Scope | Reason |
| --- | --- | --- |
| allow `literal_string_with_formatting_args` | Workspace | The guideline table allows it: log templates contain braces. |
| allow `multiple_crate_versions` | Workspace | Two transitive `syn` majors that this repository cannot converge (d18). |
| add `float_arithmetic`, `unsafe_code = "forbid"` | Workspace | Rates are exact basis points; nothing needs `unsafe` (d14). |
| expect `map_err_ignore` | `crates/api/src/area.rs` | Query errors map to fixed client-safe messages. |
| expect `too_many_lines` | router lifecycle test (`crates/api/src/tests.rs`) | One regression covers replacement, reads, identity switching and rollback. |

# TypeScript

| Relief | Scope | Reason |
| --- | --- | --- |
| `no-console` off | `scripts/**/*.ts`, `vite.config.ts` | CLI tools report on standard streams; still an error in `src/`. |
| `restrict-template-expressions` allows numbers | Project | Measurements and status codes; objects and booleans stay errors. |
| `ban-ts-comment` | Project | `@ts-ignore` banned; `@ts-expect-error` needs a 20-character reason. |
| `no-unused-vars` ignores `_` names | Project | Marks intentionally unused bindings. |

ESLint skips `dist/`, dependencies, `target/`, declaration files and the
builder's `.venv/`. `tsconfig.json` is strict (including
`noUncheckedIndexedAccess`, `exactOptionalPropertyTypes` and
`noPropertyAccessFromIndexSignature`); `skipLibCheck` skips only declaration
files. There is no baseline file: the tree has zero violations.

# Python

`tools/overworld-map/` runs ruff format, ruff check (E, F, W, I, B, UP, SIM,
RUF, PERF, NPY, PL), basedpyright `standard`, vulture at 60% and unittest.

| Relief | Scope | Reason |
| --- | --- | --- |
| `PLR2004` off | Whole tool | ROM offsets sit beside comments naming their structure. |
| `B018` off | `vulture_allowlist.py` | The allowlist format is bare expressions (moderngl GL-state attributes). |
| `pyright: ignore[reportArgumentType]` | `render_gl.py` `Renderer.__init__` | moderngl's stub types `create_context(backend=...)` wrongly. |
