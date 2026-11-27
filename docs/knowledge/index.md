---
okf_version: "0.3"
title: SGSS Atlas
description: Requirements, architecture, decisions and runbooks for the Sacred Gold and Storm Silver encounter viewer; use it to change, verify or operate Atlas.
---

# SGSS Atlas — Knowledge Bundle

Choose a task below, then open only the linked contract or runbook. Category
indexes preview their direct concepts; implementation links and source
provenance live in the concepts, not in this directory listing.

# By task

* [Run locally or import data](workflow/local-development.md) — startup, environment, publication, and troubleshooting.
* [Understand product scope](system-concept.md) — shipped capabilities, producer ownership, users, and non-goals.
* [Change area and encounter behavior](requirements/r02-area-encounters.md) — observable import, API, and paired-browser obligations; links to the model and serving architecture.
* [Change table presentation](architecture/location-table-formatting.md) — the one uniform table layout, method order, rate cells and sprites, separate from encounter facts.
* [Change map interaction](requirements/r03-overworld-map.md) — region selection, time filtering, and the header, map and encounter-panel layout.
* [Rebuild map assets](workflow/overworld-map-assets.md) — offline builder prerequisites, commands, and validation.
* [Maintain table sprites](workflow/location-table-presentation-assets.md) — Pokémon sprite sources and offline validation, not encounter extraction.
* [Change build identity](requirements/r01-version-endpoint.md) — running binary identity and its verification oracle.
* [Review performance evidence](architecture/performance-budget.md) — metrics, thresholds, measured scope, and attestation links.
* [Work on the project](workflow/) — work triggers, completion evidence, and required reference reading.
* [Maintain documentation](workflow/okf-policy.md) — concept ownership, progressive discovery, provenance, and validation limits.
* [Find a rule's rationale](decisions/) — binding trade-offs; the [reference audit](audits/reference-audit.md) maps adopted claims to their mechanisms.

# Browse the bundle

* [Requirements](requirements/) — observable contracts, oracles, and acceptance checks.
* [Models](models/) — domain partitions and state transitions used to derive checks.
* [Architecture](architecture/) — ownership, API and presentation contracts, and measured constraints.
* [Decisions](decisions/) — binding trade-offs and their enforcement paths.
* [Workflow](workflow/) — work triggers, roles, completion evidence, and bundle policy.
* [Computations](computations/) — sanctioned measurements and deterministic attesters.
* [Prototypes](prototypes/) — measurement-backed design results.
* [Suppressions](suppressions/) — checker scopes, individual lint relief, and its justification.
* [Audits](audits/) — external reference claims and their adopted or omitted mechanisms.

# Reading the record

Requirements own observable obligations; models own partitions and transitions;
architecture owns implementation contracts; runbooks own operational steps.
Follow their links instead of duplicating those records.

Concept `status` is a knowledge-review lifecycle, not a feature delivery flag.
Read `sources`, `generated`, and any `verified` entries before treating a claim
as confirmed; [Bundle Policy](workflow/okf-policy.md) defines the project rules.
The [update log](log.md) preserves historical work and measurements, not the
current operating contract.

[README.md](../../README.md) is the repository introduction. [AGENTS.md](../../AGENTS.md)
owns harness instructions, which remain outside the OKF bundle. Verification
commands live in [Definition of Done](workflow/definition-of-done.md#verification-commands).
