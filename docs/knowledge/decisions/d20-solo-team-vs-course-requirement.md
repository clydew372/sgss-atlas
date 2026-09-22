---
type: Workflow Decision
title: Solo team, instructor-permitted
description: The team is one human plus LLM agents, explicitly permitted by the instructor in class, despite the course's 2-3 student requirement.
tags: [workflow, decision]
status: draft
generated: { by: oh-my-pi/deepseek-v4.1-flash, at: 2026-09-22T00:00:00Z }
---

## Winner

Solo wins: the team is one human plus LLM agents, and the instructor explicitly permitted this in class, so the course's 2-3 student and multiple-committer requirement is waived for this project. All roles — author, reviewer, releaser — map onto one human with agent support rather than being split across students.

## How the loser's purpose survives

The requirement's purpose (multiple perspectives and shared workload) survives structurally: independent fresh-context review comes from d05's reviewer agents, and the multi-perspective trail is visible in git history and the knowledge bundle, which record who decided what and when.

## Enforced where

The "Human gates" section of `AGENTS.md`, which names exactly one human approver at each gate, matching the permitted solo structure.
