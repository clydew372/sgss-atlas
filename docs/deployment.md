# Deployment

Atlas ships as one container that serves both the API and the built browser
app, with PostgreSQL beside it. This page covers the container, loading real
data without `sgss-data`, and hosting on Render.

## The container

`Dockerfile` builds the browser app with Bun, builds the release `sgss-api`
and `sgss-import` binaries with Rust, and copies both into a small Debian
image that runs as an unprivileged user.

```sh
docker build -t sgss-atlas .        # or: podman build -t sgss-atlas .
docker run --rm -p 8080:8080 -e DATABASE_URL="postgres://…" sgss-atlas
```

| Setting | Value in the image |
| --- | --- |
| `SGSS_BIND` | `0.0.0.0:8080` |
| `SGSS_STATIC_DIR` | `/app/dist` |
| `RUST_LOG` | `info` |
| Command | `sgss-api`; `sgss-import <file>` is also on the `PATH` |

The server applies migrations when it starts. `/api/version` reports the
commit when the build context includes `.git`, and `"unknown"` otherwise.

## Demo data

The real datasets come from `sgss-data`, which needs the ROMs and isn't
public, so a fresh clone can only import the small synthetic fixture. The
demo-data SQL file submitted with the project is a `pg_dump` of a database
holding just the two published schema-v11 datasets, Sacred Gold 1.05 and
Storm Silver 1.05. Load it into an **empty** database. It already contains
the migration history, so the server sees an up-to-date schema.

The file uses `pg_dump` 18's `\restrict` guard. Load it with `psql` 18 or a
patched older release (17.6, 16.10, 15.14, 14.19 or 13.22 and later).

### With Docker only

`compose.yaml` starts PostgreSQL 18, loads the file when its volume is first
created, then builds and starts Atlas. Nothing else needs to be installed.

```sh
SGSS_SEED=/path/to/demo-data.sql docker compose up --build
```

Open <http://127.0.0.1:8080>. `docker compose down -v` stops everything and
deletes the database volume.

### With the local toolchain

After following your build guide, load the file into a new database and point
the server at it:

```sh
createdb sgss_atlas_demo
psql -d sgss_atlas_demo -v ON_ERROR_STOP=1 -f /path/to/demo-data.sql
DATABASE_URL="postgres:///sgss_atlas_demo" bun run serve
```

### Make a new demo-data file

Do this from a database whose published datasets are the ones to share.
Unpublished history is removed from a scratch copy, not from the source.

```sh
pg_dump -d sgss_atlas --no-owner --no-privileges -f full.sql
createdb sgss_atlas_seed
psql -q -d sgss_atlas_seed -v ON_ERROR_STOP=1 -f full.sql
psql -d sgss_atlas_seed -v ON_ERROR_STOP=1 <<'SQL'
BEGIN;
CREATE TEMP TABLE unpublished AS
  SELECT id FROM datasets d
  WHERE NOT EXISTS (SELECT 1 FROM published_datasets p WHERE p.dataset_id = d.id);
-- Slots reference species without ON DELETE CASCADE, so they go first.
DELETE FROM encounter_slots WHERE dataset_id IN (SELECT id FROM unpublished);
DELETE FROM headbutt_slots WHERE dataset_id IN (SELECT id FROM unpublished);
DELETE FROM datasets WHERE id IN (SELECT id FROM unpublished);
COMMIT;
SQL
pg_dump -d sgss_atlas_seed --no-owner --no-privileges -f demo-data.sql
dropdb sgss_atlas_seed
```

## Render

Render can build `Dockerfile` directly. These steps follow Render's
[Docker](https://render.com/docs/docker) and
[web service](https://render.com/docs/web-services) documentation.

1. Create a **PostgreSQL** instance. Note its internal and external URLs.
2. Load the demo data from your machine through the external URL:

   ```sh
   psql "EXTERNAL_DATABASE_URL" -v ON_ERROR_STOP=1 -f /path/to/demo-data.sql
   ```

3. Create a **Web Service** from the repository, with the language set to
   **Docker**.
4. Set these environment variables:

   | Variable | Value |
   | --- | --- |
   | `DATABASE_URL` | The database's internal URL |
   | `PORT` | `8080`, so Render routes to the port the image listens on |

5. Set the health check path to `/api/ready`.
6. After the deploy, check `/api/ready`, `/api/version` and the page itself.

Free Render databases expire after a limited time, so check that the instance
is still running before the project is graded.
