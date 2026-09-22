# Decisions

* [Permanent tests over test volume](d01-criterion-verification-vs-permanent-tests.md) - The suite is permanent load — a test earns its place only by defending an observable contract, never by volume or coverage quotas.
* [Obligation coverage over coverage percentage](d02-obligation-coverage-vs-coverage-percentage.md) - Completeness is claimed per named acceptance criterion, never as a coverage percentage.
* [The suite is preserved, cases are pruned](d03-suite-preserved-cases-pruned.md) - The suite as a whole survives, but individual cases are pruned when their contract dies, avoiding the pesticide paradox.
* [Same-turn implement-and-verify over oracle-first staging](d04-oracle-first-vs-same-turn-verify.md) - A change and its verification land in the same turn, with the oracle written before the fix inside that turn.
* [Structural review independence](d05-structural-review-independence.md) - Independent review is achieved structurally with fresh-context reviewer agents, not socially with a specialist test team.
* [Requirements as machine-consumable concepts](d06-requirements-as-concepts.md) - Elicited requirements land as OKF concepts with structured frontmatter instead of baselined prose documents.
* [Per-change loop over agile ceremony](d07-agile-ceremony-vs-per-change-loop.md) - The unit of process is one change with explicit human gates, not a cadence of ceremonies.
* [Recorded decisions over rederivation](d08-adr-authority-vs-rederivation.md) - A landed decision concept is authoritative; agents cite it or record a new one instead of re-deriving design each session.
* [Context budget bounds documentation depth](d09-documentation-depth-vs-context-budget.md) - Documentation depth is bounded by the reader's context budget; concepts state the contract and link outward.
* [Real-surface verification over UI heuristics](d10-ui-heuristics-vs-real-surface.md) - A UI change is verified against the real rendered surface, not against checklists of what UIs usually need.
* [Max-strictness with recorded, scoped relief](d11-strictness-vs-legacy-code.md) - The strict gates stay on for the whole tree; partially conforming code gets a scoped, recorded suppression, never a lowered global bar.
* [Metrics as attention allocators](d12-metrics-as-attention-allocators.md) - Coverage percentages and complexity counts decide what gets looked at next; only deterministic, attested metrics gate.
* [Performance decided at design stage](d13-design-stage-performance.md) - Data structure and allocation behavior are chosen at design time, not patched in after profiling.
* [Memory safety over undefined behaviour](d14-undefined-behaviour-vs-memory-safety.md) - unsafe code is forbidden at the workspace level; no speed claim justifies an undefined-behaviour contract.
* [Simplicity unless the budget demands complexity](d15-complexity-vs-simplicity.md) - The simpler design wins over performance-driven complexity unless an attested budget metric shows the simple one fails.
* [Unrepresentable invalid states over panics](d16-rust-panic-policy.md) - The clippy deny set stands; invalid states are made unrepresentable with newtypes and Result, so a request can never abort the process.
* [Allocation counts gate, timing informs](d17-deterministic-metric-gates-benchmark.md) - The benchmark gate is the exact allocation count; wall-clock timing only informs and rejects gross regressions.
* [Scoped relief for transitive syn duplication](d18-transitive-duplicate-version-lint.md) - clippy::multiple_crate_versions stays allowed at priority 1 for two transitive syn majors the repository cannot resolve; the cargo group stays denied.
* [OKF bundle vs harness artifact boundary](d19-knowledge-format-boundary.md) - OKF frontmatter lives only under docs/knowledge/; AGENTS.md, skills, rules, hooks, and agents keep their own harness formats.
* [Solo team, instructor-permitted](d20-solo-team-vs-course-requirement.md) - The team is one human plus LLM agents, explicitly permitted by the instructor in class, despite the course's 2-3 student requirement.
