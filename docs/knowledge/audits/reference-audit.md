---
type: Reference Audit
title: Reference corpus audit
description: Coverage matrix distilling eight audited reference corpora and one commit-contract source into claims kept, already enforced, or deliberately omitted for SGSS Atlas.
tags: [audit, reference]
status: draft
generated: { by: oh-my-pi/openai-codex-gpt-6.1-sol, at: 2026-10-12T00:00:00Z }
sources:
  - id: req
    resource: "scope: authoring-workstation corpus digest; outside this repository at /home/clydew372/MEGA/library/books/software-requirements/SUMMARY.md"
    title: Software Requirements corpus (Wiegers and Beatty digest)
  - id: arch
    resource: "scope: authoring-workstation corpus digest; outside this repository at /home/clydew372/MEGA/library/books/software-architecture/SUMMARY.md"
    title: Software Architecture corpus (Richards and Ford digest)
  - id: construction
    resource: "scope: authoring-workstation corpus digest; outside this repository at /home/clydew372/MEGA/library/books/code-complete/SUMMARY.md"
    title: Code Complete corpus
  - id: testing
    resource: "scope: authoring-workstation corpus digest; outside this repository at /home/clydew372/MEGA/library/books/software-testing/SUMMARY.md"
    title: Software Testing corpus (Beizer-derived)
  - id: refactoring
    resource: "scope: authoring-workstation corpus digest; outside this repository at /home/clydew372/MEGA/library/books/refactoring/SUMMARY.md"
    title: Refactoring corpus (Fowler digest)
  - id: uiux
    resource: "scope: authoring-workstation book library; outside this repository at /mnt/data12/library/books/design"
    title: Interface design books (Norman, Tidwell, Krug)
  - id: performance
    resource: "scope: authoring-workstation book library; outside this repository at /mnt/data12/library/books/reference/Fedor G. Pikus - The art of writing efficient programs.pdf"
    title: "The Art of Writing Efficient Programs, Chapter 12, pp.394-424"
  - id: rust
    resource: "scope: authoring-workstation checkout; outside this repository at /home/clydew372/projects/refs/rust-guidelines/src/guidelines/checklist/README.md"
    title: Pragmatic Rust Guidelines (Microsoft), checklist and chapters
  - id: commits
    resource: "scope: authoring-workstation harness checkout; outside this repository at /home/clydew372/MEGA/prompts/claude/CONTRIBUTING.md"
    title: Commit and pull-request contract
---

Method: each row is a claim selected from audits of eight reference corpora
plus the commit contract. `DELETED` means no additional project artifact is
needed because the cited mechanism already covers the claim; where enforcement
is partial, that limitation is named. `KEPT` means the project adopts the
claim, with its actual guidance or enforcement mechanism and path. `OMITTED`
means it is deliberately not adopted, with the reason stated. A mechanism may
be guidance rather than an automated check; do not infer enforcement beyond
the cited source. Skills, rules, hooks, and agent definitions use the harness
discovery and TTSR engines; the project-specific delta is their content, not
the engine.

# Choose a work area

Use [Reference-First Work](../workflow/reference-reading.md) to select actual
chapters; this audit is a claim-to-mechanism map, not a replacement for reading.
Open only the relevant matrix: [requirements](#requirements),
[architecture](#architecture), [construction](#construction),
[testing](#testing), [refactoring](#refactoring), [UI/UX](#uiux),
[performance](#performance), or [commits](#commit-contract).

## Requirements

| Claim worth keeping | Already enforced by harness? (cite mechanism) | Delta | Enforcement mechanism | Path | Or: deliberately omitted + why |
|---|---|---|---|---|---|
| A requirement is valid only if verifiable: criteria name objective evidence, and vague quality words become fit criteria when applicable | NO | KEPT | skill and workflow | `.omp/skills/requirement-elicitation/SKILL.md`; `docs/knowledge/workflow/definition-of-done.md` | — |
| Elicitation probes the need, user, observable behaviour, oracle, applicable performance measure, and out-of-scope boundary | NO | KEPT | skill | `.omp/skills/requirement-elicitation/SKILL.md` | — |
| Stable criterion identifiers and traceability links connect requirements to models, decisions, work, and tests | NO — the skill requires stable IDs and specified forward links; it does not require commit/code/test references to share a durable ID | KEPT | skill | `.omp/skills/requirement-elicitation/SKILL.md` | — |
| Separate mandatory from discretionary work, sequence by dependencies, and plan backend/frontend/pipeline as vertical slices | NO | OMITTED | none | — | No repository-wide requirement or planning mechanism establishes this sequencing contract; do not infer it from implementation history. |
| Architectural review records options and consequences for expensive-to-reverse choices | NO — risk scoring, ownership of risks, and automatic highest-risk ranking are not specified | KEPT | skill | `.omp/skills/design-review/SKILL.md` | — |
| The expectation gap shrinks only through repeated customer contact points, never one final unveiling | NO | OMITTED | none | — | No recurring customer pool on a solo course project; instructor milestone feedback and the graded demo video are the contact points, a human cadence the harness cannot automate. |

## Architecture

| Claim worth keeping | Already enforced by harness? (cite mechanism) | Delta | Enforcement mechanism | Path | Or: deliberately omitted + why |
|---|---|---|---|---|---|
| Change-cost is the proxy for architectural significance: early ceremony only for expensive-to-reverse choices (Postgres schema, API contracts, extraction pipeline, static-vs-served frontend split); cheap-to-reverse tweaks get speed | NO | KEPT | skill | .omp/skills/design-review/SKILL.md | — |
| A decision is recorded when needed for an expensive-to-reverse choice, with context, options, decision, and consequences (d08) | NO | KEPT | skill | `.omp/skills/design-review/SKILL.md` | — |
| Testability is considered as a design provision for controllable inputs, observable outputs, deterministic behavior, and reset | NO | KEPT | skill and architecture concept | `.omp/skills/design-review/SKILL.md`; `docs/knowledge/architecture/testability-provisions.md` | — |
| Layer rules become automated fitness functions: handler → service → persistence layers stay closed, sinkhole pass-throughs fail the check, run per push | NO — Atlas has multiple workspace crates and the API has a query/projection module, but no configured fitness function for this prescribed three-layer dependency rule | OMITTED | none | — | Existing module and crate boundaries are real, not absent. No project contract selects this exact layered architecture or enforces its dependency direction; do not infer one from the current repository layer. Revisit only if an explicit boundary decision requires automatic fitness checks. |

## Construction

| Claim worth keeping | Already enforced by harness? (cite mechanism) | Delta | Enforcement mechanism | Path | Or: deliberately omitted + why |
|---|---|---|---|---|---|
| Design is an explicit activity whose job is managing complexity; relevant boundaries and contracts are considered before coding | PARTLY — instructions require reading binding knowledge; the design-review skill supplies the explicit design procedure for significant changes | KEPT | agent instructions and skill guidance | `AGENTS.md`; `.omp/skills/design-review/SKILL.md` | — |
| Cohesion and complexity, not line counts alone, guide routine design | PARTLY — pedantic lints such as `too_many_lines` fail the gate at their default thresholds; the rest is review | KEPT | lint configuration and review guidance | `Cargo.toml`; `docs/knowledge/decisions/d12-metrics-as-attention-allocators.md` | — |
| Rust code follows the Pragmatic Rust Guidelines checklist: its static-verification lint table, `#[expect]` with reasons for overrides, panics only for bugs, canonical docs, and one path per item | PARTLY — the lint table is in the gate; the remaining checklist items are review obligations | KEPT | workspace lint config, rules and review | `Cargo.toml`; `.omp/rules/rust-doc-shape.md`; `.omp/rules/rust-strong-types.md`; `docs/knowledge/decisions/d16-rust-panic-policy.md` | — |
| Rust domain values with the same primitive representation become distinct newtypes; do not confuse this with ROM extraction or a project-wide input-validation policy | NO — Rust type guidance is reviewed, while language-level lint checks do not guarantee a domain type choice | KEPT | rule and reviewer remit | `.omp/rules/rust-strong-types.md`; `.omp/agents/domain-reviewer.md` | — |
| One program-wide correctness-vs-robustness policy applies identically across API handlers and the extraction job | NO | OMITTED | none | — | Atlas API and sibling producer have distinct owners and behavior contracts; no shared policy requiring identical rejection or partial-result behavior was found. Follow each relevant contract rather than infer a program-wide rule. |
| Pseudocode Programming Process: design each routine in reviewed intent-level pseudocode, then grow code beneath it | NO | OMITTED | none | — | Research and decompose plus design review produce reviewable design before code; a separate pseudocode artifact would duplicate the plan. |
| No single defect-detection technique exceeds ~75%; inspections in fresh-context sessions find different defects than tests and must be combined with them | NO — reviewer roles are available, but only specialist roles have defined project triggers; review is not an automatic gate for every change | OMITTED | none | — | The project has no mandatory separate inspection pass for every change. Available reviewer agents and triggered domain/UI reviews supplement testing where selected; they do not establish universal review enforcement. |
| Integrate incrementally, never big-bang: backend, frontend, and pipeline joined one piece at a time over an always-buildable heartbeat with a smoke test | NO — CI and the configured local hook run verification at commit/push boundaries; neither prescribes a construction sequence or smoke test | OMITTED | none | — | The verification gate checks a finished working tree; it does not require vertical-slice order, continuous integration after every change, or a smoke test. |
| Picky static analysis with zero warnings; linters catch code that compiles but is wrong | PARTLY — formatter, lint, type-check and tests are in the gate; they cannot establish all semantic correctness | DELETED | gate script and config | `scripts/verify.sh`; `Cargo.toml`; `package.json` | — |

## Testing

| Claim worth keeping | Already enforced by harness? (cite mechanism) | Delta | Enforcement mechanism | Path | Or: deliberately omitted + why |
|---|---|---|---|---|---|
| A reported bug first gets an exposing test, then the fix; keep a useful regression check | NO — the test-design skill orders criterion and oracle before implementation; the completion guidance addresses reproductions and retained regression checks | KEPT | skill and workflow | `.omp/skills/test-design/SKILL.md`; `docs/knowledge/workflow/definition-of-done.md` | — |
| Build the model first — decision tables, state graphs, domain partitions with on-points and off-points, transition-pair sequences — then select tests from it; random sweeps supplement but never replace boundary cases | NO | KEPT | skill | .omp/skills/test-design/SKILL.md | — |
| Coverage is evidence of selected obligations, never a target: sensitizable paths only, criterion-to-test mapping is the completeness claim (d01, d02) | NO | KEPT | skill | .omp/skills/test-design/SKILL.md | — |
| Stop when the named criteria and relevant obligations are met, not by test count or coverage percentage; only an attested metric may gate (d12) | NO — completion guidance names criteria and evidence; no metric attester runs in the gate (d23) | KEPT | workflow | `docs/knowledge/workflow/definition-of-done.md` | — |
| Classify escaped defects, use their pattern to guide future obligations, and assess severity in context | NO | KEPT | Workflow concept | `docs/knowledge/workflow/defect-taxonomy.md` | — |

## Refactoring

| Claim worth keeping | Already enforced by harness? (cite mechanism) | Delta | Enforcement mechanism | Path | Or: deliberately omitted + why |
|---|---|---|---|---|---|
| Refactoring happens inside the construction loop when a structural obstacle matters; behavior-preserving changes use small, checked steps | NO | KEPT | skill | `.omp/skills/debt-sweep/SKILL.md` | — |
| Recurring duplicated knowledge, weak domain types, and unclear module responsibility are identified and converted into a local enforcement mechanism where warranted | NO | KEPT | skill | `.omp/skills/debt-sweep/SKILL.md` | — |
| Rust domain quantities use newtypes when primitive representations would permit invalid combinations (d16) | NO — guidance is review-enforced, not a blanket type checker | KEPT | rule and reviewer remit | `.omp/rules/rust-strong-types.md`; `.omp/agents/domain-reviewer.md` | — |

## UI/UX

| Claim worth keeping | Already enforced by harness? (cite mechanism) | Delta | Enforcement mechanism | Path | Or: deliberately omitted + why |
|---|---|---|---|---|---|
| Signifiers over affordances: pan/zoom, clickable markers, layer toggles, and sortable headers must look actionable or users never discover them | NO | KEPT | skill | .omp/skills/ui-work/SKILL.md | — |
| Feedback thresholds: under 0.1 s feels live, 0.1–1 s is tolerated, over 1 s needs a loading state while the rest of the UI stays alive | NO | KEPT | skill | .omp/skills/ui-work/SKILL.md | — |
| Knowledge in the world: active filters, layer, zoom, and legend stay visible; visual hierarchy rank-orders importance; labels make the user's first guess correct and every wrong guess is cheap to back out of | NO | KEPT | skill | .omp/skills/ui-work/SKILL.md | — |
| Navigation is the site: the trunk test (site ID, page name, sections, you-are-here, search) runs on a real rendered screen | PARTLY — UI work calls for real-surface review, but no gate auto-invokes it and the agent checklist does not contain the full trunk test | KEPT | skill and agent definition | `.omp/skills/ui-work/SKILL.md`; `.omp/agents/ui-reviewer.md` | — |
| Prevent errors by constraint and responsive enabling rather than confirm dialogs; make dangerous actions undoable; disclose options progressively instead of dumping every control on screen | NO | KEPT | skill | .omp/skills/ui-work/SKILL.md | — |
| Complexity is acceptable, confusion is not: preserve required capability while making the model legible | NO | KEPT | design decision and UI guidance | `docs/knowledge/decisions/d15-complexity-vs-simplicity.md`; `.omp/skills/ui-work/SKILL.md` | — |
| Usability testing with about three users, one morning a month, debriefed same day; when testing reveals confusion, resist adding explanations | NO | OMITTED | none | — | The project has no recurring user-study program. Instructor feedback, a demo video, and expert review are not equivalent to observed usability testing. |
| Accessibility after confusion is fixed: contrast, labels, headings, keyboard operability, text enlargement, and no reliance on color alone | NO | KEPT | skill | .omp/skills/ui-work/SKILL.md | — |

## Performance

| Claim worth keeping | Already enforced by harness? (cite mechanism) | Delta | Enforcement mechanism | Path | Or: deliberately omitted + why |
|---|---|---|---|---|---|
| Performance is design-stage work, not an add-on (d13): async DB access, pooled connections, and batched queries are structure, not tunables — avoid performance-hostile designs, then tune | NO | KEPT | skill | .omp/skills/performance-budget/SKILL.md | — |
| Minimum/maximum information principles: responses avoid incidental promises and clients express intent so implementations retain optimization freedom | NO | KEPT | architecture guidance and design-review skill | `docs/knowledge/architecture/interface-information-budget.md`; `.omp/skills/design-review/SKILL.md` | — |
| Classify state at design time — exclusive per-request, read-only shared, shared-for-write minimal — with transactional interfaces and invariants at commit | NO | KEPT | architecture guidance and design-review skill | `docs/knowledge/architecture/data-classification.md`; `.omp/skills/design-review/SKILL.md` | — |
| Never guess about performance: claims cite measurements of the served path, preferring deterministic metrics when one gates (d23) | NO — the area-detail p95 attestation is run on demand against a populated dataset, not in the gate | KEPT | skill and computation | `.omp/skills/performance-budget/SKILL.md`; `docs/knowledge/computations/bench-area-api-attestation.md` | — |
| No undefined-behaviour contracts for speed: `unsafe_code` forbidden, panics only for detected bugs, invalid states unrepresentable | PARTLY — workspace lints forbid unsafe; panic use and type design remain code-review obligations (d16) | DELETED | workspace lint config and rule | `Cargo.toml`; `.omp/rules/rust-strong-types.md` | — |
| Cache only in response to a measured need; retain PostgreSQL as the source of truth | NO | KEPT | Architecture concept | docs/knowledge/architecture/foreclosure-list.md | — |

## Commit contract

| Claim worth keeping | Already enforced by harness? (cite mechanism) | Delta | Enforcement mechanism | Path | Or: deliberately omitted + why |
|---|---|---|---|---|---|
| Commits use an imperative summary of at most 50 characters and a body explaining why, how, and effects | NO | KEPT | AGENTS.md | AGENTS.md | — |
