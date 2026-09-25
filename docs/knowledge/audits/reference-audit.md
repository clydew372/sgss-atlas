---
type: Reference Audit
title: Reference corpus audit
description: Coverage matrix distilling the seven audited reference corpora (plus the commit contract) into claims kept, deleted as already harness-enforced, or deliberately omitted for SGSS Atlas.
tags: [audit, reference]
status: draft
generated: { by: oh-my-pi/deepseek-v4.1-flash, at: 2026-09-22T00:00:00Z }
sources:
  - id: req
    resource: "scope: authoring-workstation corpus digest; outside this repository at /home/clydew372/MEGA/software-requirements/SUMMARY.md"
    title: Software Requirements corpus (Wiegers and Beatty digest)
  - id: arch
    resource: "scope: authoring-workstation corpus digest; outside this repository at /home/clydew372/MEGA/software-architecture/SUMMARY.md"
    title: Software Architecture corpus (Richards and Ford digest)
  - id: construction
    resource: "scope: authoring-workstation corpus digest; outside this repository at /home/clydew372/MEGA/code-complete/SUMMARY.md"
    title: Code Complete corpus
  - id: testing
    resource: "scope: authoring-workstation corpus digest; outside this repository at /home/clydew372/MEGA/software-testing/SUMMARY.md"
    title: Software Testing corpus (Beizer-derived)
  - id: refactoring
    resource: "scope: authoring-workstation corpus digest; outside this repository at /home/clydew372/MEGA/refactoring/SUMMARY.md"
    title: Refactoring corpus (Fowler digest)
  - id: uiux
    resource: "scope: authoring-workstation book library; outside this repository at /mnt/data12/library/books/design"
    title: Interface design books (Norman, Tidwell, Krug)
  - id: performance
    resource: "scope: authoring-workstation book library; outside this repository at /mnt/data12/library/books/reference/Fedor G. Pikus - The art of writing efficient programs.pdf"
    title: "The Art of Writing Efficient Programs, Chapter 12, pp.394-424"
  - id: commits
    resource: "scope: authoring-workstation harness checkout; outside this repository at /home/clydew372/MEGA/claude/CONTRIBUTING.md"
    title: Commit and pull-request contract
---

Method: each row is a claim selected from one corpus audit as high-value for this project (solo developer plus LLM agents; Rust/Axum/PostgreSQL backend, TypeScript browser frontend, and the producer-owned ROM-extraction pipeline in sibling `sgss-data`; course grade on functionality, UI, data integration, code organization, git history, testing, report, demo video). `DELETED` means the harness already enforces it — the claim is never restated in a project artifact. `KEPT` means it is adopted with a mechanism and path. `OMITTED` means deliberately not adopted, with the reason stated. Skills, rules, hooks, and agent definitions named below ride the harness discovery and TTSR engines, which are already enforced; the delta is the content, not the engine.

## Requirements

|Claim worth keeping|Already enforced by harness? (cite mechanism)|Delta|Enforcement mechanism|Path|Or: deliberately omitted + why|
|---|---|---|---|---|---|
|A requirement is valid only if verifiable: every feature names objective evidence, and vague quality words (fast, easy, interactive) become fit criteria — condition, measurement, threshold, context|NO (d06 settles representation as concepts only)|KEPT|AGENTS.md line|docs/knowledge/workflow/definition-of-done.md|—|
|Elicitation is probing, not transcription: the vague brief is decomposed into business, user, and functional levels, with symptoms, exceptions, and obsolete procedures exposed|NO|KEPT|skill|.omp/skills/requirement-elicitation/SKILL.md|—|
|Stable requirement IDs are the joining keys: commits, code, and tests reference the same durable ID, and links are recorded when work completes, not when planned|NO|KEPT|AGENTS.md line|docs/knowledge/workflow/artifact-map.md|—|
|Mandatory items are separated from discretionary before sequencing; dependency order overrides priority labels; vertical slices (schema + API + UI) are planned and traced together|NO|KEPT|AGENTS.md line|AGENTS.md|—|
|Risks are condition-consequence statements with an owner; unproven technology (ROM parsing, novel crates) automatically scores highest risk and is mitigated at design review, not discovered at the demo|NO|KEPT|skill|.omp/skills/design-review/SKILL.md|—|
|The expectation gap shrinks only through repeated customer contact points, never one final unveiling|NO|OMITTED|none|—|No recurring customer pool on a solo course project; instructor milestone feedback and the graded demo video are the contact points, a human cadence the harness cannot automate.|

## Architecture

|Claim worth keeping|Already enforced by harness? (cite mechanism)|Delta|Enforcement mechanism|Path|Or: deliberately omitted + why|
|---|---|---|---|---|---|
|Change-cost is the proxy for architectural significance: early ceremony only for expensive-to-reverse choices (Postgres schema, API contracts, extraction pipeline, static-vs-served frontend split); cheap-to-reverse tweaks get speed|NO|KEPT|skill|.omp/skills/design-review/SKILL.md|—|
|A decision is recorded only if it passes the significance filter, then logged as a decision concept with why, rejected alternatives, and supersede links (d08)|NO|KEPT|AGENTS.md line|docs/knowledge/decisions/index.md|—|
|Driving characteristics are kept to a top three and composites are decomposed (testability → injected handlers and service seams, deployability → release units), never asserted wholesale|NO|KEPT|AGENTS.md line|docs/knowledge/architecture/testability-provisions.md|—|
|Layer rules become automated fitness functions: handler → service → persistence layers stay closed, sinkhole pass-throughs fail the check, run per push|NO|OMITTED|none|—|No layer boundary exists yet: the API is a single crate with one handler module, and a fitness function over a boundary that has not been drawn would be a check that passes vacuously. The check lands in the work item that first splits handler from persistence, recorded as a `Workflow Decision` then.|

## Construction

|Claim worth keeping|Already enforced by harness? (cite mechanism)|Delta|Enforcement mechanism|Path|Or: deliberately omitted + why|
|---|---|---|---|---|---|
|Design is an explicit activity whose single job is managing complexity; boundaries and the API contract are sketched before coding|YES — six-phase loop: scope, research, and decompose precede implement|DELETED|AGENTS.md line|AGENTS.md|—|
|Cohesion and complexity (nesting, decision points), not line counts, size routines; complexity metrics flag the worst offenders for review, they do not gate|NO|KEPT|config key|clippy.toml|—|
|All external input (HTTP bodies, ROM bytes) is untrusted: parsed into strong types at the boundary and rejected early; assertions are only for internal never-happens invariants|NO|KEPT|rule|.omp/rules/rust-strong-types.md|—|
|One program-wide correctness-vs-robustness policy (reject malformed input vs serve partial results), stated once and applied identically across handlers and the extraction job|NO|KEPT|AGENTS.md line|AGENTS.md|—|
|Pseudocode Programming Process: design each routine in reviewed intent-level pseudocode, then grow code beneath it|NO|OMITTED|none|—|Research and decompose phases plus the design-review skill already produce reviewable design before code; a separate pseudocode artifact would duplicate the plan.|
|No single defect-detection technique exceeds ~75%; inspections in fresh-context sessions find different defects than tests and must be combined with them|YES — bundled reviewer and security-reviewer agents via delegation gates; independence per d05|DELETED|agent definition|.omp/agents/domain-reviewer.md|—|
|Write tests first to surface requirement ambiguity before the schema is baked into migrations|YES — d04: same-turn implement-and-verify wins|DELETED|AGENTS.md line|docs/knowledge/decisions/d04-oracle-first-vs-same-turn-verify.md|—|
|Fix the root cause, never the symptom; debugging is hypothesis-and-test, and the first fix is wrong more than half the time|YES — harness rule: fix the source, never suppress the symptom|DELETED|AGENTS.md line|AGENTS.md|—|
|Integrate incrementally, never big-bang: backend, frontend, and pipeline joined one piece at a time over an always-buildable heartbeat with a smoke test|NO|KEPT|validator/attester script|.github/workflows/ci.yml|—|
|Picky static analysis with zero warnings; linters catch code that compiles but is wrong|YES — mandatory formatter + linter + type-checker floor at maximum profile|DELETED|config key|Cargo.toml [workspace.lints]|—|

## Testing

|Claim worth keeping|Already enforced by harness? (cite mechanism)|Delta|Enforcement mechanism|Path|Or: deliberately omitted + why|
|---|---|---|---|---|---|
|Done means acceptable residual risk, not zero bugs: the report states what was NOT tested and names the nightmares that were closed|NO|KEPT|AGENTS.md line|docs/knowledge/workflow/definition-of-done.md|—|
|Suites wear out (pesticide paradox): cases are pruned when their contract disappears and refreshed as the model evolves (d03)|NO|KEPT|skill|.omp/skills/test-design/SKILL.md|—|
|Build the model first — decision tables, state graphs, domain partitions with on-points and off-points, transition-pair sequences — then select tests from it; random sweeps supplement but never replace boundary cases|NO|KEPT|skill|.omp/skills/test-design/SKILL.md|—|
|Coverage is evidence of selected obligations, never a target: C1+C2 minimum, sensitizable paths only, criterion-to-test mapping is the sole completeness claim (d01, d02)|NO|KEPT|skill|.omp/skills/test-design/SKILL.md|—|
|Stop by explicit risk acceptance, not test count or coverage percentage; metrics allocate attention, they do not gate (d12)|NO|KEPT|AGENTS.md line|docs/knowledge/workflow/definition-of-done.md|—|
|The defect taxonomy chooses techniques and triages severity contextually: demo-impacting defects outrank cosmetic ones|NO|KEPT|AGENTS.md line|docs/knowledge/workflow/defect-taxonomy.md|—|

## Refactoring

|Claim worth keeping|Already enforced by harness? (cite mechanism)|Delta|Enforcement mechanism|Path|Or: deliberately omitted + why|
|---|---|---|---|---|---|
|Two hats strictly separate: behavior changes are proved by new tests; structure changes keep existing tests green|YES — harness two-hats separation (refactor vs feature)|DELETED|AGENTS.md line|AGENTS.md|—|
|Refactor in small, saved, retested steps on a healthy mainline; never start from a red bar|YES — commit contract at ~/MEGA/claude/CONTRIBUTING.md, checked per commit|DELETED|hook|.githooks/pre-commit|—|
|Refactoring is opportunistic inside feature work (preparatory, comprehension, litter-pickup), never a reserved phase; large moves go by expand-contract increments; stable frozen code is left alone|NO|KEPT|skill|.omp/skills/debt-sweep/SKILL.md|—|
|Duplicated domain rules across the Rust pipeline, Axum API, and TypeScript client multiply change cost and drift apart; single-source them|NO|KEPT|skill|.omp/skills/debt-sweep/SKILL.md|—|
|Primitive obsession: species IDs, versions, and coordinates become newtypes/value objects so invalid combinations do not compile in Rust or TS (d16)|NO|KEPT|rule|.omp/rules/rust-strong-types.md|—|
|A reported bug first gets an exposing test, then the fix; the regression test stays in the suite|YES — verify-phase bug protocol: reproduce, fix, keep the regression test|DELETED|AGENTS.md line|AGENTS.md|—|

## UI/UX

|Claim worth keeping|Already enforced by harness? (cite mechanism)|Delta|Enforcement mechanism|Path|Or: deliberately omitted + why|
|---|---|---|---|---|---|
|Signifiers over affordances: pan/zoom, clickable markers, layer toggles, and sortable headers must look actionable (cursor, shape, hover and selected state) or users never discover them|NO|KEPT|skill|.omp/skills/ui-work/SKILL.md|—|
|Feedback thresholds: under 0.1 s feels live, 0.1–1 s is tolerated, over 1 s needs a loading state while the rest of the UI stays alive|NO|KEPT|skill|.omp/skills/ui-work/SKILL.md|—|
|Knowledge in the world: active filters, layer, zoom, and legend stay visible; visual hierarchy rank-orders importance; labels make the user's first guess correct and every wrong guess is cheap to back out of|NO|KEPT|skill|.omp/skills/ui-work/SKILL.md|—|
|Navigation is the site: the trunk test (site ID, page name, sections, you-are-here, search) runs on a real rendered screen|NO — real-surface verification is harness-enforced (d10), but the trunk-test checklist itself is not yet codified|KEPT|agent definition|.omp/agents/ui-reviewer.md|—|
|Prevent errors by constraint and responsive enabling rather than confirm dialogs; make dangerous actions undoable; disclose options progressively instead of dumping every control on screen|NO|KEPT|skill|.omp/skills/ui-work/SKILL.md|—|
|Complexity is acceptable, confusion is not: never strip capability (layers, filters, columns) to "simplify" — make the model legible instead|NO|KEPT|AGENTS.md line|AGENTS.md|—|
|Usability testing with about three users, one morning a month, debriefed same day; when testing reveals confusion, resist adding explanations|NO|OMITTED|none|—|No recurring user pool on a solo course project; the demo video, instructor feedback, and the ui-reviewer real-surface pass substitute for observed usage.|
|Accessibility after confusion is fixed: contrast, labels, headings, keyboard operability, the text-enlarge test; never rely on color alone — double-encode with shape and text|NO|KEPT|skill|.omp/skills/ui-work/SKILL.md|—|

## Performance

|Claim worth keeping|Already enforced by harness? (cite mechanism)|Delta|Enforcement mechanism|Path|Or: deliberately omitted + why|
|---|---|---|---|---|---|
|Performance is design-stage work, not an add-on (d13): async DB access, pooled connections, and batched queries are structure, not tunables — avoid the performance-hostile design, then tune|NO|KEPT|skill|.omp/skills/performance-budget/SKILL.md|—|
|Minimum/maximum information principles: server responses stay terse, clients express intent (existence and count endpoints separate from listings), pagination over return-all|NO|KEPT|AGENTS.md line|docs/knowledge/architecture/interface-information-budget.md|—|
|Classify state at design time — exclusive per-request, read-only shared (Arc'd ROM tables, lock-free), shared-for-write minimal — with one transaction per use case, invariants at commit, and no clone-to-appease-the-borrow-checker|NO|KEPT|AGENTS.md line|docs/knowledge/architecture/data-classification.md|—|
|Never guess about performance: claims cite measurements, and a deterministic metric gates — the encoding path attests 0 allocations per 200 calls where the naive path costs 51,400 (d17)|YES — bench-attest gates allocation counts against the baseline|DELETED|validator/attester script|scripts/bench-attest.ts|—|
|No undefined-behaviour contracts for speed: `unsafe_code` forbidden, panic/unwrap/expect denied, invalid states unrepresentable, a request never aborts the process (d14, d16)|YES — clippy deny set in workspace lints|DELETED|config key|Cargo.toml [workspace.lints]|—|
