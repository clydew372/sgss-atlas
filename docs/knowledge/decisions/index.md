# Decisions

These decisions record binding project trade-offs until explicitly superseded.
When revisiting one, use its enforcement mechanism or record a superseding decision.

# Requirements, tests, and process
* [Permanent tests over test volume](d01-criterion-verification-vs-permanent-tests.md) - tests stay only when they defend a live observable contract.
* [Obligation coverage over coverage percentage](d02-obligation-coverage-vs-coverage-percentage.md) - completeness is claimed per acceptance obligation, not by aggregate percentage.
* [The suite is preserved, cases are pruned](d03-suite-preserved-cases-pruned.md) - remove tests whose contracts no longer exist; re-pin live obligations.
* [Same-turn implement-and-verify over oracle-first staging](d04-oracle-first-vs-same-turn-verify.md) - write the oracle before the fix and verify within the same work item.
* [Requirements as machine-consumable concepts](d06-requirements-as-concepts.md) - represent requirements as typed, linked OKF concepts.
* [Per-change loop over agile ceremony](d07-agile-ceremony-vs-per-change-loop.md) - work proceeds in verified changes with explicit human gates.
* [Context budget bounds documentation depth](d09-documentation-depth-vs-context-budget.md) - brief contracts and section routes disclose detail without dropping criteria or provenance.
* [OKF bundle vs harness artifact boundary](d19-knowledge-format-boundary.md) - OKF frontmatter belongs in `docs/knowledge/`; harness artifacts retain their native formats.

# Architecture, code, and performance

* [Structural review independence](d05-structural-review-independence.md) - use fresh-context reviewer roles to challenge implementation assumptions.
* [Recorded decisions over rederivation](d08-adr-authority-vs-rederivation.md) - follow recorded decisions or supersede them explicitly.
* [Max-strictness with recorded, scoped relief](d11-strictness-vs-legacy-code.md) - keep strict gates and record narrow, justified exceptions.
* [Metrics as attention allocators](d12-metrics-as-attention-allocators.md) - measurements guide review; configured lint limits and attested metrics have distinct gates.
* [Performance decided at design stage](d13-design-stage-performance.md) - choose performance-relevant structures before implementation.
* [Memory safety over undefined behaviour](d14-undefined-behaviour-vs-memory-safety.md) - no speed claim justifies unsafe behavior.
* [Simplicity unless the budget demands complexity](d15-complexity-vs-simplicity.md) - prefer simpler designs until an attested budget shows they fail.
* [Unrepresentable invalid states over panics](d16-rust-panic-policy.md) - model invalid states with types and errors rather than process-aborting paths.
* [Allocation counts gate, timing informs](d17-deterministic-metric-gates-benchmark.md) - deprecated; superseded by d23.
* [Real-path evidence over a synthetic benchmark](d23-real-path-evidence-vs-synthetic-benchmark.md) - the synthetic response-encoding benchmark and its allocation gate are retired; response performance is evidenced on the served path. Supersedes d17.
* [Scoped relief for transitive syn duplication](d18-transitive-duplicate-version-lint.md) - allow only the unresolvable duplicate-version lint while retaining the Cargo lint group.

# Product and team boundaries

* [Real-surface verification over UI heuristics](d10-ui-heuristics-vs-real-surface.md) - inspect the rendered product for UI changes.
* [Solo team, instructor-permitted](d20-solo-team-vs-course-requirement.md) - one human plus agent support is the approved project team.
* [Rendered overworld map vs Bulbapedia map images](d21-rendered-overworld-vs-bulbapedia-maps.md) - the overworld base map is rendered offline from the game's map models at the field-camera pitch.
* [Purpose-built GL renderer vs Blender EEVEE](d22-purpose-built-gl-renderer-vs-blender-eevee.md) - the overworld composite is rasterized by an OpenGL pass that reproduces EEVEE's output, replacing headless Blender.
