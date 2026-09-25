---
type: Interface Contract
title: Interface Information Budget
description: The minimum-information and maximum-information principles applied to the area-detail interface.
tags: [architecture, interfaces, performance]
status: draft
generated: { by: oh-my-pi/deepseek-v4.1-flash, at: 2026-09-22T00:00:00Z }
---

# The interface

`GET /api/areas/{id}` returns one area with its encounter slots. It is the
interface most exposed to both directions of the information budget: the server
answers, and the browser asks.

Every dataset and area request names both `dataset_id` (from `GET /api/datasets`)
and `hack`; the pair must identify the same imported dataset. No route silently
chooses the newest dataset or merges facts across hack/version identities.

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

* `?fields=slots` — the caller wants encounter data, not presentation metadata.
* `?region=johto` on the list endpoint — a filter, not a post-filter, so the
  database can use an index.
* `?order=any` on search — explicitly permits an unordered scan; the caller
  that needs a stable order asks for it.

Why intent matters: "find any match, in any order" permits a contiguous scan
that ordered iteration forbids.

# The resolution rule

The two principles point in opposite directions on purpose. They are resolved by
**placement**, not compromise: terse contract where the service answers,
intent-rich request where the caller has intent to give.

Where both are plausible, asymmetric reversibility decides: adding a richer
request later is safe, retracting a published promise is not. Prefer the
affordance you can add later over the promise you cannot retract.

# Entitlement

A richer affordance is added only when both factors are named:

1. **Likelihood of being a bottleneck**, from stated requirements. The area
   detail endpoint is hit on every map click, so `?fields=` is justified.
2. **Blast radius.** The HTTP surface is consumed by a browser client shipped in
   the same deploy, so a change is a coordinated release rather than a
   months-long compatibility window. The database schema, which persists, is
   where extension paths are carried from the start.

# Testability

Both directions are observable: the served JSON is asserted field-by-field in
tests, so adding a promise fails the test that pins the exact key set; and the
query plan for an intent-rich request is checkable with `EXPLAIN`, so a filter
that silently becomes a post-filter is detectable.
