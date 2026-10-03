---
type: Interface Contract
title: Interface Information Budget
description: Minimum-information responses and intent-bearing requests applied to the implemented area-list and area-detail API.
tags: [architecture, interfaces, performance, api]
status: draft
generated: { by: oh-my-pi/deepseek-v4.1-flash, at: 2026-09-24T00:00:00Z }
---

# The interface

`GET /api/areas/{id}` returns one area with its encounter data. This interface
exposes both directions of the information budget: the server answers and the
browser asks.

Every area request names both `dataset_id` and `hack`; the pair must identify
the same imported dataset. `GET /api/datasets?published=true` explicitly requests
server-owned publications; an unfiltered dataset request still returns history.
Area routes never silently choose a newer dataset or merge identities.

# Serving side — minimum information

The response promises only what the caller asked for:

* Area identity, display name, region, and the encounter slots.
* Slot rates as basis points, an exact integer, with no float formatting.
* **No total slot count, no slot ordering guarantee, no capacity or layout
  field, and no "encounters are complete" flag.**

Why the refusals matter: a published count lets clients stop requesting the
slot list and depend on it; a published ordering becomes a contract the query
plan must then preserve; a capacity field forecloses ever computing slots in a
different representation. Each of those is a promise that cannot be retracted
once a client relies on it.

# Requesting side — maximum information

The caller states intent, so the server may choose a cheaper plan:

* `?fields=slots` on area detail — requests encounter data rather than
  presentation metadata.
* `?region=<region>` on area listing — asks PostgreSQL to filter the dataset's
  areas instead of the browser post-filtering them.
* `?fields=encounter_presence` on area listing — requests one slot-existence
  boolean per identity without fetching every area's detail. Zero-rate slots
  count; absent and empty lists do not. The unrequested response stays unchanged.
* `?published=true` on dataset listing — resolves the atomically imported
  publication per hack instead of making the browser guess from version text.

The implemented contract has no search or ordering query. Those examples are
not API affordances today; add intent parameters only when a requirement and
budget justify them.

# The resolution rule

The two principles point in opposite directions on purpose. They are resolved by
**placement**, not compromise: terse contract where the service answers,
intent-rich request where the caller has intent to give.

Where both are plausible, asymmetric reversibility decides: adding a richer
request later is safe, retracting a published promise is not. Prefer the
affordance you can add later over the promise you cannot retract.

# Entitlement

A richer affordance is added only when both factors are named:
1. **Likelihood of being a bottleneck**, from stated requirements. Area detail
   is requested when a user selects an area, so explicit `fields=slots` and a
   bounded joined query are justified.
2. **Blast radius.** The HTTP surface is consumed by a browser client shipped in
   the same deploy, so API changes are coordinated; the persistent database
   schema has a wider lifetime and is extended deliberately.
   Published-only identity and encounter-presence requests are justified by
   the single Area control's boot path (likelihood) and one browser shipped
   with the API (blast radius). Publication storage outlives the client and is
   constrained and migrated independently. Neither response promises ordering,
   a count, positive-rate availability, or encounter completeness.

# Testability

Both directions are observable: the served JSON is asserted field-by-field in
tests, so adding a promise fails the test that pins the exact key set; and the
query plan for an intent-rich request is checkable with `EXPLAIN`, so a filter
that silently becomes a post-filter is detectable.
