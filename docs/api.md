# HTTP API

Every route lives under `/api` and answers with JSON. The browser app is the
only client Atlas ships, but the routes are stable enough to script against.
The rules behind these answers are in [Requirements](requirements.md#r-02-area-encounters).

## Scope and conventions

* **Explicit scope.** Every data route except the dataset list needs
  `dataset_id` (a UUID) and `hack` (`sacred_gold` or `storm_silver`), and the
  two must name the same dataset. Atlas never guesses a dataset for you.
* **Explicit intent.** Detail routes need `fields=slots`, so a new field set
  can be added later without changing what an old request means.
* **Rates** are integers in basis points: 10,000 means 100% of the slot
  shares the table publishes. A rate is not an encounter frequency.
* **Absence is data.** `encounters: null` means the dataset publishes no
  table, which differs from an empty table and from a 0 rate.
* **Errors** have the body `{"error": "<message>"}` with the status codes
  below. A path under `/api` that matches no route is a JSON 404.

## Data routes

### `GET /api/datasets`

Lists imported dataset identities: id, schema version, producer and game.
With `published=true`, only the dataset each hack currently publishes is
listed. The list carries no counts or facts.

### `GET /api/locations?dataset_id=…&hack=…`

Returns the location index: every canonical location page with its sections
and member zones, and every raw zone. Each zone has `has_encounters`, which is
true when the zone has at least one ordinary or Headbutt slot. A zero-share
slot counts; an empty table doesn't. The index carries no slots. It's the only
area listing, so the browser fetches it once per hack.

### `GET /api/locations/{page_id}?dataset_id=…&hack=…&revision_id=…&fields=slots`

Returns one location page pinned to a page revision: its sections, which
zones belong where, and each member zone's encounters. `page_id` is an integer
from 1 to 4,294,967,295. `revision_id` is a decimal string, because revision
ids can exceed what a JavaScript number holds exactly.

### `GET /api/areas/{id}?dataset_id=…&hack=…&fields=slots`

Returns one zone: ROM name, map members, identity and source states,
provenance, `encounters` and `headbutt_encounters`. `id` is an integer from 0
to 65,535. `headbutt_encounters` is `null` for datasets older than schema
version 10. Version 11 adds `special_tree_location`, the pinned Bulbapedia
text for the special Headbutt tree, which only the retail V1.05 images
publish.

## Errors

| Status | When |
| --- | --- |
| 400 | A parameter is missing, malformed or out of range, `hack` doesn't match `dataset_id`, or `fields=slots` is missing. |
| 404 | The dataset, area or page isn't in the database, or no route matches. |
| 503 | No database is configured, or a location route names a dataset older than schema version 9, which has no location catalog. |
| 500 | The database failed; the message is generic and the details go to the log. |

## Operational routes

The browser doesn't call these; they're for operators and CI.

| Route | Answer |
| --- | --- |
| `GET /api/health` | Always 200 `{"status":"ok"}` while the process runs. |
| `GET /api/ready` | 200 when PostgreSQL answers `SELECT 1`; otherwise 503 with `status` set to `unconfigured` or `degraded`. |
| `GET /api/version` | 200 `{"version", "commit"}`; see [R-01](requirements.md#r-01-build-identity). |

## Example

```sh
curl -s 'http://127.0.0.1:8080/api/datasets?published=true'
curl -s "http://127.0.0.1:8080/api/areas/122?dataset_id=$ID&hack=sacred_gold&fields=slots"
```
