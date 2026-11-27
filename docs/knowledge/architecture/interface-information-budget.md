---
type: Interface Contract
title: Interface Information Budget
description: Minimum-information responses, intent-bearing requests, and the entitlement record for every public HTTP, Rust and frontend interface.
tags: [architecture, interfaces, performance, api]
status: draft
generated: { by: oh-my-pi/anthropic-claude-opus-5-5, at: 2026-11-27T00:00:00Z }
sources:
  - id: routes
    resource: ../../../crates/api/src/area.rs
    title: Dataset and area request/response contract
  - id: location-routes
    resource: ../../../crates/api/src/area/location.rs
    title: Scoped canonical location contract
  - id: consumer
    resource: ../../../src/api.ts
    title: Browser request intent and response types
---
## Start here

For the exact route and field contract, read [Dataset Ingestion and Area
Serving](dataset-ingestion-and-area-serving.md). This concept explains why
those requests and responses carry the stated information and what they do not
promise.

# The interface

Dataset, area, and location routes expose both directions of the information
budget: the server answers only the scoped request, and the browser states its
intent.

Every area/location request names both `dataset_id` and `hack`; the pair must
identify the same imported dataset. Page detail also names a page ID and exact
decimal-string revision. `GET /api/datasets?published=true` explicitly requests
server-owned publications; an unfiltered dataset request still returns history.
Routes never silently choose a newer dataset or merge identities.

# Serving side — minimum information

The response promises only what the caller asked for:

* Area identity, ROM name, region, map members, tagged identity/source state,
  provenance, and requested encounter slots.
* Canonical page title/revision, section paths, exact memberships, pinned source
  metadata, and independent member-zone encounter details on page detail.
* Slot rates as basis points, an exact integer, with no float formatting.
* No total slot count, slot ordering guarantee, capacity or layout field, or
  encounter-completeness flag.

Those refusals avoid contracts that bind query plans or imply facts the producer
does not attest.

The browser types each response by the fields it reads and does not re-check
them. Scalar ranges are enforced by the schema's CHECK constraints, and
page/section/zone membership reciprocity by the producer's conformance attester
and the membership foreign keys. A second check in the browser would only
repeat those checks on every load. A failed request still becomes a
user-visible `ApiError`.

# Requesting side — maximum information

The caller states intent, so the server may choose a cheaper plan:

* `fields=slots`, required on area and page detail — the caller states that
  it wants encounter facts for the selected location, which navigation boot
  never receives.
* `?published=true` on dataset listing — resolves the atomically imported
  publication per hack instead of making the browser guess from version text.
* `/api/locations` requests the full page/zone navigation index without slots;
  the exact page-detail request fetches all page members at once.

There is no separate area list: the location index already carries every
zone's identity, region and slot presence (`has_encounters`; zero-rate slots
count, absent and empty lists do not), and a second route promising the same
facts would be a second contract to keep for no consumer.

The API has no search or pagination parameters: current index/page consumption
requires the complete attested catalog and every page member. Add further
affordances only when a requirement and budget justify them.

# The resolution rule

The two principles point in opposite directions on purpose. They are resolved by
**placement**, not compromise: terse contract where the service answers,
intent-rich request where the caller has intent to give.

Where both are plausible, asymmetric reversibility decides: adding a richer
request later is safe, retracting a published promise is not. Prefer the
affordance you can add later over the promise you cannot retract.

# Entitlement

A richer affordance is added only when both factors are named. This table is
the project's single entitlement record; [AGENTS.md](../../../AGENTS.md)
requires a row for every new public interface.

| Affordance | Bottleneck likelihood | Blast radius |
| --- | --- | --- |
| `GET /api/areas/{id}` with required `fields=slots` | Requested on selection and may return many slots; one set-based statement regardless of slot count. | Public HTTP contract with one coordinated browser consumer; the contract outlives a browser build. |
| `headbutt_encounters` and `special_tree_location` on area and page-member detail | Up to three six-slot groups per member, read in the same statement; `special_tree_location` is one nullable 1–256-character string from the tree-count row, so the statement count is unchanged. | Persisted with dataset-scoped facts; imports before schema v10 return `null`, v10 empty groups stay explicit, and imports before v11 have no special-tree text. |
| `GET /api/locations` | Required at navigation boot; omits detailed provenance and slots. | The location projection and contract outlive a browser build; migrate and update the response types together. |
| `GET /api/locations/{page_id}` with explicit revision and `fields=slots` | Returns every member table for the selected article in one statement. | As for the index; no ordering beyond producer ordinals, counts, completeness, or merged cross-hack data. |
| `GET /api/datasets?published=true` and the per-hack publication pointer | Every browsing session; avoids guessing publication from version text or fetching every detail to fill the selector. | One browser consumer; publication storage remains an independent, constrained migration. |
| Rust `import_json` and `migrate_database` | Low; once per import or service start. | The API package's binaries, which change together with either signature. |
| Browser canonical-page and exact-zone projections | One index at boot; detail loads per page/revision owner, not per section or member. | The browser and projection tests; member tables keep independent facts and rates. |
| Frontend `DatasetIndex` and `DatasetAreaDetail` | Low; no request, runtime decoding or wire field. | TypeScript consumers of the grouping helpers; structural assignment exposes drift at compile time. |
| Frontend `EncounterTimeView` | Low; filters already-requested slots. | App and the chart renderers; no producer facts, complete-source floor grouping or HTTP contract change. |

Frontend-only types are compile-time contracts, not HTTP affordances; keep them
at the shared location-page boundary rather than promising additional server
data. No response promises ordering outside stored producer ordinals, a count,
positive-rate availability, or encounter completeness.

# Testability

`/api/version` pins its exact key set in a route test, so an added field fails
it. Data routes are asserted field by field in the disposable-schema lifecycle
test, which does not reject added fields: review any response-shape change
against this concept. A filter that silently becomes a post-filter can be found
by running `EXPLAIN` on the route's statement; no test does this.
