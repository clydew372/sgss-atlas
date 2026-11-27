# Workflow

Choose the route matching the work. The [Artifact Map](artifact-map.md) maps
triggers to mechanisms; [Definition of Done](definition-of-done.md) states the
evidence expected at completion.

# Local operations

* [Local development and dataset import](local-development.md) — start Atlas, configure its database and browser, import producer datasets, and diagnose readiness failures.
* [Overworld Map Asset Maintenance](overworld-map-assets.md) — rebuild and validate committed tiles and region geometry from local hack ROMs.
* [Location Table Presentation Asset Maintenance](location-table-presentation-assets.md) — regenerate or verify Pokémon sprites without changing encounter facts.

# Start by trigger

* **Vague ask or new requirement** — [Reference-First Work](reference-reading.md),
  then the requirement-elicitation skill in the [Artifact Map](artifact-map.md).
* **Behavior change or bug** — [Definition of Done](definition-of-done.md) and
  the test-design skill; escaped failures use the [Defect Taxonomy](defect-taxonomy.md).
* **Rust hot path or performance claim** — [Artifact Map](artifact-map.md) and
  the linked performance budget.
* **UI, map, table, filter, or navigation** — [Artifact Map](artifact-map.md)
  for UI work and review triggers.
* **Release or demo** — [Definition of Done](definition-of-done.md) and the
  release skill in the [Artifact Map](artifact-map.md).
* **Edit a knowledge concept, index, or harness artifact** — [Bundle Policy](okf-policy.md).
* **Understand why a project rule exists** — [Decisions](../decisions/) and
  [Reference Corpus Audit](../audits/reference-audit.md).

# Workflow references

* [Role Map](role-map.md) — role selection, output responsibilities, and native configuration ownership.
* [Artifact Map](artifact-map.md) — triggers, mechanisms, and owners.
* [Definition of Done](definition-of-done.md) — completion evidence by change class, linked to the project gate and release contract.
* [Reference-First Work](reference-reading.md) — select and read applicable source chapters.
* [Defect Taxonomy](defect-taxonomy.md) — classify escaped defects and inform future obligations.
* [Bundle Policy](okf-policy.md) — Project rules for what OKF v0.3 leaves open — resource forms, type vocabulary, trust and lifecycle, index and log roles, and maintenance checks.
