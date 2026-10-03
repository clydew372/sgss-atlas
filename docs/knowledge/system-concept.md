---
type: System Concept
title: SGSS Atlas
description: A browser-based data viewer for Sacred Gold and Storm Silver area and encounter facts, consuming the sibling producer's attested datasets.
tags: [system, scope, concept]
status: draft
generated: { by: oh-my-pi/openai-codex-gpt-6-luna, at: 2026-09-24T00:00:00Z }
sources:
  - id: system-concept-block
    resource: "scope: original project brief on the authoring workstation; outside this repository at /home/clydew372/projects/prompt.txt"
    title: Original system concept and project objective
    author: human:clydew372
  - id: course-spec
    resource: "scope: course document on the authoring workstation; outside this repository at /home/clydew372/school/2026-fall/csce3420/CSCE3420_Team_Project.docx"
    title: CSCE 3420 Team Project specification and grading rubrics
    author: human:SayedKhushalShah
  - id: hack-docs
    resource: "scope: the hack's shipped document set in the local ROM library; outside this repository at /mnt/data12/games/roms/Sacred Gold & Storm Silver V1.05/Documents/Pokemon Locations.pdf"
    title: Sacred Gold & Storm Silver Pokémon Locations
    author: human:Drayano
  - id: producer-contract
    resource: "scope: schema-v4 model and conformance attester in the sibling sgss-data repository"
    title: Producer-owned dataset schema and attestation boundary
    author: human:clydew372
---

# Purpose

Sacred Gold and Storm Silver relocate and rebalance game data while their
shipped guides are static documents. Atlas makes a bounded part of that data
browsable in a browser: a user selects a hack, dataset, region, and area, then
inspects published encounter tables and sprites. Producer provenance remains available through the API. Atlas consumes the
complete producer-attested dataset but currently persists and serves only the
area/encounter projection.[^producer-contract]

This is not a geographic map or a general guide in the current implementation:
the browser surface is a set of accessible selectors and compact
Bulbapedia-formatted encounter tables with method sections. Atlas makes no claim that guide text agrees with ROM-derived values.[^hack-docs]

# Users

* **Primary** — players of Sacred Gold or Storm Silver during a playthrough, on desktop or mobile browsers.
* **Secondary** — the CSCE 3420 instructor, evaluating against the course rubric, including deployment, input validation, error handling, testing evidence, git history, a final report, and a demo video.[^course-spec]

# Product boundary

The importer validates the complete schema-versioned dataset through the producer's
version-aware parser and conformance attester. Atlas then atomically publishes
only dataset identity and the area/encounter serving projection in PostgreSQL.
The HTTP API serves dataset selection, region-filtered area lists, and selected
area encounter details; the browser displays slot shares, levels, species/forms,
canonical Bulbagarden Archives icons. Technical provenance and operational status
are API resources, not extra panels on player-facing encounter pages.

The sibling `sgss-data` project owns ROM parsing, extraction, schema, and
attestation. Atlas does not read ROM images or reimplement producer schema. See
[Dataset Ingestion and Area Serving](architecture/dataset-ingestion-and-area-serving.md)
and [R-02](requirements/r02-area-encounters.md) for the contract and acceptance
checks.

# Quality attributes

1. **Data correctness and provenance.** Preserve producer facts and origins; identify known semantic-origin limitations rather than silently repairing them.
2. **Usability and accessibility.** Keep controls operable and understandable across viewport sizes.
3. **Testability and observability.** Make import, persistence, HTTP, and browser outcomes externally verifiable.
4. **Maintainability.** Keep schema ownership and serving responsibilities explicit.
5. **Responsiveness.** Meet measured API budgets; deployment latency remains unverified.
6. **Security.** Validate external input and return deliberate errors. There are no user accounts or password/session surface.

# Risks

* **Producer-source correctness:** conformance verifies schema and invariants, not that each cited source span semantically substantiates a derived value. Known v4 limitations are documented in the ingestion architecture.
* **Scope:** the course evaluates both breadth and depth; the current shipped slice is narrower than the original concept.
* **Provenance:** values without traceable source evidence are not trustworthy.
* **Intellectual property:** ROM images and extracted ROM artwork are not redistributed. The browser bundles canonical Pokémon, method, and time icons downloaded from Bulbagarden Archives and records their source URLs and checksums in local manifests.

# Deliverables

* Browser application, HTTP API, and PostgreSQL schema for the current area/encounter slice.
* Reproducible ROM-to-dataset pipeline owned by sibling `sgss-data`; Atlas consumes its attested output.
* Test and verification evidence, course reports and demo, and incremental git history.[^course-spec]

# Non-goals

* ROM patching, editing, or redistribution; emulator integration or live save-file reading.
* Serving extracted ROM sprites, models, or other artwork. The separately downloaded canonical Bulbagarden chart icons are part of the browser surface.
* Headbutt-tree encounters, excluded by the shipped source document.[^hack-docs]
* RNG, competitive, battle-facility, or walkthrough tooling.
* Items, events, evolutions, trainers, tutors, breeding, or a geographic map in the current Atlas serving/UI slice; see [R-02](requirements/r02-area-encounters.md).

[^hack-docs]: Sacred Gold & Storm Silver Pokémon Locations.
[^course-spec]: CSCE 3420 Team Project specification and grading rubrics.
[^producer-contract]: Version-aware dataset parsing and full-document attestation.
