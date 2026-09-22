---
type: Workflow
title: Role Map
description: Which agent plays which role, what fires it, and what it must return.
tags: [workflow, roles, delegation]
status: draft
generated: { by: oh-my-pi/deepseek-v4.1-flash, at: 2026-09-22T00:00:00Z }
---

# Roles

The main session is both orchestrator and implementer. Bundled agents are used
as shipped; the two project agents exist only where the bundled set has no
counterpart.

| Role | Trigger | Tools | Alias | Output contract |
| --- | --- | --- | --- | --- |
| Main session | Always | all | session default | Working tree change, gate result, log entry |
| `scout` (bundled) | Code or corpus territory is not yet mapped | read, grep, glob, web_search | `@smol` | Compressed context: files, symbols, line ranges |
| `reviewer` (bundled) | Before any non-trivial change is committed | read, grep, glob, bash | `@slow` | Falsification findings, each with a file and line |
| `security-reviewer` (bundled) | Change touches ROM bytes, input parsing, SQL, or the HTTP surface | read, grep, glob | `@slow` | Vulnerability findings with evidence |
| `task` (bundled) | A slice is self-contained and mechanical enough to delegate | all | `@task` | Patch plus a summary of what changed |
| `sonic` (bundled) | Strictly mechanical bulk edits or data collection | all | `@tiny` | Patch or collected values |
| `domain-reviewer` (project) | Any change to extraction logic, encounter modelling, area, or item data | read, grep, glob | `@slow` | Correctness findings against the shipped source documents |
| `ui-reviewer` (project) | Any change to the map or the data tables | read, grep, glob, browser | `@slow` | Findings from the running surface, not from the source |

# Independence

Review runs as a separate agent in a fresh context with an adversarial remit:
attack assumptions and hunt defects; never audit style. Self-review inside the
authoring context does not count as review.

Provider diversity is a property of the global model allocation, not of this
project. It is recorded as an assumption in
[Artifact Map](artifact-map.md), not re-derived per project.

# Boundaries

Planning owns requirements, risks, and priorities. Architecture owns the
decisions recorded as expensive to reverse. Implementation owns expression.
Review owns falsification. An agent that finds a defect outside its boundary
reports it rather than fixing it silently.
