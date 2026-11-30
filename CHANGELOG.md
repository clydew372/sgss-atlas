# Changelog

User-visible changes, newest first. Commit messages hold the detailed evidence.

## 2026-11

* **Deployment:** a `Dockerfile` builds one container serving the API and
  the browser app, and `compose.yaml` runs it beside PostgreSQL loaded with
  the demo-data file. [Deployment](docs/deployment.md) covers Render.
* **Overworld map:** only what the game's camera can show from somewhere the
  player can stand is drawn. Torn map edges and backfaces past the playable
  areas are background, and the map is cropped to 22528 × 6016 from
  24064 × 6656.
* Atlas builds from a fresh clone: the `sgss-data` dataset crate is vendored
  under `vendor/sgss-data` (d25) instead of read from a sibling checkout.
* Every task runs through `bun run`, the same on Linux, macOS and Windows;
  CI runs the gate on all three and tests against PostgreSQL 18.
* The docs are plain Markdown chapters under `docs/`, with build guides for
  Windows, macOS, Ubuntu LTS, Fedora and Arch Linux (d24).
* Imports bind each dataset section once as JSONB and expand it set-based,
  replacing row batches; imported tables are byte-identical.
* Rust lints follow the Pragmatic Rust Guidelines static-verification set.
* Retired the synthetic response-encoding benchmark and its commit gate (d23).

## 2026-10

* **Overworld map:** a pan-and-zoom Johto/Kanto map rendered offline from the
  game's own map models (d21, d22). Regions select the same location as the
  Area selector. Native tiles are crisp and lossless; distant views use a
  reduced tile pyramid. Shorelines show the game's foam fringe.
* **Layout:** full-window map under one header (identity, Area, time, Encounters
  toggle) with a dismissible encounter panel and minimal chrome.
* **Time view:** Morning, Day (initial), Night and All times filter the tables
  without new requests.
* **Headbutt:** schema-v10/v11 Groups A/B/C appear in the encounter table; the
  published special-tree location replaces the Group C label.
* **Locations:** one flat Area selector of canonical Bulbapedia pages plus raw
  zone fallbacks; each floor or range has its own table, identical consecutive
  floors share one.
* **Tables:** one uniform style replaced per-article Bulbapedia styling; equal
  Morning/Day/Night shares merge into one cell.
* **Publication:** each hack's latest successful import is published; the
  browser shows both hacks side by side without dataset controls.

## 2026-09

* **R-02:** Atlas imports attested `sgss-data` datasets into PostgreSQL and
  serves dataset-scoped area/encounter routes and a browser.
* **R-01:** `GET /api/version` reports `{version, commit}`, with `"unknown"`
  when the build had no valid commit.
* Project docs, strict Rust and TypeScript gates, a pre-commit hook and CI.
