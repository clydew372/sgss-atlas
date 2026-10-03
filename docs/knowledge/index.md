---
okf_version: "0.2"
---

# SGSS Atlas — Knowledge Bundle

Everything durable about the project lives in this bundle. Use the task routes
below to find a starting concept, then follow its links and directory index for
detail.

# Navigate by need

* **Understand the shipped product** — start with the [System Concept](system-concept.md), then follow its [requirements](requirements/) and [serving architecture](architecture/).
* **Import or change area data behavior** — read [R-02](requirements/r02-area-encounters.md), its [domain model](models/area-encounters.md), and [Dataset Ingestion and Area Serving](architecture/dataset-ingestion-and-area-serving.md).
* **Change a project process** — use the [workflow index](workflow/) to find triggers, owners, and completion checks.
* **Check a performance claim** — read the [Performance Budget](architecture/performance-budget.md) and run its linked [attestation](computations/).

[README.md](/README.md) covers local startup and producer data import. [AGENTS.md](/AGENTS.md) lists repository commands and verification gates.

# How the project works

* [Workflow](workflow/) - roles, artifact triggers, completion rules, defect taxonomy, and bundle policy.
* [Decisions](decisions/) - binding trade-offs and their enforcement mechanisms.
* [Suppressions](suppressions/) - recorded lint exceptions and their reasons.

# Evidence and models

* [Models](models/) - domain partitions and state transitions used to derive checks.
* [Audits](audits/) - reference-corpus claims retained, omitted, or already enforced.
* [Computations](computations/) - sanctioned, reproducible measurements and invariants.
* [Prototypes](prototypes/) - measurement-backed results that settled design questions.
