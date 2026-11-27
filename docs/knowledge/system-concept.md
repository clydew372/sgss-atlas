---
type: System Concept
title: SGSS Atlas
description: A browser-based data viewer for Sacred Gold and Storm Silver area and encounter facts, consuming the sibling producer's attested datasets.
status: draft
generated: { by: oh-my-pi/anthropic-claude-opus-5-5, at: 2026-11-27T00:00:00Z }
sources:
  - { id: course-spec, resource: "scope: CSCE 3420 Team Project specification on the authoring workstation, /home/clydew372/school/2026-fall/csce3420/CSCE3420_Team_Project.docx" }
  - { id: hack-docs, resource: "scope: the hack's shipped Documents/Pokemon Locations.pdf in the local ROM library" }
  - { id: producer-model, resource: ../../../sgss-data/crates/dataset/src/model.rs }
  - { id: runtime, resource: ../../crates/api/src/main.rs }
  - { id: browser, resource: ../../src/App.tsx }
---

# Purpose

Atlas lets Sacred Gold and Storm Silver players pick a place from an Area
selector or an overworld map and compare both hacks' published wild encounters
([R-02](requirements/r02-area-encounters.md), [R-03](requirements/r03-overworld-map.md)).
It shows producer values and provenance as published and never repairs or
infers source facts. Secondary user: the CSCE 3420 instructor grading the
course project.

# Boundary

The sibling `sgss-data` project owns ROM extraction, schema and attestation.
Atlas validates complete producer documents, stores an area/encounter and
canonical-location projection in PostgreSQL, and serves it over HTTP to a React
browser ([serving architecture](architecture/dataset-ingestion-and-area-serving.md)).
Its only ROM reader is the offline map builder ([d21](workflow/decisions.md)).
Bulbagarden supplies menu sprites and, through the producer's pinned crosswalk,
location names, never encounter facts; the hack's shipped guide is no oracle.

ROM images and raw ROM models, textures and sprites are not redistributed.
Rendered map tiles and downloaded Bulbagarden sprites ship with source and
checksum manifests.

# Qualities

Faithful values with disclosed provenance limits; accessible, responsive
comparison down to 320 px; externally verifiable import, HTTP and browser
behavior; deliberate errors for bad input; local latency targets in the
[Performance Budget](architecture/performance-budget.md). There are no
accounts, passwords or sessions. Deployment latency is unverified.

# Non-goals

Items, events, evolutions, trainers, tutors and breeding are not served, and
the map has no item, trainer, NPC or entrance markers. Also out of scope: ROM
patching or redistribution, emulator or save-file integration, and RNG,
competitive, battle-facility or walkthrough tools.
