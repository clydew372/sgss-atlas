---
type: Workflow
title: Artifact Map
description: Every workflow artifact in this project, its trigger, its mechanism, and its owner.
tags: [workflow, artifacts]
status: draft
generated: { by: oh-my-pi/deepseek-v4.1-flash, at: 2026-09-22T00:00:00Z }
---

# Artifacts

Only deltas from the harness baseline are listed. An artifact with no trigger
across a work item is deleted or demoted, and the decision is recorded.

| Artifact | Trigger | Mechanism | Path | Owner role |
| --- | --- | --- | --- | --- |
| Project truth | Always | Injected verbatim into every session | `AGENTS.md` | Main |
| Reference-first work | Every assigned task or delegated slice | Agent directive plus source-selection procedure | `AGENTS.md`; `docs/knowledge/workflow/reference-reading.md` | Every agent |
| Requirement elicitation | A new requirement or a vague ask | Skill body, loaded on demand | `.omp/skills/requirement-elicitation/SKILL.md` | Main |
| Test design | Any behavior change | Skill body | `.omp/skills/test-design/SKILL.md` | Main |
| Performance budget | A hot path or a performance claim | Skill body | `.omp/skills/performance-budget/SKILL.md` | Main |
| Design review | A decision that is expensive to reverse | Skill body | `.omp/skills/design-review/SKILL.md` | Main |
| UI work | Any screen, table, filter, or navigation change | Skill body | `.omp/skills/ui-work/SKILL.md` | Main |
| Release | Cutting a submission or deploy | Skill body | `.omp/skills/release/SKILL.md` | Main |
| Debt sweep | Iteration boundary, or the smell list grows | Skill body | `.omp/skills/debt-sweep/SKILL.md` | Main |
| Producer ROM extraction | Any parser, layout, or extraction change in sibling `sgss-data` | Skill body | `.omp/skills/rom-data-extraction/SKILL.md` | Main |
| Hot-path invariants | Editing Rust under `crates/` | Rulebook rule, plus the encoding attester in the gate | `.omp/rules/rust-hot-path.md` | Main |
| Strong types | Editing Rust types | Rulebook rule, plus the `[workspace.lints]` table | `.omp/rules/rust-strong-types.md` | Main |
| TypeScript names | Editing TypeScript declarations | TTSR rule with `condition` | `.omp/rules/ts-weasel-words.md` | Main |
| Documentation shape | Editing Rust doc comments | TTSR rule with `condition` | `.omp/rules/rust-doc-shape.md` | Main |
| Tautological tests | Any new or changed test | Rulebook rule, plus the `domain-reviewer` remit | `.omp/rules/no-tautological-tests.md` | Main |
| Format boundary | Editing `AGENTS.md`, `.omp/**`, or the bundle | Pre-tool hook, plus the OKF validator | `.omp/hooks/pre/artifact-boundary.ts` | Main |
| Suppression records | Adding any suppression or baseline entry | TTSR rule with `condition`, plus a bundle record | `.omp/rules/no-suppression-without-record.md` | Main |
| Data provenance | Any extracted datum | Rulebook rule, plus the `domain-reviewer` remit | `.omp/rules/data-provenance.md` | Main |
| Domain review | Extraction, encounter, area, or item data changes | Agent definition | `.omp/agents/domain-reviewer.md` | Reviewer |
| UI review | Any user-interface change | Agent definition | `.omp/agents/ui-reviewer.md` | Reviewer |
| Gate command | Before every commit | Command definition | `.omp/commands/gate.md` | Main |
| Sweep command | Iteration boundary | Command definition | `.omp/commands/sweep.md` | Main |
| Release command | Release | Command definition | `.omp/commands/release.md` | Main |
| Non-bypassable gate | Every commit | Git hook running the same commands as CI | `.githooks/pre-commit` | Process |
| Non-bypassable gate | Every push and pull request | CI job | `.github/workflows/ci.yml` | Process |

# Recorded assumption

Provider diversity across the review roles depends on the global model
allocation, which this project does not configure. If the harness resolves
`reviewer` and `domain-reviewer` to the same model family as the authoring
session, the independence claim weakens to fresh-context review only. This is
recorded as an assumption rather than enforced here.
