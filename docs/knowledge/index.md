---
okf_version: "0.2"
---

# SGSS Atlas — Knowledge Bundle

Start with the route matching the work. Open the linked requirement for the
observable contract; follow its links for model partitions and implementation
detail.

# Start here

* **Understand product scope** — [System Concept](system-concept.md).
* **Import data or change area/encounter APIs** — [R-02](requirements/r02-area-encounters.md), [ingestion and serving architecture](architecture/dataset-ingestion-and-area-serving.md), and the [area encounter model](models/area-encounters.md).
* **Change encounter tables or location fallbacks** — [R-02](requirements/r02-area-encounters.md) and [Location Table Formatting](architecture/location-table-formatting.md); source facts and serving behavior are in the [serving architecture](architecture/dataset-ingestion-and-area-serving.md).
* **Change the overworld map or its assets** — [R-03](requirements/r03-overworld-map.md) and [Overworld Map](architecture/overworld-map.md).
* **Change build identity** — [R-01](requirements/r01-version-endpoint.md) and its [version endpoint model](models/version-endpoint.md).
* **Review performance evidence** — [Performance Budget](architecture/performance-budget.md) and the linked [attestations](computations/).
* **Change project process, tests, or requirements** — [Workflow](workflow/).
* **Find the rationale for a project rule** — [Reference Corpus Audit](audits/reference-audit.md) and [Decisions](decisions/).

# Browse the bundle

* [Requirements](requirements/) — observable contracts, oracles, and acceptance checks.
* [Models](models/) — domain partitions and state transitions used to derive checks.
* [Architecture](architecture/) — ownership, API and presentation contracts, and measured constraints.
* [Decisions](decisions/) — binding trade-offs and their enforcement paths.
* [Workflow](workflow/) — work triggers, roles, completion evidence, and bundle policy.
* [Computations](computations/) — sanctioned measurements and deterministic attesters.
* [Prototypes](prototypes/) — measurement-backed design results.
* [Suppressions](suppressions/) — scoped lint relief and its justification.
* [Audits](audits/) — external reference claims and their adopted or omitted mechanisms.

[README.md](/README.md) covers local startup and data import. [AGENTS.md](/AGENTS.md)
lists repository commands and verification gates.
