---
type: Workflow
title: Role Map
description: Available project roles, their documented triggers, and the output expected when they are used.
tags: [workflow, roles, delegation]
status: draft
generated: { by: oh-my-pi/openai-codex-gpt-6-luna, at: 2026-10-12T00:00:00Z }
---

# Roles

The main session is both orchestrator and implementer. Bundled agents are used
as shipped; the two project agents exist only where the bundled set has no
counterpart.

| Role | Trigger | Tools | Alias | Output contract |
| --- | --- | --- | --- | --- |
| Main session | Always | all | session default | Working tree change, gate result, log entry |
| `scout` (bundled) | Code or corpus territory is not yet mapped | read, grep, glob, web_search | `@smol` | Compressed context: files, symbols, line ranges |
| `reviewer` (bundled) | Before a non-trivial change is committed, when requested by the workflow | read, grep, glob, bash | `@slow` | Falsification findings, each with a file and line |
| `security-reviewer` (bundled) | Change touches ROM bytes, input parsing, SQL, or the HTTP surface, when requested | read, grep, glob | `@slow` | Vulnerability findings with evidence |
| `task` (bundled) | A slice is self-contained and mechanical enough to delegate | all | `@task` | Patch plus a summary of what changed |
| `sonic` (bundled) | Strictly mechanical bulk edits or data collection | all | `@tiny` | Patch or collected values |
| `domain-reviewer` (project) | Any change to extraction logic, encounter modelling, area, or item data | read, grep, glob | `@slow` | Correctness findings against the shipped source documents |
| `ui-reviewer` (project) | Any user-interface change | read, grep, glob, browser | `@slow` | Findings from the running surface, not from the source |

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
