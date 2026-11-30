# Architecture

This page is the overview. Read it before changing code, then follow the links
to the page that owns the detail.

## Purpose and scope

Atlas helps Sacred Gold and Storm Silver players compare where each hack's
wild Pokémon appear. The secondary user is the CSCE 3420 instructor grading
the project. Atlas shows the facts a dataset publishes, together with their
provenance. It never repairs, infers or fills in source facts.

These qualities matter most, in this order:

1. **Faithful values.** Every served value equals the producer's document,
   and provenance stays with the record that supplied it.
2. **Deliberate errors.** Bad input gets a specific JSON error, never a crash
   or an HTML page.
3. **Accessible, responsive comparison.** The page works by keyboard and stays
   usable at a 320 px viewport width.
4. **Measured speed.** The hot paths have budgets in
   [Performance](performance.md).

Atlas has no accounts, passwords or sessions. It doesn't serve items, events,
evolutions, trainers, tutors or breeding data. The map has no item, trainer,
NPC or entrance markers. ROM patching, emulator or save-file integration, and
RNG, competitive or walkthrough tools are out of scope.

## Components

| Path | Language | Responsibility |
| --- | --- | --- |
| `crates/api/src/main.rs` | Rust | Router, startup, readiness and static file serving. |
| `crates/api/src/importer.rs` | Rust | Validate one document, then replace and publish it in one transaction. |
| `crates/api/src/area.rs`, `area/location.rs` | Rust | Dataset, area and location routes; each is one SQL statement. |
| `crates/api/src/error.rs` | Rust | The JSON error type every route returns. |
| `crates/api/src/bin/sgss-import.rs` | Rust | Command-line front end for the importer. |
| `crates/domain` | Rust | Build identity: version and the commit captured at build time. |
| `migrations/` | SQL | Schema, applied by the server at startup. |
| `src/` | TypeScript, React | The browser app: Area menu, map, time view and tables. |
| `vendor/sgss-data` | Rust | Copy of the producer's dataset crate: model, parser and attester. |
| `tools/overworld-map` | Python | Offline map renderer. It's the only code that reads ROMs. |
| `scripts/` | TypeScript | Benchmarks, asset checks, the link checker and the vendoring script. |
| `Dockerfile`, `compose.yaml` | Container | One image serving API and browser app; PostgreSQL beside it. See [Deployment](deployment.md). |

## Data flow

### Import

`sgss-data`, a separate project, extracts facts from the ROMs and writes one
JSON document per hack. `bun run import <file>` hands the document to the
vendored crate, which parses it (`Dataset::parse`) and checks every family in
it (`conformance::attest`), including families Atlas doesn't store. Atlas
opens a database transaction only after both checks pass. Within it, Atlas:

1. upserts the dataset identity (schema version, producer, hack, hack version,
   ROM title and game code);
2. replaces that identity's areas, species and forms, encounter tables and
   slots, location catalog and Headbutt records;
3. points the hack's publication record at the identity; and
4. commits.

Each section of the document is bound once as JSONB and expanded set-based in
SQL, so the number of statements doesn't depend on the number of rows. A
different producer, schema, ROM or version is a new identity, and it coexists
with older ones. Provenance is stored unchanged as JSONB.

### Serving

The browser asks which dataset each hack has published, loads each hack's
location index and then loads detail for the place the user picks. Every data
route builds its whole JSON answer inside PostgreSQL in one statement, and the
handler forwards that text without re-encoding it. No query runs inside a
loop over pages, sections, areas or slots. The routes are listed in
[HTTP API](api.md).

The server also serves the built browser app from `dist/`. A path under
`/api` that matches no route answers with a JSON 404 and never falls through
to the HTML page.

### Map

`tools/overworld-map` renders the map offline from the game's own map models
and commits the result: image tiles in `public/overworld/` and region
outlines in `src/overworld/regions.json`. The browser joins regions to the
served location index by area id. The map adds no names or encounter facts of
its own. See [Overworld map](overworld-map.md).

## Producer boundary

Atlas isn't a second ROM parser or schema owner. The dataset model, the schema
(currently major version 11) and the conformance rules belong to `sgss-data`.
Atlas compiles a copy of that crate from `vendor/sgss-data`, because the
upstream repository isn't public and a clone must build on its own.
`bun run vendor:sgss-data <checkout> [revision]` refreshes the copy from a
committed upstream revision, and `vendor/sgss-data/README.md` records which
one.

Conformance and field-by-field equality prove that Atlas kept the producer's
output intact. They don't prove that every cited source span supports its
value. A review of historical schema-v4 artifacts found 13 `postgame` regions
citing an ARM9 header instead of the ordering they came from, and 272 item
gates citing the wrong record. Those are `sgss-data` findings and say nothing
about current v11 data.

## Data ownership

| Datum | Owner | Who writes, who reads | Lifetime |
| --- | --- | --- | --- |
| ROM bytes | `sgss-data` and the offline map builder | Read only | Build time only; never at import or run time |
| Dataset rows and publication record | PostgreSQL | The importer writes in one transaction; handlers read | Persistent, per identity and per hack |
| Connection pool | Server process | Each handler gets a cloned handle | Process |
| Browser assets | Server process | Read only, from `SGSS_STATIC_DIR` | Deploy |

The server keeps no mutable global state in memory. Adding some needs a row in
this table first.

## Trade-offs

These choices stand until a measurement or a requirement changes them. The
full reasoning is in [Decisions](decisions.md).

* **Kept:** one set-based statement per request and per import section.
* **Kept:** responses promise no ordering beyond the producer's ordinals, so
  index-only query plans stay possible.
* **Kept:** map geometry is computed offline.
* **Given up:** an in-memory cache. PostgreSQL stays the single source of
  truth until a measured need appears.
* **Given up:** browsing historical datasets in the UI. History stays
  reachable through dataset ids in the API.
* **Given up:** machine-independent tile bytes. The GPU renderer is
  deterministic on one machine, not across drivers.

Review enforces these choices; no automated check proves the absence of a
query in a loop.
