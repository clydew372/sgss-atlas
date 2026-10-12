---
type: Workflow
title: Role Map
description: Available project roles, their documented triggers, and the output expected when they are used.
tags: [workflow, roles, delegation]
status: draft
generated: { by: oh-my-pi/openai-codex-gpt-6.1-sol, at: 2026-10-12T00:00:00Z }
sources:
  - id: domain-review
    resource: ../../../.omp/agents/domain-reviewer.md
    title: Domain reviewer remit and configured tools
  - id: ui-review
    resource: ../../../.omp/agents/ui-reviewer.md
    title: UI reviewer remit and configured tools
  - id: allocation
    resource: ../../../.omp/config.yml
    title: Project settings leave model allocation global
  - id: bundled-roles
    resource: "scope: active oh-my-pi harness agent inventory; bundled role availability and tools depend on the installed harness, not this repository"
    title: Bundled delegation roles
---

# Roles

The main session is orchestrator and implementer. Choose a role by the work,
then supply the contract and relevant sources. Tool permissions and model
aliases belong to the native role definition or installed harness; this map
does not maintain a second configuration.

| Role | Use when | Output contract |
| --- | --- | --- |
| Main session | Always; owns integration and evidence | Working-tree change, exercised verification, log entry |
| `scout` (bundled) | Read-only research in genuinely unmapped code or corpus territory | Compressed context: files, symbols, line ranges |
| `reviewer` (bundled) | An adversarial code/quality pass is requested | Evidence-backed findings with file and line |
| `security-reviewer` (bundled) | A security pass over parsing, SQL, or HTTP boundaries is requested | Vulnerability findings with evidence |
| `second-opinion` (bundled) | An architecture/boundary choice warrants independent reasoning | Verdict on the supplied decision and alternatives |
| `task` (bundled) | A self-contained implementation or documentation slice is delegated | Patch and concrete change/evidence report |
| `sonic` (bundled) | Strictly mechanical bulk edits or data collection | Patch or collected values |
| [`domain-reviewer`](../../../.omp/agents/domain-reviewer.md) (project) | Extraction, table-layout, encounter-model, area/item, or dataset changes | Correctness findings against shipped source documents |
| [`ui-reviewer`](../../../.omp/agents/ui-reviewer.md) (project) | Any user-interface change | Findings from the running surface, not just source |

# Independence

Review is intended to run in a separate agent context with an adversarial
remit: attack assumptions and hunt defects, not audit style. A fresh context
reduces shared reasoning but cannot prove independence or establish provider
diversity. The generic reviewer is available for non-trivial changes; specialist
roles have the explicit triggers in the table. None is an automatic CI gate.

Provider diversity depends on global model allocation, not this project. It is
recorded as an assumption in the [Artifact Map](artifact-map.md), not guaranteed
by the role definitions.

# Boundaries

Planning owns requirements, risks, and priorities. Architecture owns the
decisions recorded as expensive to reverse. Implementation owns expression.
Review owns falsification. An agent that finds a defect outside its boundary
reports it rather than fixing it silently.
