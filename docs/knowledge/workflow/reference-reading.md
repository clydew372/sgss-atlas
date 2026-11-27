---
type: Workflow
title: Reference-First Work
description: Mandatory selection and reading of source chapters before an agent begins a task.
tags: [workflow, references]
status: draft
generated: { by: oh-my-pi/deepseek-v4.1-flash, at: 2026-10-03T00:00:00Z }
sources:
  - id: reference-audit
    resource: ../audits/reference-audit.md
    title: Reference corpus audit
---

# Reference-first work

Before doing substantive work on any assigned task or delegated slice, each
agent classifies its scope against the [Reference Audit](../audits/reference-audit.md),
then reads the relevant chapter or chapters from every applicable source listed
there. The audit is the source of truth for available sources and their
locations. Use each source's contents/index to select chapters, then read those
chapters; a book-level summary or skill file is not a substitute. Cross-cutting
work requires coverage of each applicable area. This applies to the main session,
reviewers, and delegated agents, not only the implementer.

If no chapter is relevant, the agent records the closest applicable source and
why its chapter does not apply. If the cited source or chapter is inaccessible,
the agent stops before substantive work and reports the missing source; it does
not infer chapter contents from the audit. The work summary identifies each
source and chapter read. When delegating, include this rule and any known
applicable source mapping in the task context; each delegate reads the material
itself.

## Select sources by work area

Use the corresponding source IDs in the audit. Multiple areas can apply to one
task.

| Work area | Audit source | Use when |
| --- | --- | --- |
| Requirements | `req` | Eliciting, changing, tracing, or validating needs and acceptance criteria. |
| Architecture | `arch` | Boundaries, interfaces, data ownership, or choices expensive to reverse. |
| Construction | `construction` | Implementing or changing production code, build configuration, or project workflow. |
| Testing | `testing` | Designing, changing, or evaluating tests and verification strategy. |
| Rust code | `rust` | Writing or reviewing Rust, its lint table, error handling, docs or crate layout; read the checklist and the chapter for each item touched. |
| Refactoring | `refactoring` | Changing internal structure while preserving observable behavior. |
| UI/UX | `uiux` | Changing screens, maps, tables, filters, or navigation. |
| Performance | `performance` | Hot paths, resource budgets, or performance claims. |
| Commit contract | `commits` | Preparing a commit or pull request; this source is a contribution guide, not a book chapter. |

Read only the chapters relevant to the actual task, not an entire corpus by
default. For a narrow implementation, for example, select the relevant
construction chapter and add testing, architecture, or performance chapters
when the task crosses those boundaries. For task types not named above, identify
the closest area from the audit before proceeding.
