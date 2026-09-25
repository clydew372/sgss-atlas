---
okf_version: "0.2"
---

# SGSS Atlas — Knowledge Bundle

Everything durable about this project lives here. Read the entry points below
before starting work; the harness injects only `AGENTS.md`.

# Orientation

* [System Concept](system-concept.md) - the confirmed statement of what is being built, for whom, and what is out of scope.
* [Requirements](requirements/) - the criteria, each carrying its oracle and acceptance checks.
* [Workflow](workflow/) - how the project is built: role map, artifact map, definition of done, defect taxonomy, bundle policy.
* [Decisions](decisions/) - binding resolutions, one per conflict, each naming its winner and its enforcement mechanism.
* [Architecture](architecture/) - the expensive-to-reverse decisions, testability provisions, performance budget, and data classification.
* [Audits](audits/) - what the reference corpora contributed and what was deliberately left out.
* [Models](models/) - the analysis models tests are derived from.
* [Dataset Ingestion and Area Serving](architecture/dataset-ingestion-and-area-serving.md) - the producer boundary and the normalized persistence/API contract for the first data vertical slice.
* [R-02 Area Encounter Data Vertical Slice](requirements/r02-area-encounters.md) - acceptance criteria and consumer boundary for importing and browsing published encounter facts.
* [Area Encounters](models/area-encounters.md) - data lifecycle, API partitions, and browser transitions derived from R-02.
* [Computations](computations/) - attested computations whose values may not be improvised.
* [Prototypes](prototypes/) - measurement-backed answers to design questions that cannot be settled by reasoning.
* [Suppressions](suppressions/) - every lint suppression and baseline entry, with its reason.
