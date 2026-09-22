---
type: Data Classification
title: Data Classification
description: Ownership, access, and lifetime classes for the data this system moves, decided before any interface is written.
tags: [architecture, performance, concurrency, ownership]
status: draft
generated: { by: oh-my-pi/deepseek-v4.1-flash, at: 2026-09-22T00:00:00Z }
---

# Why this exists

Muddled ownership is the usual cause of excessive copying, and retrofitted
thread safety is the usual cause of a rewrite. Every datum gets a class, an
owner, and a lifetime before the interface that carries it is written.

# Classes

| Datum | Class | Owner | Accessors | Lifetime |
| --- | --- | --- | --- | --- |
| ROM image bytes | Read-only | `sgss-extract` process | Parse stages, by borrowed slice | Process lifetime; never mutated |
| Parsed area / encounter records | Exclusive, then read-only | Extraction run, then the database | Build phase mutates, publish phase borrows | Built once per extraction, then frozen |
| PostgreSQL tables | Shared-for-write | The database | HTTP handlers via pooled connections | Persistent |
| Connection pool | Shared-for-write | The API process | Every handler, by clone of the pool handle | Process lifetime |
| HTTP response body buffer | Exclusive | One request at a time | The owning request only | Request lifetime; reused, never shared |
| Static frontend assets | Read-only | The API process | Every request, by path | Deploy lifetime |

# Rules

* The ROM image is read-only and borrowed. Nothing copies it whole; parse
  stages take slices.
* The extraction build phase is exclusive by construction: one writer, no
  sharing, no synchronisation. Concurrency is introduced only at the publish
  boundary, where a single transaction commits.
* Shared-for-write is confined to the database and the connection pool. No
  in-process mutable global state is added; a new one requires an entry here
  first.
* The response buffer is exclusive to one request. It is reused across requests
  only when the runtime guarantees no two requests hold it at once; otherwise
  each worker keeps its own.

# Thread safety

Thread safety is never retrofitted. A component is classified here before its
interface exists. Pooled handles are `Send + Sync`; anything holding a borrowed
slice of the ROM is neither, and stays inside the extraction process.

# Testability

Each class is observable: the read-only classes are immutable by type, the
exclusive response buffer is verifiable by its allocation count
([attestation](../computations/bench-encode-attestation.md)), and
shared-for-write is exercised through one transaction per request so a test can
assert valid-to-valid transitions.
