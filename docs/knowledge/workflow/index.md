# Workflow

Choose the route matching the work. [Definition of Done](definition-of-done.md)
states the evidence expected at completion and the commands that produce it.

# Local operations

* [Local development and dataset import](local-development.md) - Start Atlas, configure its database and browser, import producer datasets, and diagnose local readiness failures.
* [Overworld Map Asset Maintenance](overworld-map-assets.md) - Rebuild and validate committed overworld tiles and region geometry from local Sacred Gold and Storm Silver ROMs.
* [Location Table Presentation Asset Maintenance](location-table-presentation-assets.md) - Regenerate or verify the locally served Pokémon menu sprites without changing encounter facts.

# Start by trigger

* **New requirement** — [Requirements](../requirements/); record it as a
  concept with an oracle and acceptance criteria.
* **Behavior change or bug** — [Definition of Done](definition-of-done.md);
  escaped failures use the [Defect Taxonomy](defect-taxonomy.md).
* **Rust hot path or performance claim** — [Performance Budget](../architecture/performance-budget.md).
* **UI, map, table, filter, or navigation** — the *Frontend behavior* row of
  the [verification commands](definition-of-done.md#verification-commands).
* **Release or demo** — [Definition of Done](definition-of-done.md#release).
* **Edit a knowledge concept or index** — [Bundle Policy](okf-policy.md).
* **Understand why a project rule exists** — [Decisions](decisions.md).

# Workflow references

* [Definition of Done](definition-of-done.md) - Completion evidence by change class and the verification commands each kind of change runs.
* [Defect Taxonomy](defect-taxonomy.md) - The trimmed classification every escaped defect is filed under, used to weight the next change's obligations.
* [Decisions](decisions.md) - Binding project trade-offs, each with its winner, how the losing option's purpose survives, and where it is enforced.
* [Lint Suppressions](lint-suppressions.md) - Every Rust, TypeScript and Python lint relief and checker exclusion, with the reason it is justified.
* [Bundle Policy](okf-policy.md) - Project rules for what OKF v0.3 leaves open — resource forms, type vocabulary, trust and lifecycle, index and log roles, and maintenance checks.
