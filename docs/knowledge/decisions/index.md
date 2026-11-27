# Decisions

These decisions record binding project trade-offs until explicitly superseded.
When revisiting one, use its enforcement mechanism or record a superseding decision.

# Requirements, tests, and process

* [Permanent tests over test volume](d01-criterion-verification-vs-permanent-tests.md) - A permanent test earns its place by defending an observable contract that a plausible change could break.
* [Obligation coverage over coverage percentage](d02-obligation-coverage-vs-coverage-percentage.md) - Completeness is claimed per named acceptance criterion, never as a coverage percentage.
* [The suite is preserved, cases are pruned](d03-suite-preserved-cases-pruned.md) - The suite as a whole survives, but individual cases are pruned when their contract dies, avoiding the pesticide paradox.
* [Same-turn implement-and-verify over oracle-first staging](d04-oracle-first-vs-same-turn-verify.md) - A change and its verification land in the same turn, with the oracle written before the fix inside that turn.
* [Requirements as machine-consumable concepts](d06-requirements-as-concepts.md) - Elicited requirements land as OKF concepts with structured frontmatter instead of baselined prose documents.
* [Per-change loop over agile ceremony](d07-agile-ceremony-vs-per-change-loop.md) - The unit of process is one change with explicit human gates, not a cadence of ceremonies.
* [Context budget bounds documentation depth](d09-documentation-depth-vs-context-budget.md) - Documentation depth is bounded by the reader's context budget; concepts state the contract and link outward.
* [OKF bundle vs harness artifact boundary](d19-knowledge-format-boundary.md) - OKF frontmatter lives only under docs/knowledge/; AGENTS.md, skills, rules, hooks, and agents keep their own harness formats.
* [Structural review independence](d05-structural-review-independence.md) - Fresh-context reviewer roles are the chosen mechanism for seeking independent challenge, without claiming that context alone guarantees independence.
* [Recorded decisions over rederivation](d08-adr-authority-vs-rederivation.md) - A landed decision concept is authoritative; agents cite it or record a new one instead of re-deriving design each session.

# Architecture, code, and performance

* [Max-strictness with recorded, scoped relief](d11-strictness-vs-legacy-code.md) - The strict gates stay on for the whole tree; partially conforming code gets a scoped, recorded suppression, never a lowered global bar.
* [Metrics as attention allocators](d12-metrics-as-attention-allocators.md) - Coverage and complexity measurements guide review; configured lint limits and attested budget thresholds have separate gate mechanisms.
* [Performance decided at design stage](d13-design-stage-performance.md) - Data structure and allocation behavior are chosen at design time, not patched in after profiling.
* [Memory safety over undefined behaviour](d14-undefined-behaviour-vs-memory-safety.md) - `unsafe` code is forbidden at the workspace level; no speed claim justifies an undefined-behaviour contract.
* [Simplicity unless the budget demands complexity](d15-complexity-vs-simplicity.md) - The simpler design wins over performance-driven complexity unless an attested budget metric shows the simple one fails.
* [Panics signal bugs, errors signal expected failure](d16-rust-panic-policy.md) - Rust follows the Pragmatic Rust Guidelines panic policy; detected programming bugs panic, while client input, database and I/O failures are values.
* [Allocation counts gate, timing informs](d17-deterministic-metric-gates-benchmark.md) - Deprecated, superseded by d23. The retired encoding benchmark gated on exact allocation counts, with wall-clock timing only informing.
* [Real-path evidence over a synthetic benchmark](d23-real-path-evidence-vs-synthetic-benchmark.md) - The synthetic response-encoding benchmark and its allocation gate are retired; response performance is evidenced on the served path. Supersedes d17.
* [Scoped relief for transitive syn duplication](d18-transitive-duplicate-version-lint.md) - `clippy::multiple_crate_versions` is allowed for two transitive syn majors the repository cannot resolve; the rest of the cargo group stays at warn, which the gate denies.

# Product and team boundaries

* [Real-surface verification over UI heuristics](d10-ui-heuristics-vs-real-surface.md) - A UI change is verified against the real rendered surface, not against checklists of what UIs usually need.
* [Solo team, instructor-permitted](d20-solo-team-vs-course-requirement.md) - The team is one human plus LLM agents, explicitly permitted by the instructor in class, despite the course's 2-3 student requirement.
* [Rendered overworld map vs Bulbapedia map images](d21-rendered-overworld-vs-bulbapedia-maps.md) - The overworld map base is rendered offline from the game's own map models at the default field-camera pitch, not stitched from Bulbagarden Archives location images or DSPRE editor screenshots.
* [Purpose-built GL renderer vs Blender EEVEE](d22-purpose-built-gl-renderer-vs-blender-eevee.md) - Offline OpenGL rasterization replaces Blender; the original EEVEE-parity sampling is now intentionally superseded by crisp native pixels while retaining the reduced tile pyramid and 60-second rebuild budget.
