# Development

This page assumes you've installed the tools with the build guide for your
system: [Windows](build/windows.md), [macOS](build/macos.md),
[Ubuntu LTS](build/ubuntu.md), [Fedora](build/fedora.md) or
[Arch Linux](build/arch.md). Run every command from the repository root.

## Tasks

`package.json` is the one list of tasks. Bun runs them the same way on every
platform.

| Command | What it does |
| --- | --- |
| `bun install` | Install the browser dependencies from `bun.lock`. |
| `bun run serve` | Build the browser app into `dist/`, then start the server. |
| `bun run dev` | Start Vite with hot reload. |
| `bun run build` | Type-check and build the browser app into `dist/`. |
| `bun run import <file>` | Import and publish one dataset document. |
| `bun run check` | Run the whole gate: the four groups below, in order. |
| `bun run check:rust` | `cargo fmt --check`, Clippy with warnings as errors, `cargo test`. |
| `bun run check:web` | Biome format check, ESLint, `tsc`, `bun test` and the docs link check. |
| `bun run check:assets` | Verify the committed map tiles and sprites against their manifests. |
| `bun run check:map` | Ruff, basedpyright, vulture and the unit tests of the map builder. |
| `bun run format` | Rewrite Rust, TypeScript and Python sources in their canonical format. |
| `bun run bench:areas` | Measure area-detail latency; see [Performance](performance.md). |
| `bun run vendor:sgss-data <checkout> [rev]` | Refresh `vendor/sgss-data` from an `sgss-data` checkout. |

## Run Atlas

1. Tell Atlas where the `sgss_atlas` database from your build guide is. On
   Linux and macOS, Atlas reaches PostgreSQL through its local socket as your
   login role:

   ```sh
   export DATABASE_URL="postgres:///sgss_atlas"
   ```

   Windows uses a TCP URL with a password; see the
   [Windows guide](build/windows.md#set-up-postgresql).

2. Start the server:

   ```sh
   bun run serve
   ```

   The server applies migrations at startup and serves the API and `dist/` on
   <http://127.0.0.1:8080>.

3. For browser work, also run `bun run dev` in a second terminal and open the
   URL it prints. Vite proxies `/api` to `http://127.0.0.1:8080`, so the server
   from step 2 must keep running.

## Configuration

| Variable | Default | Effect |
| --- | --- | --- |
| `DATABASE_URL` | Unset | PostgreSQL URL. When it's unset, only health, version and static files work. A URL that can't connect stops startup. |
| `SGSS_BIND` | `127.0.0.1:8080` | Listen address, as a numeric IP and port. |
| `SGSS_STATIC_DIR` | `dist` | Directory of browser assets, relative to the working directory. |
| `RUST_LOG` | `info` | Log filter. Logs are JSON lines on standard output. |

To reach Atlas from other devices on a Tailscale network, bind to the
machine's tailnet address:

```sh
SGSS_BIND="$(tailscale ip -4 | head -n 1):8080" bun run serve
```

## Import a dataset

A dataset is one JSON document per hack, written by the `sgss-data` project,
which owns the schema, the ROM inputs and the conformance rules.

```sh
bun run import /path/to/sacred-gold.json
bun run import /path/to/storm-silver.json
```

The importer prints a JSON receipt with the dataset id, schema version, hack,
hack version and record counts. Reload the browser to see the data. The
importer validates the whole document before writing anything, then replaces
that identity's rows and publishes it in one transaction. Before replacing
data that someone else depends on, ask them first.

`sgss-data` isn't public. Without it, import the synthetic fixture to try the
pipeline end to end:

```sh
bun run import vendor/sgss-data/fixtures/dataset-v3/valid.json
```

## Refresh the vendored producer crate

When `sgss-data` changes its model or conformance rules, copy the new
revision:

```sh
bun run vendor:sgss-data ../sgss-data <revision>
bun run check
```

The script copies the dataset crate and the three fixtures Atlas's tests read
from the committed revision, never from the working tree, and records the
commit in `vendor/sgss-data/README.md`. Commit the refreshed directory on its
own, with the upstream commit in the message.

## Troubleshooting

Start with `curl -i http://127.0.0.1:8080/api/ready`, and also try
`/api/health`, `/api/version` and `/api/datasets`.

| What you see | What it means |
| --- | --- |
| `/api/health` answers 200 | The process is alive. This says nothing about the database. |
| `/api/ready` is 503 `unconfigured` | `DATABASE_URL` was unset when the server started. |
| `/api/ready` is 503 `degraded` | The pool can't run `SELECT 1`. Check that PostgreSQL is running, and read the log. |
| Ready, but nothing to compare | `/api/datasets?published=true` lacks a hack; import it. |
| The server exits at startup | Database authentication, availability or a migration failed; the log says which. |
| The page is missing or stale | Run `bun run build`, and check `SGSS_STATIC_DIR` and the working directory. |
| Vite works but data doesn't load | The server isn't listening on `127.0.0.1:8080`, Vite's fixed proxy target. |
| `/api/version` reports `unknown` | The build had no Git repository, such as a source archive. Build from a clone. |
