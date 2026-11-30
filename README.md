# SGSS Atlas

SGSS Atlas is a web app for looking up wild Pokémon encounters in Pokémon
Sacred Gold and Storm Silver, two fan-made ROM hacks of HeartGold and
SoulSilver. You pick a place from the **Area** menu or click it on the
overworld map, and Atlas shows both hacks' encounter tables side by side for
Morning, Day, Night or All times.

Atlas is a course project for CSCE 3420, Internet Programming, at the
University of North Texas.

## How Atlas fits together

```text
             sgss-data (extracts and attests ROM facts; separate project)
                 │  dataset.json
                 ▼
 bun run import ──► PostgreSQL ──► sgss-api (Rust) ──► browser (React, src/)
                                        ▲
 tools/overworld-map (Python, offline) ─┘ map tiles in public/overworld/
```

* `crates/api` is the HTTP server and the `sgss-import` command. Both are
  written in Rust with axum and SQLx.
* `crates/domain` holds the build identity behind `/api/version`.
* `src/` is the React browser app, which Vite builds into `dist/`.
* `migrations/` holds the PostgreSQL schema, applied when the server starts.
* `vendor/sgss-data` is a copy of the dataset crate that parses and checks
  each imported document.
* `tools/overworld-map` renders the overworld map from your own ROMs. Only
  maintainers need it.

[Architecture](docs/architecture.md) explains each part and the boundaries
between them.

## Quick start

Follow the guide for your system to install Git, Rust, Bun, uv and
PostgreSQL, create the `sgss_atlas` database and check your clone:
[Windows](docs/build/windows.md), [macOS](docs/build/macos.md),
[Ubuntu LTS](docs/build/ubuntu.md), [Fedora](docs/build/fedora.md) or
[Arch Linux](docs/build/arch.md). Then run these commands from the clone.
They're for Linux and macOS; the Windows guide gives the PowerShell
equivalents.

```sh
export DATABASE_URL="postgres:///sgss_atlas"
bun run import vendor/sgss-data/fixtures/dataset-v3/valid.json
bun run serve
```

Open <http://127.0.0.1:8080>. The imported file is a small synthetic fixture
for Sacred Gold, so a few zones show encounters and Storm Silver is reported
as unpublished. Real datasets come from `sgss-data`; see
[Development](docs/development.md#import-a-dataset).

## Run it with the real data

The demo-data SQL file submitted with the project holds both hacks' published
datasets. With Docker as the only requirement, run:

```sh
SGSS_SEED=/path/to/demo-data.sql docker compose up --build
```

Then open <http://127.0.0.1:8080>. [Deployment](docs/deployment.md) also covers
loading the file with the local toolchain and hosting Atlas on Render.

## Common tasks

Every task runs through Bun, so the commands are the same on every platform.

| Command | What it does |
| --- | --- |
| `bun run serve` | Build the browser app, then start the API and site on port 8080. |
| `bun run dev` | Start Vite with hot reload; it proxies `/api` to a running server. |
| `bun run import <file>` | Validate one dataset document and publish it to PostgreSQL. |
| `bun run check` | Run the full gate: formatting, linters, type checks and tests. |
| `bun run format` | Reformat Rust, TypeScript and Python sources. |

[Development](docs/development.md) lists every task and environment variable.

## Documentation

1. [Architecture](docs/architecture.md) covers scope, components, data flow and
   ownership.
2. [Requirements](docs/requirements.md) covers what Atlas must do and how each
   rule is checked.
3. [HTTP API](docs/api.md) describes the routes, parameters and error answers.
4. [Encounter tables](docs/encounter-tables.md) explains how the browser lays
   out rates, times and floors.
5. [Overworld map](docs/overworld-map.md) covers how the map is rendered and
   joined to locations.
6. [Development](docs/development.md) covers running, importing, configuring
   and troubleshooting.
7. [Testing](docs/testing.md) covers test strategy, the definition of done and
   defect classes.
8. [Performance](docs/performance.md) lists the budgets, measurements and how
   to rerun them.
9. [Deployment](docs/deployment.md) covers the container, demo data and
   Render.
10. [Map and sprite assets](docs/assets.md) explains how to rebuild and verify
    the committed assets.
11. [Lint policy](docs/lint-policy.md) records the checker settings and every
    suppression.
12. [Decisions](docs/decisions.md) records the binding trade-offs and their
    reasons.
13. [Contributing](CONTRIBUTING.md) covers the workflow, commit messages and
    the code and docs style.
14. [Changelog](CHANGELOG.md) lists user-visible changes.

## Data and assets

Atlas never ships ROM images or raw ROM models, textures or sprites. The
committed map tiles are rendered images, and the menu sprites come from
Bulbagarden Archives. Both carry manifests with their sources and checksums.
The VT323 display font is under the SIL Open Font License
(`public/fonts/OFL.txt`). The map is drawn with Leaflet, the browser app uses
React, and the server uses axum, Tokio and SQLx.

## AI assistance

Atlas is a one-person project (see [d20](docs/decisions.md#testing-and-process)).
Its author used AI coding assistants (Anthropic Claude) to help write code,
tests and documentation, and reviewed and approved every commit.
