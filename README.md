# SGSS Atlas

SGSS Atlas is a browser viewer for published area and wild-encounter data from
the Pokémon Sacred Gold and Storm Silver ROM hacks. It compares both hacks in
a flat Area selector. Page-level entries and each visible floor or floor range
render in separate encounter tables. This is an area and encounter viewer, not
a geographic map or general game guide.

The sibling [`sgss-data`](../sgss-data) project owns ROM extraction, schema,
and attestation. Atlas imports its complete attested datasets, then stores and
serves only the area/encounter and canonical-location projection. Atlas
preserves producer values and provenance; it does not claim every source span
semantically proves its derived value or that the shipped guide agrees with
ROM data. See the [system concept](docs/knowledge/system-concept.md) for scope
and the [ingestion contract](docs/knowledge/architecture/dataset-ingestion-and-area-serving.md)
for the authoritative implementation details.

## Run locally

Requirements: Bun, Rust, PostgreSQL, and the sibling `../sgss-data` checkout.
Cargo builds use that local producer path. The producer crate is unpublished
and the available checkout has no configured Git remote, so a clean CI runner
also needs an authoritative producer distribution and immutable revision.

```sh
createdb sgss_atlas
export DATABASE_URL="postgres://$USER@localhost/sgss_atlas"
bun install
bun run build
cargo run -p sgss-api --bin sgss-api
```

The API serves the built browser at `http://127.0.0.1:8080`; migrations run at
service startup. For Vite development, use `bun run dev` and its `/api` proxy.
Runtime environment variables and verification commands are in
[`AGENTS.md`](AGENTS.md).

## Import data

Atlas does not read ROM images. Follow the producer's
[local extraction and attestation runbook](../sgss-data/docs/knowledge/workflow/local-commands.md),
then import the resulting dataset with `cargo run -p sgss-api --bin sgss-import -- /tmp/dataset.json`.
The importer validates the whole producer document before atomically replacing
the matching dataset's area/encounter projection and publishing it for its hack.
The latest successful import becomes that hack's browser dataset; historical
identities remain available through the explicitly scoped API. Existing databases
initialize publication automatically only when a hack has one dataset; re-import
the intended document if multiple historical identities exist. See
[R-02](docs/knowledge/requirements/r02-area-encounters.md) for the acceptance contract.

The [OKF knowledge bundle](docs/knowledge/index.md) is the progressive-discovery
entry point for product scope, contracts, architecture, workflow, decisions, and
measurement evidence. Use [`AGENTS.md`](AGENTS.md) for repository commands and
verification gates.

Course project for CSCE 3420, Internet Programming. ROM images and extracted ROM
artwork are not redistributed. The browser bundles canonical Bulbagarden Archives
Pokémon, method, time, and regional Headbutt-tree icons. Original source URLs,
dimensions, and checksums are recorded in
`public/pokemon-sprites/bulbagarden/manifest.json` and
`public/encounter-icons/bulbagarden/manifest.json`. Badge palettes are decorative
Generation IV wiki styling, not assertions about the hacks' Pokémon types.

## Reference-derived presentation data

Ancillary table assets can be checked offline with
`bun run scripts/download-bulbapedia-table-assets.ts --check`; omit `--check`
to reacquire them, or use `--palettes-only` to refresh palette sources without
downloading icons. Source material is cached locally under
`~/.cache/sgss-atlas/references/bulbapedia/`.

Location-specific table formats are generated from the pinned article inventory
with `bun run scripts/derive-bulbapedia-table-formats.ts` and checked with the
same command plus `--check`. They control presentation only; the
[Location Table Formatting concept](docs/knowledge/architecture/location-table-formatting.md)
documents their source boundary and lookup behavior.
