# Decisions

Each decision binds until a newer entry replaces it. An entry says what won,
how the losing option's purpose is still served, and what enforces the
decision. IDs are stable, because commit messages cite them. Retired IDs are
d05 and d08 (the agent harness they relied on was removed), d17 (replaced by
d23) and d19; Git history keeps their text.

## Testing and process

**d01. A permanent test defends an observable contract.** It must be a
contract a plausible change could break; test volume never justifies a test.
*Still served:* model-based exploration runs as throwaway scripts, and a real
fault it finds becomes one permanent case. *Enforced by:* review.

**d02. Done means each acceptance criterion has a named, oracle-backed
check.** The check may be a test, a smoke run, an inspection or a measurement,
never a coverage percentage. *Still served:* coverage tools may point
reviewers at unexercised paths. *Enforced by:* the
[definition of done](testing.md#definition-of-done); the gate has no coverage
job.

**d03. The suite is curated.** A test is deleted together with the contract
it defended. *Still served:* pruned cases stay in Git, and a live obligation
is re-pinned before its case goes. *Enforced by:* review.

**d04. A change and its verification land together, oracle first.** *Still
served:* test-first happens inside the change, so the oracle isn't fitted to
the code. *Enforced by:* the definition of done.

**d06. Requirements are short statements with an oracle and acceptance
criteria.** They aren't baselined specification documents. *Still served:*
elicitation still happens, and its output is written into
[Requirements](requirements.md). *Enforced by:* review.

**d07. The unit of process is one change: elicit, implement, verify, gate.**
There are no sprint ceremonies. *Still served:* reflection happens in
per-change planning and in human approval of each commit. *Enforced by:*
`bun run check` in the pre-commit hook and in CI; approval is a human action.

**d09. Each topic has one owning page, which states its contract briefly and
links outward.** *Still served:* depth is added where a reader needs it, and
links replace repetition. *Enforced by:* review; `bun run check:web` checks
that relative links resolve.

**d10. Browser changes are verified on the real rendered page.** Heuristic
checklists don't replace that. *Still served:* heuristics choose what to probe
on the page. *Enforced by:* the browser row of the definition of done; no CI
job sees the page.

**d12. Coverage and complexity metrics direct attention; they never prove
completeness.** *Still served:* named budgets are measured, and strict lints
still demand simpler code or recorded relief. *Enforced by:*
[Performance](performance.md) and the lint levels in `Cargo.toml`.

**d20. The team is one human working with LLM agents.** The instructor
permitted this in class, despite the course's two-to-three-student rule.
*Still served:* the commit history keeps the reasoning of each change
visible. *Enforced by:* the human author approves every commit; nothing in
the repository proves the waiver.

**d24. The docs are plain Markdown pages under `docs/`.** They replace an
Open Knowledge Format bundle whose typed front matter, per-category indexes
and 282-line validator cost more upkeep than they saved. *Still served:* one
owner per topic (d09), requirements with oracles (d06), and a link checker
that keeps the one validation check that kept catching mistakes. *Enforced
by:* `scripts/check-doc-links.ts` in `bun run check:web`.

## Code

**d11. Strict lint configuration covers the whole tree; relief is per lint,
per location and recorded.** *Still served:* code known to be imperfect
survives through recorded, scoped suppressions. *Enforced by:* `-D warnings`,
[Lint policy](lint-policy.md) and review.

**d13. Choose performance-friendly structure at design time, then measure.**
For example, each response is one set-based statement. *Still served:* no
micro-optimization happens without a measured budget breach. *Enforced by:*
review of designs.

**d14. `unsafe_code = "forbid"`.** No speed argument justifies undefined
behavior. *Still served:* speed comes from safe structure such as ownership,
batching and data layout. *Enforced by:* `[workspace.lints.rust]` in
`Cargo.toml`.

**d15. The simpler design wins unless a budget measurement shows it fails.**
*Still served:* complexity is allowed once a measurement shows the simple
design misses its budget. *Enforced by:* review.

**d16. Panics are for detected bugs.** Anything a client, a dataset or the
database can cause is a `Result` (Pragmatic Rust Guidelines, M-PANIC-ON-BUG).
*Still served:* one bad request still can't crash the service, and
`panic = "abort"` in release builds makes real bugs stop visibly. *Enforced
by:* review; tests may use `expect`.

**d18. Only `clippy::multiple_crate_versions` is allowed, for two transitive
`syn` major versions.** The `cargo` lint group stays on. *Still served:* the
duplication stays a recorded fact, re-examined when the lockfile changes.
*Enforced by:* `Cargo.toml` and [Lint policy](lint-policy.md).

**d23. Performance evidence comes from the served path.** The synthetic
encoding benchmark and its commit gate are retired. *Still served:* any future
gate measures served code and prefers deterministic metrics, such as
allocations, bytes or query counts, over wall-clock time. *Enforced by:* the
gate runs no benchmark; `bun run bench:areas` runs on demand.

**d25. Atlas vendors the `sgss-data` dataset crate.** It previously compiled
against a sibling checkout, so neither CI nor a fresh clone could build it.
*Still served:* `sgss-data` stays the only owner of the model, schema and
conformance rules; the copy is generated from a recorded upstream commit and
never edited by hand. *Enforced by:* `scripts/vendor-sgss-data.ts` and review
of any change under `vendor/`.

## Map

**d21. The overworld is rendered from the game's map models.** It uses an
orthographic camera at field pitch instead of stitched Bulbagarden images or
DSPRE screenshots. *Still served:* the render keeps the viewing angle of
Bulbapedia's images; New Bark Town matches in layout and scale. It drops their
flaws: misregistration of 19 to 522 px, baked-in NPC sprites and a missing
Route 23. DSPRE still informs land, building and texture parsing.
Perspective views can't tile seamlessly, while orthographic projection at the
same pitch keeps the angle. The map archives are byte-identical to retail
HeartGold and SoulSilver. *Enforced by:* only `tools/overworld-map/` reads
ROMs, Atlas serves rendered rasters instead of raw ROM assets, and the
manifest and asset checker verify the output.

**d22. A purpose-built OpenGL renderer replaces headless Blender EEVEE.**
It renders crisp single-sample pixels. *Still served:* Blender set the
projection and color conventions, and the GL renderer matched 99.25% of its
pixels exactly before crisp sampling replaced that parity. Rebuilds fell from
551.6 s to about 13 s. Blender's coplanar alpha seams, misplaced skinned parts
and stray bone spheres are gone. *Enforced by:* the 60 s rebuild budget, the
builder's stage receipt, the asset checker and `bun run check:map`.
