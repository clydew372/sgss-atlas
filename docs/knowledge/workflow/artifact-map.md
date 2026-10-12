---
type: Workflow
title: Artifact Map
description: Project work triggers mapped to the native mechanism, its actual enforcement level, path, and owner.
tags: [workflow, artifacts]
status: draft
generated: { by: oh-my-pi/openai-codex-gpt-6.1-sol, at: 2026-10-12T00:00:00Z }
sources:
  - id: instructions
    resource: ../../../AGENTS.md
    title: Work triggers and human gates
  - id: verification
    resource: ../../../scripts/verify.sh
    title: Executed local verification sequence
  - id: ci
    resource: ../../../.github/workflows/ci.yml
    title: CI invocation and installed prerequisites
  - id: roles
    resource: role-map.md
    title: Role selection and native configuration ownership
---

# Artifacts

The map lists project-specific mechanisms and relevant inherited harness
roles. A named skill or rule guides the session; it is not automatically a
CI-enforced check unless the row says so. For completion evidence, use
[Definition of Done](definition-of-done.md).

| Artifact | Trigger | Mechanism / enforcement | Path | Owner role |
| --- | --- | --- | --- | --- |
| Project truth | Every task | Repository instructions | `AGENTS.md` | Main |
| Reference-first work | Every task or delegated slice | Agent directive plus source-selection procedure | `AGENTS.md`; `docs/knowledge/workflow/reference-reading.md` | Every agent |
| Requirement elicitation | New requirement or vague ask | Skill guidance, loaded on demand | `.omp/skills/requirement-elicitation/SKILL.md` | Main |
| Test design | Behavior change | Skill guidance, loaded on demand | `.omp/skills/test-design/SKILL.md` | Main |
| Performance budget | Hot path or performance claim | Skill guidance; only the encoding allocation count is attested in the gate | `.omp/skills/performance-budget/SKILL.md`; `.omp/rules/rust-hot-path.md` | Main |
| Design review | Decision expensive to reverse | Skill guidance, loaded on demand | `.omp/skills/design-review/SKILL.md` | Main |
| UI work | Screen, map, table, filter, or navigation change | Skill guidance and reviewer role; not automatically run by CI | `.omp/skills/ui-work/SKILL.md`; `.omp/agents/ui-reviewer.md` | Main / reviewer |
| Release | Course submission, demo, or deployment | Skill and release command checklist; human accepts residual risk | `.omp/skills/release/SKILL.md`; `.omp/commands/release.md` | Main / human |
| Debt sweep | Iteration boundary, pre-release, or growing smell list | Skill procedure | `.omp/skills/debt-sweep/SKILL.md` | Main |
| Producer ROM extraction | Parser, layout, or extraction change in sibling `sgss-data` | Extraction skill, applicable to producer work | `.omp/skills/rom-data-extraction/SKILL.md` | Producer owner |
| Hot-path invariants | Rust change under `crates/` | Rule is review guidance; encoding allocation count has deterministic attestation | `.omp/rules/rust-hot-path.md`; `scripts/bench-attest.ts` | Main / reviewer |
| Strong types | Rust domain types | Rule guidance; workspace lints enforce language-level restrictions, not domain newtypes | `.omp/rules/rust-strong-types.md`; `Cargo.toml` | Main |
| TypeScript names | TypeScript declarations | TTSR rule guidance | `.omp/rules/ts-weasel-words.md` | Main |
| Rust documentation shape | Rust doc comments | TTSR rule guidance | `.omp/rules/rust-doc-shape.md` | Main |
| Tautological tests | New or changed Rust/TypeScript test | Rule guidance; review is not a universal separate gate | `.omp/rules/no-tautological-tests.md` | Main / reviewer |
| Format boundary | Writes or edits in `AGENTS.md`, harness files, or bundle | Pre-tool hook blocks specified frontmatter mistakes; OKF validator checks bundle structure and targets | `.omp/hooks/pre/artifact-boundary.ts`; `scripts/okf-validate.ts` | Main |
| Suppression records | Lint suppression or baseline change | Edit-time rule guidance plus human-maintained record; no ledger parser in the gate | `.omp/rules/no-suppression-without-record.md`; `docs/knowledge/suppressions/` | Main / reviewer |
| Data provenance | Any extracted datum | Rule and domain-review guidance; producer extraction is outside this repository | `.omp/rules/data-provenance.md`; `.omp/agents/domain-reviewer.md` | Producer owner / reviewer |
| Domain review | Extraction, encounter, area, or item data changes | Conditional specialist reviewer role; review must be requested by workflow | `.omp/agents/domain-reviewer.md` | Reviewer |
| Gate command | Before every commit, per project instructions | Invokes the full verification script | `.omp/commands/gate.md`; `.githooks/pre-commit`; `scripts/verify.sh` | Main |
| Local pre-commit hook | Clones where `core.hooksPath=.githooks` is configured | Runs verification; not activated automatically by the hook file itself | `.githooks/pre-commit` | Process |
| CI gate | Pushes, pull requests, and manual dispatch | Runs verification workflow | `.github/workflows/ci.yml`; `scripts/verify.sh` | Process |

# Recorded assumption

Reviewer roles use fresh contexts, but the repository does not configure model
provider diversity. A role's availability or trigger does not prove it ran;
record actual review findings separately when review was requested.

The CI workflow invokes the same verification script but does not provision
the sibling producer dependency. A checked-in job or hook is a mechanism, not
evidence that a clean checkout passed it; see [local prerequisites](local-development.md#prerequisites).

