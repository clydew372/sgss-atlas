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
  - id: producer-room-identities
    resource: "scope: sibling sgss-data v9 room crosswalk; mapping commit ea261a0 and current receipt 092268a"
    title: "Pinned Bulbapedia room labels correlated to HGSS map resources and ROM zones"
    author: human:clydew372
---

# Purpose

Atlas presents the currently published Sacred Gold and Storm Silver datasets
through one flat selector of eligible canonical pages and raw non-mapped
slot-bearing zones. A selected page presents page-level entries in their own
table and each visible floor or verified same-chart floor range in a separate
table, with its floor/range heading above the table. Consecutive floors combine
only when complete paired visible facts, dataset/source states, and formats
match; B1F immediately precedes 1F. Sharing a floor-range table never pools
source-zone slots, rates or provenance. Paired ordinary and Headbutt encounter
tables keep differences distinct and make identical published facts comparable
without adding rates. Producer provenance remains inspectable through each
dataset's scoped API. Atlas consumes complete producer-attested datasets but
persists and serves only the area/encounter and canonical-location projection.[^producer-contract]

The browser is an area, canonical-location, and encounter viewer with an
overworld map for choosing outdoor locations; it is not a general game guide.
It automatically uses each hack's publication; there are no version or region
controls. The producer now supplies
source-backed canonical identities for 484 of 540 ROM areas: 252 are linked to
named article sections and 232 to article-level pages; 56 remain unresolved.
The UI renders verified page titles and exact section heading paths, with raw
ROM-name/Zone-ID fallbacks only for unresolved encounter-bearing areas. It does
not infer names from ROM labels, guide aliases, or encounter similarity.
[^room-identities] The displayed tables follow Bulbapedia styling, not its
encounter values. Atlas does not claim that the shipped guide agrees with
ROM-derived facts.[^hack-docs]

# Users

* **Primary** — players of Sacred Gold or Storm Silver during a playthrough, on desktop or mobile browsers.
* **Secondary** — the CSCE 3420 instructor, evaluating against the course rubric, including deployment, input validation, error handling, testing evidence, git history, a final report, and a demo video.[^course-spec]

# Product boundary

The importer applies the producer's version-aware parser and full-document
conformance attester before writing the area/encounter projection and dataset
publication in one PostgreSQL transaction. Historical dataset identities remain
available through scoped API routes. The browser reads each publication and
encounter-presence metadata, then composes the paired display; it does not join
hack facts in the backend. Operational status and source provenance remain API
resources, not panels on the encounter page.

The sibling `sgss-data` project owns ROM parsing, extraction, schema, and
attestation. Atlas does not reimplement producer schema or extract dataset
facts. Its only ROM reader is the offline overworld map builder, which renders
map rasters and region outlines keyed by producer area ids
([d21](decisions/d21-rendered-overworld-vs-bulbapedia-maps.md)).
Read [R-02](requirements/r02-area-encounters.md) and
[R-03](requirements/r03-overworld-map.md) for the behavioral obligations
and [Dataset Ingestion and Area Serving](architecture/dataset-ingestion-and-area-serving.md)
for the API and persistence contract.

1. **Data fidelity.** Preserve producer facts and origins; disclose known
   semantic-origin limitations instead of repairing them. Cross-hack display
   matching does not change producer data.
2. **Usability and accessibility.** Keep the single area control, visible
   publication context, and paired table operable across viewport sizes.
3. **Testability.** Make import, persistence, HTTP, and browser outcomes
   externally verifiable.
4. **Maintainability.** Keep schema ownership explicit and paired composition
   in the browser.
5. **Responsiveness.** Meet recorded local API budgets; deployment latency and
   paired-fetch performance remain unverified.
6. **Security.** Validate external input and return deliberate errors. The
   product has no user accounts or password/session surface.

# Risks

* **Producer-source correctness:** conformance verifies schema and invariants,
  not whether each cited span semantically substantiates its derived value.
  Known semantic-origin findings come from historical schema-v4 artifacts and
  are not claims about current schema-v11 retail artifacts; see the ingestion
  architecture.
* **Scope:** the shipped slice is narrower than the original concept and course
  breadth.
* **Intellectual property:** ROM images and raw ROM models, textures, and
  sprites are not redistributed. The overworld map serves rasters rendered
  offline from the game's map data
  ([d21](decisions/d21-rendered-overworld-vs-bulbapedia-maps.md)); canonical
  Pokémon, method, and time icons from Bulbagarden Archives are presentation
  assets. Both carry source and checksum manifests.

# Deliverables

* Browser application, HTTP API, and PostgreSQL schema for the area/encounter
  slice. ROM-to-dataset extraction and attestation are owned and delivered by
  sibling `sgss-data`, not by Atlas.
* Test and verification evidence, course reports and demo, and incremental git
  history.[^course-spec]

# Non-goals

* ROM patching, editing, or redistribution; emulator integration or live save-file reading.
* Serving raw ROM sprites, models, or textures. Rendered overworld map tiles and the separately downloaded canonical Bulbagarden chart icons are part of the browser surface.
* RNG, competitive, battle-facility, or walkthrough tooling.
* Items, events, evolutions, trainers, tutors, or breeding in the current Atlas serving/UI slice, including item, trainer, or entrance markers on the map; see [R-02](requirements/r02-area-encounters.md) and [R-03](requirements/r03-overworld-map.md).

[^hack-docs]: Sacred Gold & Storm Silver Pokémon Locations.
[^course-spec]: CSCE 3420 Team Project specification and grading rubrics.
[^producer-contract]: Version-aware dataset parsing and full-document attestation.
[^room-identities]: Producer-owned v9 room crosswalk and location audit in sibling
  `sgss-data`, at revisions `ea261a0` and `092268a`.
