# SGSS Atlas

SGSS Atlas is a browser viewer for published area and wild-encounter data from
the Pokémon Sacred Gold and Storm Silver ROM hacks. The browser automatically
uses each hack's published dataset and offers one flat Area list spanning
Johto, Kanto, and Postgame. Only areas with encounter slots in at least one
hack appear; there are no version dropdowns or region menu. Each selected
location renders one unified encounter table with its single source-styled
header and footer and one horizontal scroll region. Floor, range, and member
sections stay inside that table; normal rows precede swarm/sound rows using the
existing method dividers, without extra category headers. One time header covers the whole table
whenever any displayed split-time rates are unequal or missing. Matching facts
may share a row, while differing facts remain hack-specific. The
Bulbapedia [Celestial Tower table](https://bulbapedia.bulbagarden.net/wiki/Celestial_Tower)
is a layout example only, not an SGSS factual oracle. Producer provenance
remains inspectable per source row through the scoped API. This is not a
geographic map or a general game guide.

Atlas imports the producer's complete, attested schema-versioned dataset, but stores
and serves only the area/encounter projection. ROM extraction, schema
ownership, and attestation belong to the sibling [`sgss-data`](../sgss-data)
project. Atlas preserves producer values; it does not claim that every source
span semantically proves its derived value or that the shipped guide agrees
with ROM data. See the [system concept](docs/knowledge/system-concept.md) and
[ingestion contract](docs/knowledge/architecture/dataset-ingestion-and-area-serving.md).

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
Pokémon, method, and time icons. Original source URLs, dimensions, and checksums
are recorded in `public/pokemon-sprites/bulbagarden/manifest.json` and
`public/encounter-icons/bulbagarden/manifest.json`. Badge palettes are decorative
Generation IV wiki styling, not assertions about the hacks' Pokémon types.

Verify ancillary table assets offline with
`bun run scripts/download-bulbapedia-table-assets.ts --check`; omit `--check`
to acquire them again, or use `--palettes-only` to refresh palette sources without
downloading icons. Reference HTML, wikitext, CSS, and measured styles used for
the table work are organized under
`~/.cache/sgss-atlas/references/bulbapedia/johto-route-31/`.

Location-specific header, border, footer, time-header and method-divider formats
are derived from every pinned article in
`~/.cache/sgss-data/references/bulbapedia/articles/inventory.tsv`.
Regenerate with `bun run scripts/derive-bulbapedia-table-formats.ts`; verify
against the cached sources offline with the same command plus `--check`.
HTML-only snapshots are supplemented with their exact revisions' wikitext in
`~/.cache/sgss-atlas/references/bulbapedia/wikitext/`; template revisions are
cached alongside it. The script uses Bun's standard APIs, with no third-party
dependencies. The generated catalog records all 143 articles, including the 42
without HGSS Catch tables, and resolves 141 tables across the other 101 pages.
These formats are decorative; encounter data and game availability remain the
producer's facts. One time header stays visible across the unified table when
any split-time rates are unequal or missing. Verified consecutive named floors
share an internal range section only when all published paired encounter facts
and source states match. The one location table retains each source floor/range/
member section, with normal encounters first and swarm/sound explicitly
separated per floor. Actual floor coverage is shown; rates and source
provenance are never pooled across areas. Source palettes, table artwork, and
walking labels/icons remain location/method-specific, and source layouts do not
assert SGSS encounter facts.
