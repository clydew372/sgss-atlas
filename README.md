# SGSS Atlas

An interactive web map and data browser for the Pokémon **Sacred Gold** and
**Storm Silver** ROM hacks.

The hacks relocate and rebalance wild encounters, item locations, evolutions,
and legendary events, and ship that data only as a folder of PDFs — the
`Pokemon Locations` document says outright that it exists "because it's
impossible to view the data within the game itself." SGSS Atlas binds that data
to geography: pick an area on the region map, get its encounter tables, items,
evolution changes, and event requirements.

Course project for CSCE 3420, Internet Programming.

## Stack

| Layer | Technology |
| --- | --- |
| Backend | Rust, Axum, SQLx |
| Database | PostgreSQL |
| Frontend | TypeScript, React, Vite |
| Pipeline | Rust, reading the NDS ROM images directly |
| Tooling | Bun for the TypeScript gates and the deterministic attesters |

## Getting started

```sh
createdb sgss_atlas
export DATABASE_URL="postgres://$USER@localhost/sgss_atlas"

bun install
bun run build          # build the frontend into dist/
cargo run -p sgss-api  # serve API + frontend on http://127.0.0.1:8080
```

For frontend work, `bun run dev` serves Vite on port 5173 and proxies `/api`.

## Verification

```sh
.githooks/pre-commit   # the full gate, identical to CI
```

Individual gates, and the rest of the conventions, are in
[`AGENTS.md`](AGENTS.md).

## How this project is built

The workflow, the decisions, the performance budget, and the reasoning behind
the architecture are all recorded as knowledge concepts under
[`docs/knowledge/`](docs/knowledge/index.md). Start at
[`docs/knowledge/index.md`](docs/knowledge/index.md).

## Repository layout

```
crates/api       Axum service, serves the built frontend in one container
crates/domain    Shared domain types
crates/extract   ROM -> dataset pipeline
crates/bench     Prototype harness for hot-path decisions
src/             Vite + React frontend
scripts/         OKF validator, benchmark attester, baseline writer
docs/knowledge/  OKF knowledge bundle
migrations/      SQLx migrations
```

## Data sources and licensing

Game data is extracted from ROM images the developer owns. No ROM image,
sprite, model, or other copyrighted asset is redistributed in this repository or
served by the application — only derived factual data. The hack itself is the
work of its author; the shipped reference documents are used as an independent
oracle for verifying extraction.

## Contributors

Course project by Clyde Weaver, with LLM agents used as development tools under
the instructor's stated permission for solo projects.
