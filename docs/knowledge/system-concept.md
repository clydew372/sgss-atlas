---
type: System Concept
title: SGSS Atlas
description: A browser-based data viewer for Sacred Gold and Storm Silver area and encounter facts, consuming the sibling producer's attested datasets.
tags: [system, scope, concept]
status: draft
generated: { by: oh-my-pi/openai-codex-gpt-6-luna, at: 2026-10-03T00:00:00Z }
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
    resource: "scope: producer-supported model and conformance attester in the sibling sgss-data repository"
    title: Producer-owned dataset schema and attestation boundary
    author: human:clydew372
---

# Purpose

Atlas is a browser viewer for published Sacred Gold and Storm Silver area and
wild-encounter data. Players select an area from one flat selector or the
overworld map, then compare the two published datasets. See [R-02](requirements/r02-area-encounters.md)
for encounter behavior and [R-03](requirements/r03-overworld-map.md) for map
behavior.

The browser preserves producer values, dataset/member provenance, and separate
source facts; matching rows for display does not merge source records. The
[area encounter model](models/area-encounters.md) defines those distinctions.
The [location formatting contract](architecture/location-table-formatting.md)
covers labels, fallbacks, and table layout.

# Product boundary

The sibling `sgss-data` project owns ROM extraction, schema, and attestation.
Atlas validates complete producer documents, then atomically stores and
publishes an area/encounter and canonical-location projection. Scoped API routes
retain access to historical dataset identities; the browser uses the current
publication pair. [Dataset Ingestion and Area Serving](architecture/dataset-ingestion-and-area-serving.md)
is authoritative for persistence and API behavior.[^producer-contract]

Atlas's only ROM reader is the offline overworld-map asset builder. Runtime and
dataset import do not open ROM images. The builder renders the map and producer-
keyed region outlines ([d21](decisions/d21-rendered-overworld-vs-bulbapedia-maps.md)).

Bulbapedia supplies table presentation references, not encounter facts. The
shipped hack guide is not an oracle for Atlas values.[^hack-docs]

# Users

* **Primary:** Sacred Gold and Storm Silver players browsing on desktop or mobile.
* **Secondary:** the CSCE 3420 instructor evaluating the course project.[^course-spec]

# Product qualities

* Preserve producer values and disclose known provenance limitations; do not
  repair or infer source facts.
* Keep paired comparison and map selection accessible and usable across viewport
  sizes.
* Make import, persistence, HTTP, and browser behavior externally verifiable.
* Preserve explicit producer ownership and database-backed publication.
* Meet documented local API targets. Deployment latency and paired-fetch
  performance remain unverified.
* Validate external input and return deliberate errors. Atlas has no account,
  password, or session surface.

# Risks and scope

Producer conformance checks schema and invariants, not whether every cited span
semantically proves its derived value. Known origin findings concern historical
schema-v4 artifacts; they are not claims about current schema-v11 retail data.
See the ingestion architecture for evidence and limits.

The current served slice is area and encounter data, including Headbutt. Items,
events, evolutions, trainers, tutors, and breeding are not served; the map adds
no item, trainer, NPC, or entrance markers. See [R-02](requirements/r02-area-encounters.md)
and [R-03](requirements/r03-overworld-map.md).

ROM images and raw ROM models, textures, and sprites are not redistributed.
Rendered map tiles and separately downloaded canonical Bulbagarden icons are
presentation assets with source/checksum manifests.

# Deliverables

Atlas provides the browser, HTTP API, and PostgreSQL projection. ROM extraction
and attestation belong to `sgss-data`. Verification evidence, course reports,
and the demo are project deliverables.[^course-spec]

# Non-goals

* ROM patching or redistribution, emulator integration, or live save-file reads.
* RNG, competitive, battle-facility, or walkthrough tools.

[^hack-docs]: Sacred Gold & Storm Silver Pokémon Locations.
[^course-spec]: CSCE 3420 Team Project specification and grading rubrics.
[^producer-contract]: Version-aware dataset parsing and full-document attestation.
