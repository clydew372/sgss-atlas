---
type: Interface Contract
title: Interface Information Budget
description: Minimum-information responses and intent-bearing requests applied to dataset, area, and canonical-location HTTP contracts.
tags: [architecture, interfaces, performance, api]
status: draft
generated: { by: oh-my-pi/openai-codex-gpt-6-luna, at: 2026-10-12T00:00:00Z }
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

* `?fields=slots` on area and page detail — requests encounter facts with the
  selected location rather than receiving them during navigation boot.
* `?region=<region>` on area listing — asks PostgreSQL to filter a legacy or
  direct area-list consumer's dataset instead of the browser post-filtering.
* `?fields=encounter_presence` on area listing — requests one slot-existence
  boolean per identity without fetching every area's detail. Zero-rate slots
  count; absent and empty lists do not.
* `?published=true` on dataset listing — resolves the atomically imported
  publication per hack instead of making the browser guess from version text.
* `/api/locations` requests the full page/zone navigation index without slots;
  the exact page-detail request fetches all page members at once.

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

A richer affordance is added only when both factors are named:
1. **Likelihood of being a bottleneck**, from stated requirements. Area and
   page details are requested on selection and can include many slots, so
   explicit `fields=slots` and bounded set-based queries are justified.
   Location index is required at browser boot and omits detailed provenance and
   slots.
2. **Blast radius.** The HTTP surface has one coordinated browser consumer, but
   the location projection and API contract outlive a browser build; migrate and
   update the response types together. Publication storage remains an independent,
   constrained migration.

Frontend-only typed inputs are compile-time contracts, not HTTP affordances.
`DatasetIndex` and `DatasetAreaDetail` name the existing inputs to location
grouping. Their bottleneck likelihood is low: they add no request, runtime
decoding, or response field. Their blast radius is bounded to TypeScript
consumers of the grouping helpers; structural assignments expose drift at
compile time. Keep these types at the shared location-page boundary rather
than promising additional server data.

`EncounterTimeView` is another frontend-only contract: it selects Morning,
Day, Night or full comparison for renderer consumers. Bottleneck likelihood
is low: filtering uses already requested area/page slots and adds no request
or wire field. Blast radius is limited to App and the paired chart renderers;
it does not change producer facts, complete-source floor grouping, or HTTP
contracts. Keep time local to presentation rather than adding an unneeded
time-scoped serving promise.

Neither response promises ordering outside stored producer ordinals, a count,
positive-rate availability, or encounter completeness.

# Testability

Both directions are observable: the served JSON is asserted field-by-field in
tests, so adding a promise fails the test that pins the exact key set; and the
query plan for an intent-rich request is checkable with `EXPLAIN`, so a filter
that silently becomes a post-filter is detectable.
