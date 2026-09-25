# SGSS Atlas

A browser-based area and encounter data viewer for the Pokémon **Sacred Gold**
and **Storm Silver** ROM hacks.

The hacks relocate and rebalance wild encounters, items, evolutions, and
legendary events, while their shipped guides are static PDFs. Atlas consumes
the producer's complete, attested v4 datasets and exposes the area/encounter
slice: select a hack, dataset, region, and zone to inspect slot shares, levels,
species/forms, and source provenance. Atlas does not parse ROM images or claim
that the shipped guide agrees with the image.

Course project for CSCE 3420, Internet Programming.

## Stack

| Layer | Technology |
| --- | --- |
| Backend | Rust, Axum, SQLx |
| Database | PostgreSQL |
| Frontend | TypeScript, React, Vite |
| Pipeline | Consumes complete, attested v4 datasets from `../sgss-data` |
| Tooling | Bun for the TypeScript gates and the deterministic attesters |

Cargo builds require the sibling producer checkout at `../sgss-data`. Its
dataset crate is marked `publish = false`, and no producer Git remote is
configured in the available checkout. The GitHub workflow checks out Atlas
alone, so clean-runner Rust verification needs a human-provided authoritative
producer distribution and immutable revision; local builds use the sibling path.

```sh
createdb sgss_atlas
export DATABASE_URL="postgres://$USER@localhost/sgss_atlas"

bun install
bun run build          # build the frontend into dist/
cargo run -p sgss-api --bin sgss-api  # serve API + frontend on http://127.0.0.1:8080
```

For frontend work, `bun run dev` serves Vite on port 5173 and proxies `/api`.

## Importing a dataset

Atlas does not read ROM images. Check out `sgss-data` beside this repository and
follow its [local image runbook](../sgss-data/docs/knowledge/workflow/local-commands.md).
The guided producer commands and Atlas import command are:

```sh
cd ../sgss-data
export PATH="${HOME}/.cargo/bin:${PATH}"
pdftotext -layout \
  "/mnt/data12/games/roms/Sacred Gold & Storm Silver V1.05/Documents/Special Event Guide.pdf" \
  /tmp/sgss-event-guide.txt

cargo run --release -p sgss-extract -- extract \
  --rom "/mnt/data12/games/roms/Pokemon - Sacred Gold.nds" \
  --hack sacred-gold --hack-version 1.05 \
  --guide /tmp/sgss-event-guide.txt --out /tmp/sgss-sacred-gold.json
cargo run -p sgss-data -- attest --dataset /tmp/sgss-sacred-gold.json

cargo run --release -p sgss-extract -- extract \
  --rom "/mnt/data12/games/roms/Pokemon - Storm Silver.nds" \
  --hack storm-silver --hack-version 1.05 \
  --guide /tmp/sgss-event-guide.txt --out /tmp/sgss-storm-silver.json
cargo run -p sgss-data -- attest --dataset /tmp/sgss-storm-silver.json

cd ../sgss-atlas
cargo run -p sgss-api --bin sgss-import -- /tmp/sgss-sacred-gold.json
cargo run -p sgss-api --bin sgss-import -- /tmp/sgss-storm-silver.json
```

`DATABASE_URL` must point to the Atlas PostgreSQL database. The API service
applies migrations at startup; for a new database, start it before importing.
The `sgss-import` command parses and attests every family in the complete v4
document before its single replacement transaction; it persists only the
area/encounter serving projection.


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
../sgss-data      ROM extraction, schema v4, and conformance attester
crates/bench     Prototype harness for hot-path decisions
src/             Vite + React frontend
scripts/          OKF validator, benchmark attesters, and area API measurement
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
