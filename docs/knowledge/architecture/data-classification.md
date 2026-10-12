---
type: Data Classification
title: Data Classification
description: Ownership, access, and lifetime classes for the data this system moves, decided before any interface is written.
tags: [architecture, performance, concurrency, ownership]
status: draft
generated: { by: oh-my-pi/openai-codex-gpt-6-luna, at: 2026-10-12T00:00:00Z }
---

# Why this exists

Muddled ownership is the usual cause of excessive copying, and retrofitted
thread safety is the usual cause of a rewrite. Every datum gets a class, an
owner, and a lifetime before the interface that carries it is written.

# Classes

| Datum | Class | Owner | Accessors | Lifetime |
| --- | --- | --- | --- | --- |
| ROM image bytes | Read-only | Offline Atlas map builder; `sgss-data` for dataset extraction | Map builder reads the matrix, zone table, and map assets | Build only; no runtime/import reads |
| Parsed area / encounter records | Exclusive, then read-only | Import command, then PostgreSQL | Producer parser builds typed values; one importer transaction publishes | One import; database rows persist |
| Dataset, area, species/form, encounter, and provenance rows | Shared-for-write | PostgreSQL | Import command in one transaction; API handlers by pooled connection | Persistent per dataset identity |
| Current publication pointer per hack | Shared-for-write | PostgreSQL | Import command updates inside its projection transaction; API reads explicitly requested published identities | Persistent per hack; historical datasets remain separate |
| Connection pool | Shared-for-write | The API process | Every handler, by clone of the pool handle | Process lifetime |
| Static frontend assets | Read-only | The API process | Every request, by path | Deploy lifetime |

The area-encoding buffer in the benchmark crate is benchmark-local state, not
the HTTP response buffer or a production API ownership guarantee; see the
[prototype](../prototypes/response-encoding.md).

# Rules

* `sgss-data` owns ROM-to-dataset extraction. Atlas's offline overworld-map
  builder is the only other ROM reader; the API and importer never open ROM
  images.
* Atlas parses and attests producer output before opening the publication
  transaction. The transaction replaces one dataset identity's slice and its
  hack's publication pointer, then commits once; PostgreSQL is read-only between imports.
* Shared-for-write is confined to PostgreSQL and the connection pool. No
  in-process mutable global state is added; a new one requires an entry here
  first.
* The encoding benchmark owns and reuses its local buffer across measured calls;
  this does not describe a production HTTP response buffer.

# Thread safety

Thread safety is never retrofitted. A component is classified here before its
interface exists. Pooled handles are `Send + Sync`; producer-parser borrowed ROM
slices stay inside the extraction process, while the Atlas map builder reads ROMs
only during its offline asset build.

# Testability

Read-only data is observed through its API results; database writes are
transactional during import, while location reads use read-only repeatable-read
transactions. The encoding-buffer allocation invariant belongs to the
benchmark attestation, not the serving API.
