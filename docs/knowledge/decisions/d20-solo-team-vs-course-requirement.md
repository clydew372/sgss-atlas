---
type: Workflow Decision
title: Solo team, instructor-permitted
description: The team is one human plus LLM agents, explicitly permitted by the instructor in class, despite the course's 2-3 student requirement.
tags: [workflow, decision]
status: draft
generated: { by: oh-my-pi/openai-codex-gpt-6.1-sol, at: 2026-10-12T00:00:00Z }
sources:
  - id: course
    resource: ../system-concept.md
    title: Course source and product/project scope
  - id: permission
    resource: "scope: human-reported instructor permission given in class, recorded in this decision on 2026-09-22; no separate written waiver is available in this repository"
    title: Reported solo-team permission
  - id: human-gates
    resource: ../../../AGENTS.md
    title: Required human approvals
---

## Winner

Solo wins: the team is one human plus LLM agents, and the instructor explicitly permitted this in class, so the course's 2-3 student and multiple-committer requirement is waived for this project. All roles — author, reviewer, releaser — map onto one human with agent support rather than being split across students.

## How the loser's purpose survives

The requirement's purpose (multiple perspectives and shared workload) survives structurally: independent fresh-context review comes from d05's reviewer agents, and the multi-perspective trail is visible in git history and the knowledge bundle, which record who decided what and when.

## Enforced where

[AGENTS.md](../../../AGENTS.md#human-gates) requires human approval at the
named gates. It does not independently prove the instructor's waiver or require
exactly one approver. The class permission is a reported source fact; the
solo-team arrangement remains the recorded decision.
