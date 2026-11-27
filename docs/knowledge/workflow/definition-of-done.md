---
type: Workflow
title: Definition of Done
description: Completion evidence by change class, the verification commands each kind of change runs, and how escaped defects are classified.
status: draft
generated: { by: oh-my-pi/anthropic-claude-opus-5-5, at: 2026-11-27T00:00:00Z }
sources:
  - { id: verification, resource: ../../../scripts/verify.sh }
---

# Completion by change class

A work item ends when its acceptance criteria pass with evidence. Test count,
coverage and defect count are never completion signals.

* **Investigation:** the question is answered with raw output attached; the
  knowledge is written into the bundle or discarded; no production code remains.
* **Bugfix:** a reproduction fails before the fix and passes after it in the
  same change; the commit names the root cause. Keep it as a regression test
  only if recurrence is plausible.
* **Behavior change:** every acceptance criterion has an oracle-backed check
  that would fail if it broke; existing checks follow the new contract; a
  touched hot path meets its [budget](../architecture/performance-budget.md).
* **Refactor:** existing checks show behavior is unchanged, and the commit says
  so. No tests that only pin structure.
* **Docs:** `bun run validate:okf` passes, links resolve, and changed commands
  are smoke-checked under the [Bundle Policy](okf-policy.md).
* **Release:** CI is green at HEAD, no concept the release depends on is
  `draft`, and the human accepts residual risk in the release commit or tag.

No unrecorded suppressions, stubs, placeholders or `TODO: implement`.

# Verification commands

Run from the repository root. `.githooks/pre-commit` (enable with
`git config core.hooksPath .githooks`) runs `scripts/verify.sh`, the same gate
as CI, before every commit. A green gate is evidence only for what it runs.

| Change | Commands |
| --- | --- |
| Rust | `cargo fmt --all -- --check`, `cargo clippy --workspace --all-targets --all-features -- -D warnings`, `cargo test --workspace` |
| TypeScript and docs | `bun run gate` (format, lint, typecheck, `bun test`, `validate:okf`) |
| Map builder | In `tools/overworld-map/`: `uv run --locked` ruff format/check, basedpyright, vulture, `python -m unittest discover -s tests -t tests` |
| Frontend behavior | `bun run build`, start the API, and exercise the page at desktop and 320 px |
| Database integration | Set `SGSS_TEST_DATABASE_URL` to a dedicated database and run `cargo test --workspace -- --ignored` |
| Area API performance | `bun run bench:areas` per the [Performance Budget](../architecture/performance-budget.md#measuring-area-detail) |
| Build identity | `cargo build -p sgss-api`; `/api/version` `commit` equals `git rev-parse HEAD`, never `unknown` for a deploy |
| Map and sprite assets | [Presentation assets](presentation-assets.md) checks |

# Defect classes

File each escaped defect, including test defects, under one class in the
fixing commit, with the obligation that should have caught it. Clusters raise
the matching obligations on the next change; the classes gate nothing.

| Class | Example |
| --- | --- |
| Requirements | Criterion wrong, missing or untestable |
| Functional | Wrong rate served for an area |
| Structural | A handler re-implementing query logic |
| Data | Off-by-one table offset; shifted species index |
| Implementation practice | Unrecorded suppression |
| Integration | Producer emits 0–100, consumer expects basis points |
| Architecture / environment | Query per row; irreversible migration |
| Test definition / execution | Test asserts the implementation; suite silently skipped |
