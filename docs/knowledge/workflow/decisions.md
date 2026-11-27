---
type: Workflow Decision
title: Decisions
description: Binding project trade-offs, each with its winner, how the losing option's purpose survives, and where it is enforced.
status: draft
generated: { by: oh-my-pi/anthropic-claude-opus-5-5, at: 2026-11-27T00:00:00Z }
sources:
  - { id: lints, resource: ../../../Cargo.toml }
  - { id: gate, resource: ../../../scripts/verify.sh }
  - { id: rust-guidelines, resource: https://microsoft.github.io/rust-guidelines/ }
  - { id: field-camera, resource: "scope: HGSS decompilation on the authoring workstation; src/field/field_camera.dat preset 0" }
---

A decision binds until a new row here supersedes it. Retired IDs: d05 and d08
(the agent harness they relied on was removed), d17 (superseded by d23), d19.
Git history holds their full text.

# Winner

| ID | Decision |
| --- | --- |
| d01 | A permanent test must defend an observable contract that a plausible change could break; test volume never justifies one. |
| d02 | Done means each acceptance criterion has a named oracle-backed check (test, smoke run, inspection or measurement), never a coverage percentage. |
| d03 | The suite is curated: a test is deleted with the contract it defended. |
| d04 | A change and its verification land together, with the oracle written before the fix. |
| d06 | Requirements are OKF concepts with typed frontmatter, not baselined prose documents. |
| d07 | The unit of process is one change (elicit, implement, verify, gate), not sprint ceremonies. |
| d09 | A concept states its contract briefly and links outward; depth is paid for only when a reader needs it. |
| d10 | UI changes are verified on the real rendered page, not against heuristic checklists. |
| d11 | Strict lint configuration covers the whole tree; relief is per lint, per location, and recorded. |
| d12 | Coverage and complexity metrics direct attention; they never prove completeness. |
| d13 | Pick performance-friendly structure at design time (one set-based statement per response), then measure. |
| d14 | `unsafe_code = "forbid"`; no speed argument justifies undefined behaviour. |
| d15 | The simpler design wins unless a budget measurement shows it fails. |
| d16 | Panics are for detected bugs (Pragmatic Rust Guidelines M-PANIC-ON-BUG); anything a client, dataset or database can cause is a `Result`. |
| d18 | Only `clippy::multiple_crate_versions` is allowed, for two transitive `syn` majors; the `cargo` group stays on. |
| d20 | The team is one human plus LLM agents, as the instructor permitted in class despite the course's 2–3 student rule. |
| d21 | The overworld is rendered from the game's map models with an orthographic camera at field pitch, not stitched from Bulbagarden images or DSPRE screenshots. |
| d22 | A purpose-built OpenGL renderer replaces headless Blender EEVEE, with crisp single-sample pixels. |
| d23 | Performance evidence comes from the served path; the synthetic encoding benchmark and its gate are retired. |

# How the loser's purpose survives

| ID | Survives as |
| --- | --- |
| d01 | Model-based exploration runs as throwaway scripts; a real fault it finds becomes one permanent case. |
| d02 | Coverage tooling may point reviewers at unexercised paths; it is not a gate. |
| d03 | Pruned cases stay in git, and a live obligation is re-pinned before its case goes. |
| d04 | Testing before coding happens inside the change, so the oracle is not fitted to the code. |
| d06 | Elicitation still happens; its output is written as concepts. |
| d07 | Reflection happens in per-change planning and human approval of each commit. |
| d09 | Rigor lives in typed frontmatter and single ownership, not long pages. |
| d10 | Heuristics choose what to probe on the real surface. |
| d11 | Known-imperfect code survives through recorded, scoped suppressions. |
| d12 | Named budgets are measured; exceeded strict lints still demand simpler code or recorded relief. |
| d13 | No micro-optimization without a measured budget breach. |
| d14 | Speed comes from safe structure: ownership, batching, data layout. |
| d15 | Complexity is allowed once a measurement shows the simple design misses its budget. |
| d16 | One bad request still cannot crash the service; `panic = "abort"` makes real bugs stop visibly. |
| d18 | The duplication stays a recorded fact, re-examined when the lockfile changes. |
| d20 | Multiple perspectives remain visible in git history and the bundle. |
| d21 | The render uses the angle of Bulbapedia's images (New Bark matches in layout and scale) without their flaws: misregistration of 19–522 px, baked-in NPC sprites, no Route 23. DSPRE informs land, building and texture parsing. Perspective views cannot tile seamlessly; orthographic at the same pitch keeps the angle. The archives are byte-identical to retail HGSS. |
| d22 | Blender set the projection and colour conventions; the GL renderer matched 99.25% of its pixels exactly before crisp sampling replaced that parity. Rebuilds fell from 551.6 s to about 13 s, and Blender's coplanar alpha seams, misplaced skinned parts and stray bone spheres are gone. |
| d23 | Any future gate measures served code and prefers deterministic metrics (allocations, bytes, query counts) over wall-clock time. |

# Enforced where

| ID | Mechanism |
| --- | --- |
| d01, d03, d13, d15 | Review of tests and designs; no gate detects a tautological test. |
| d02, d04 | [Definition of Done](definition-of-done.md); the gate has no coverage job. |
| d06 | `scripts/okf-validate.ts` checks structure only. |
| d07 | `scripts/verify.sh` via pre-commit and CI; approval is a human action. |
| d09 | [Bundle Policy](okf-policy.md); the validator checks indexes, not prose. |
| d10 | The *Frontend behavior* verification command; no CI job sees the page. |
| d11, d18 | Checker configuration with `-D warnings`; the [suppression ledger](lint-suppressions.md); review. |
| d12 | [Performance Budget](../architecture/performance-budget.md); `Cargo.toml` lint levels. |
| d14 | `[workspace.lints.rust]` in `Cargo.toml`. |
| d16 | Review against the guidelines; tests may use `expect`. |
| d20 | The human author approves every commit; nothing in the repository proves the waiver. |
| d21 | Only `tools/overworld-map/` reads ROMs; Atlas serves rendered rasters, not raw ROM assets; the manifest and asset checker. |
| d22 | The 60 s rebuild budget; the builder's stage receipt; the asset checker; the Python gate. |
| d23 | `scripts/verify.sh` runs no benchmark; `bun run bench:areas` is run on demand. |
