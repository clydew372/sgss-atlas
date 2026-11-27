# Workflow

Choose the route matching the work. The [Artifact Map](artifact-map.md) maps
triggers to mechanisms; [Definition of Done](definition-of-done.md) states the
evidence expected at completion.

# Local operations

* [Local development and dataset import](local-development.md) - Start Atlas, configure its database and browser, import producer datasets, and diagnose local readiness failures.
* [Overworld Map Asset Maintenance](overworld-map-assets.md) - Rebuild and validate committed overworld tiles and region geometry from local Sacred Gold and Storm Silver ROMs.
* [Location Table Presentation Asset Maintenance](location-table-presentation-assets.md) - Regenerate or verify the locally served Pokémon menu sprites without changing encounter facts.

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

* [Role Map](role-map.md) - Available project roles, their documented triggers, and the output expected when they are used.
* [Artifact Map](artifact-map.md) - Project work triggers mapped to the native mechanism, its actual enforcement level, path, and owner.
* [Definition of Done](definition-of-done.md) - Completion evidence by change class; use the project gate and release contract rather than duplicating command lists.
* [Reference-First Work](reference-reading.md) - Mandatory selection and reading of source chapters before an agent begins a task.
* [Defect Taxonomy](defect-taxonomy.md) - The trimmed classification every escaped defect is filed under, used to weight the next change's obligations.
* [Bundle Policy](okf-policy.md) - Project rules for what OKF v0.3 leaves open — resource forms, type vocabulary, trust and lifecycle, index and log roles, and maintenance checks.
