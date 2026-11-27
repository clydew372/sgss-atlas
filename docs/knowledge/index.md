---
okf_version: "0.3"
title: SGSS Atlas
description: Requirements, architecture, decisions and runbooks for the Sacred Gold and Storm Silver encounter viewer; use it to change, verify or operate Atlas.
---

# SGSS Atlas — Knowledge Bundle

Pick a task and open only the linked concept.

* [Understand product scope](system-concept.md) — users, boundaries and non-goals.
* [Run locally or import data](workflow/local-development.md) — startup, environment and troubleshooting.
* [Check a change](workflow/definition-of-done.md) — completion evidence and verification commands.
* [Change encounter data, API or browser states](requirements/r02-area-encounters.md) — with its [serving architecture](architecture/dataset-ingestion-and-area-serving.md).
* [Change table presentation](architecture/location-table-formatting.md) — layout, method order, rate cells, floor grouping.
* [Change the map or time view](requirements/r03-overworld-map.md) — with its [map architecture](architecture/overworld-map.md).
* [Rebuild map assets or sprites](workflow/presentation-assets.md) — offline builder and sprite commands and their validation.
* [Change build identity](requirements/r01-version-endpoint.md) — `/api/version`.
* [Review performance](architecture/performance-budget.md) — metrics, thresholds and evidence.
* [Find a rule's rationale](workflow/decisions.md) — binding trade-offs and their enforcement.
* [Maintain these docs](workflow/okf-policy.md) — ownership, types, trust and indexes.

# Browse the bundle

* [Requirements](requirements/) — observable contracts, oracles and acceptance checks.
* [Architecture](architecture/) — implementation contracts and measured constraints.
* [Workflow](workflow/) — runbooks, completion evidence, decisions, lint suppressions and bundle policy.

`status` tracks knowledge review, not feature delivery; read `sources`,
`generated` and `verified` before treating a claim as confirmed.
