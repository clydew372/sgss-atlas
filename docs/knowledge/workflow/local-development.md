---
type: Runbook
title: Local development and dataset import
description: Start Atlas, configure its database and browser, import producer datasets, and diagnose local readiness failures.
tags: [workflow, development, import, operations]
status: draft
generated: { by: oh-my-pi/openai-codex-gpt-6.1-sol, at: 2026-10-12T00:00:00Z }
sources:
  - id: api-startup
    resource: ../../../crates/api/src/main.rs
    title: API startup, environment, health, and readiness handlers
  - id: import-cli
    resource: ../../../crates/api/src/bin/sgss-import.rs
    title: Complete-dataset import executable
  - id: importer
    resource: ../../../crates/api/src/importer.rs
    title: Validation, migration, and transactional publication
  - id: producer-dependency
    resource: ../../../crates/api/Cargo.toml
    title: Local producer dependency
  - id: browser-config
    resource: ../../../vite.config.ts
    title: Browser build output and development proxy
  - id: producer-runbook
    resource: "scope: sibling sgss-data repository; local extraction and attestation commands at ../sgss-data/docs/knowledge/workflow/local-commands.md"
    title: Producer-owned image extraction and dataset attestation runbook
---

# Choose a task

* **First local start:** follow prerequisites and startup below.
* **Populate the comparison:** follow dataset import below; both hacks need a publication.
* **Change browser code:** run Vite alongside the API.
* **Check completion:** use [Definition of Done](definition-of-done.md) and its [verification commands](definition-of-done.md#verification-commands).
* **Rebuild the map:** use [Overworld map assets](overworld-map-assets.md); normal startup does not read a ROM.

# Prerequisites

Run commands from the Atlas repository root. Install Bun (the pinned package
manager version is in [package.json](../../../package.json)), Rust supporting
the workspace's `rust-version` in [Cargo.toml](../../../Cargo.toml), and
PostgreSQL client/server tools.

Keep a compatible `sgss-data` checkout at `../sgss-data`: the API's Cargo
manifest uses a local path dependency, not a published crate.[^producer-dependency]
A clean machine or CI runner therefore needs that producer checkout as well as
Atlas. Choosing and distributing an authoritative immutable producer revision
is not automated by this repository.

PostgreSQL must be running, and the selected role must be able to connect and
apply migrations. The examples assume a local role named `$USER`; adapt the
connection URL to your PostgreSQL authentication setup.

# Start the built browser and API

Create the database **once**, if it does not already exist:

```sh
createdb sgss_atlas
```

Then:

```sh
export DATABASE_URL="postgres://$USER@localhost/sgss_atlas"
bun install
bun run build
cargo run -p sgss-api --bin sgss-api
```

Open `http://127.0.0.1:8080`. Startup applies the embedded Atlas migrations
when a database is configured. The API serves Vite's `dist/` output from the
same origin.[^api-startup][^browser-config]

An empty database is ready but has no published comparison data. Import both
hacks before expecting paired encounter tables.

# Use Vite during browser development

Keep the API running and, in another terminal at the repository root, run:

```sh
bun run dev
```

Open the URL Vite prints (normally `http://localhost:5173`). Its `/api` proxy
target is fixed at `http://127.0.0.1:8080`; overriding the API bind address does
not update the proxy.[^browser-config] Rebuild `dist/` to see changes through
the API-served browser rather than Vite.

# Runtime configuration

| Variable | Default when unset | Effect |
| --- | --- | --- |
| `DATABASE_URL` | No database | Liveness, identity, and static assets remain available; readiness and data routes do not. A configured URL that cannot connect fails startup. |
| `SGSS_BIND` | `127.0.0.1:8080` | Parsed socket address for the HTTP listener; use a numeric IP address and port. |
| `SGSS_STATIC_DIR` | `dist` | Asset directory, resolved relative to the process working directory unless absolute. |
| `RUST_LOG` | `info` | Tracing filter; logs are emitted as JSON. |

These values come from API startup, not a checked-in `.env` loader.[^api-startup]

# Import producer datasets

1. In `../sgss-data`, follow
   `docs/knowledge/workflow/local-commands.md` there for Sacred Gold and Storm
   Silver. The producer owns supported schemas, extraction flags, ROM inputs,
   and conformance checks; do not duplicate those commands in Atlas.[^producer-runbook]
2. Back at the Atlas root, set `DATABASE_URL` and import each complete document:

   ```sh
   cargo run -p sgss-api --bin sgss-import -- /tmp/dataset.json
   cargo run -p sgss-api --bin sgss-import -- /tmp/dataset-storm-silver.json
   ```

   Substitute the actual output paths. The executable accepts exactly one
   document path and requires `DATABASE_URL`.[^import-cli]
3. Inspect the JSON log receipt (`dataset_id`, schema, hack, release, and
   conformance counts), then reload the browser.

**Publication changes data:** an import replaces the matching identity's
projection and selects it as that hack's current publication. Agent-operated
replacement of existing data requires human approval. Validation precedes
migrations and data writes; successful publication commits atomically.[^importer]

[R-02](../requirements/r02-area-encounters.md) owns the observable import and
comparison contract. [Dataset Ingestion and Area Serving](../architecture/dataset-ingestion-and-area-serving.md)
owns identity, historical access, publication, and provenance limits.

# Diagnose startup and data availability

With the API running, inspect these endpoints:

```sh
curl -i http://127.0.0.1:8080/api/health
curl -i http://127.0.0.1:8080/api/ready
curl -i http://127.0.0.1:8080/api/version
curl -i http://127.0.0.1:8080/api/datasets
```

| Observation | Meaning / next action |
| --- | --- |
| `/api/health` returns 200 | Process liveness only; not proof of database or dataset availability. |
| `/api/ready` returns 503 with `unconfigured` | `DATABASE_URL` was unset at startup. Set it and restart. |
| `/api/ready` returns 503 with `degraded` | A configured pool cannot answer `SELECT 1`; inspect PostgreSQL and API logs. |
| `/api/ready` returns 200 but comparison is unavailable | Check `/api/datasets` and import the intended publication for each hack; readiness does not check publication. |
| Startup exits while connecting or migrating | Resolve database authentication, availability, or migration failure; the configured-database path does not silently switch to no-database mode. |
| API-served browser is missing or stale | Build the browser and check `SGSS_STATIC_DIR` and the process working directory. |
| Vite works but data requests fail | Ensure the API is listening on Vite's fixed proxy target. |

For a no-database diagnostic start, leave `DATABASE_URL` unset. Do not mistake
that mode for a populated product demo. Build identity checks and the
`unknown` sentinel are specified by [R-01](../requirements/r01-version-endpoint.md).

[^api-startup]: API startup and health/readiness handlers.
[^import-cli]: The `sgss-import` executable's argument and environment contract.
[^importer]: Complete-document validation and transactional publication.
[^producer-dependency]: Local Cargo dependency on `sgss-data`.
[^browser-config]: Vite output directory and API proxy.
[^producer-runbook]: Producer-owned extraction and attestation commands.
