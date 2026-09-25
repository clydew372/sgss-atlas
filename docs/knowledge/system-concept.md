---
type: System Concept
title: SGSS Atlas
description: An interactive web map and data browser for the Pokémon Sacred Gold and Storm Silver ROM hacks, built as a CSCE 3420 semester project.
tags: [system, scope, concept]
status: draft
generated: { by: oh-my-pi/deepseek-v4.1-flash, at: 2026-09-22T00:00:00Z }
sources:
  - id: system-concept-block
    resource: "scope: Phase 0 prompt on the authoring workstation; outside this repository at /home/clydew372/projects/prompt.txt"
    title: Phase 0 system concept block and objective
    author: human:clydew372
  - id: course-spec
    resource: "scope: course document on the authoring workstation; outside this repository at /home/clydew372/Documents/CSCE3420_Team_Project.docx"
    title: CSCE 3420 Team Project specification and grading rubrics
    author: human:SayedKhushalShah
  - id: hack-docs
    resource: "scope: the hack's shipped document set in the local ROM library; outside this repository at /mnt/data12/games/roms/Sacred Gold & Storm Silver V1.05/Documents/Pokemon Locations.pdf"
    title: Sacred Gold & Storm Silver Pokémon Locations
    author: human:Drayano
  - id: rom-source
    resource: "scope: decompilation checkout used as the structural reference; outside this repository at /mnt/data12/projects/pokemon-source/hgss/pokemon_gs"
    title: HeartGold/SoulSilver decompilation used as the structural reference for ROM parsing
    author: process:pokeheartgold
---

# Problem

Sacred Gold and Storm Silver relocate and rebalance wild encounters, item
locations, evolutions, and legendary events, and ship that data only as a
folder of PDFs. The shipped `Pokemon Locations` document states outright that
it exists "because it's impossible to view the data within the game itself."
Players on a playthrough therefore consult static documents that are not
spatial, not searchable, and not filterable.[^hack-docs]

SGSS Atlas binds that data to geography: an interactive region map where
selecting an area yields its encounter tables, item locations, evolution
changes, and event requirements, backed by data extracted from the ROM itself
and cross-checked against the shipped documents.[^system-concept-block]

[^hack-docs]: Sacred Gold & Storm Silver Pokémon Locations
[^system-concept-block]: Phase 0 system concept block and objective

# Users

* **Primary** — players of Sacred Gold or Storm Silver mid-playthrough, on
  desktop and mobile browsers.
* **Secondary** — the CSCE 3420 instructor, who evaluates the product against a
  published rubric and is therefore a real user with real acceptance criteria:
  deployment, input validation, error handling, testing evidence, git history,
  a final report, and a demo video.[^course-spec]

[^course-spec]: CSCE 3420 Team Project specification and grading rubrics

# Quality attributes, ranked

1. **Data correctness and provenance.** Every datum traces to a named source;
   a wrong encounter rate is the product failing, not a cosmetic defect.
2. **Usability and accessibility.** Explicitly graded, including HTML and
   accessibility best practices.
3. **Testability and observability.** A graded rubric category, and the
   precondition for agent-driven work.
4. **Code organization and maintainability.** Explicitly graded.
5. **Responsiveness.** Map asset delivery and search latency; real, secondary.
6. **Security.** Input validation and error handling are graded; there are no
   user accounts, so no password or session surface exists.

# Risk class

No safety-critical or memory-unsafe code. No payment, no personal data beyond
what a course deployment collects. The dominant risks are:

* **Extraction correctness.** The data comes from parsing a retail NDS ROM;
  an off-by-one in a table offset produces confidently wrong output.
* **Scope.** A semester project graded on breadth as well as depth.
* **Provenance drift.** Agent-produced data that cannot be traced back to a
  source is worse than no data.
* **Intellectual property.** ROM images and extracted assets must not be
  redistributed; only derived, factual game data is served.

# Deliverable surfaces

1. A deployed browser application.
2. A reproducible ROM-to-dataset extraction pipeline owned by sibling `sgss-data`, consumed by Atlas after conformance attestation.
3. An HTTP API and PostgreSQL schema.
4. A test suite with attached verification evidence.
5. The course documents: proposal report, final report, demo video,
   contribution statement.
6. A git repository whose history shows incremental development.

# Non-goals

* ROM patching, editing, or redistribution.
* Emulator integration or reading live save files.
* Extracted sprites, models, or other copyrighted assets.
* Headbutt-tree encounters, which the source document excludes.
* RNG, competitive, or battle-facility tooling.
* A walkthrough or story guide.
