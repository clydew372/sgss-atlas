---
okf_version: "0.2"
---

# SGSS Atlas — Knowledge Bundle

This bundle is the durable project reference. Start with a route below; each
directory index narrows discovery to individual concepts.

# Start here

* **Understand product scope** — [System Concept](system-concept.md).
* **Change service build identity** — [R-01](requirements/r01-version-endpoint.md) and its [version endpoint model](models/version-endpoint.md).
* **Change imported or displayed area data** — [R-02](requirements/r02-area-encounters.md), the [area encounter model](models/area-encounters.md), and the [serving architecture](architecture/dataset-ingestion-and-area-serving.md).
* **Change table presentation or source-style fallbacks** — [Location Table Formatting](architecture/location-table-formatting.md); encounter facts and service contracts stay in the [serving architecture](architecture/dataset-ingestion-and-area-serving.md).
* **Use the overworld map** — [R-03](requirements/r03-overworld-map.md) and the [map architecture](architecture/overworld-map.md) describe region selection and asset generation.
* **Read current performance evidence** — [performance budget](architecture/performance-budget.md) and its linked [attestations](computations/).
* **Change a requirement, test, or project process** — use the [workflow index](workflow/) for triggers and completion evidence.
* **Find how a project rule was derived** — [reference audit](audits/reference-audit.md).

# Browse the bundle

* [Requirements](requirements/) — observable product contracts and their oracles.
* [Models](models/) — domain partitions and state transitions behind checks.
* [Architecture](architecture/) — data ownership, service contracts, testability, and performance constraints.
* [Decisions](decisions/) — binding trade-offs and enforcement paths.
* [Workflow](workflow/) — roles, work triggers, completion evidence, and bundle policy.
* [Computations](computations/) — sanctioned measurements and deterministic attesters.
* [Prototypes](prototypes/) — measurement-backed design results.
* [Suppressions](suppressions/) — scoped lint relief and justification.

[README.md](/README.md) covers local startup and data import. [AGENTS.md](/AGENTS.md)
lists repository commands and verification gates.
