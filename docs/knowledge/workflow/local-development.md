---
type: Runbook
title: Local development and dataset import
description: Start Atlas, configure its database and browser, import producer datasets, and diagnose local readiness failures.
status: draft
generated: { by: oh-my-pi/anthropic-claude-opus-5-5, at: 2026-11-27T00:00:00Z }
sources:
  - { id: api-startup, resource: ../../../crates/api/src/main.rs }
  - { id: import-cli, resource: ../../../crates/api/src/bin/sgss-import.rs }
  - { id: vite, resource: ../../../vite.config.ts }
  - { id: producer-runbook, resource: "scope: sibling sgss-data repository, docs/knowledge/workflow/local-commands.md" }
---

# Prerequisites

Bun (version pinned in `package.json`), Rust at the workspace `rust-version`,
PostgreSQL, and a compatible `sgss-data` checkout at `../sgss-data`: the API
crate depends on it by path. Run commands from the repository root.

# Start

```sh
createdb sgss_atlas            # once
export DATABASE_URL="postgres://$USER@localhost/sgss_atlas"
bun install && bun run build
cargo run -p sgss-api --bin sgss-api
```

Open `http://127.0.0.1:8080`. Startup applies migrations, and the API serves
Vite's `dist/` from the same origin. An empty database has nothing to compare
until both hacks are imported. For browser work, also run `bun run dev` and
open the URL it prints; its `/api` proxy is fixed to `http://127.0.0.1:8080`.

| Variable | Default | Effect |
| --- | --- | --- |
| `DATABASE_URL` | unset | Without it only liveness, version and static files work; a URL that cannot connect fails startup. |
| `SGSS_BIND` | `127.0.0.1:8080` | Listener address (numeric IP and port). |
| `SGSS_STATIC_DIR` | `dist` | Asset directory, relative to the working directory. |
| `RUST_LOG` | `info` | Tracing filter; logs are JSON. |

# Import datasets

1. Extract and attest Sacred Gold and Storm Silver following
   `docs/knowledge/workflow/local-commands.md` in `../sgss-data`, which owns
   schemas, ROM inputs and conformance.
2. With `DATABASE_URL` set, import each complete document:

   ```sh
   cargo run -p sgss-api --bin sgss-import -- /tmp/dataset.json
   ```

3. Check the JSON receipt (`dataset_id`, schema, hack, release, counts) and
   reload the browser.

An import replaces that identity's rows and publishes it for its hack;
validation runs before any write and publication commits atomically. Get human
approval before replacing data someone else depends on.

# Diagnose

```sh
curl -i http://127.0.0.1:8080/api/ready      # also /api/health, /api/version, /api/datasets
```

| Observation | Meaning |
| --- | --- |
| `/api/health` 200 | The process is alive; says nothing about the database. |
| `/api/ready` 503 `unconfigured` | `DATABASE_URL` was unset at startup. |
| `/api/ready` 503 `degraded` | The pool cannot run `SELECT 1`; check PostgreSQL and logs. |
| Ready, but no comparison | Check `/api/datasets` and import the missing hack. |
| Startup exits | Database authentication, availability or migration failed. |
| Browser missing or stale | Rebuild and check `SGSS_STATIC_DIR` and the working directory. |
| Vite works, data fails | The API is not on Vite's fixed proxy target. |
