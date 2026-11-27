---
type: Requirement
title: R-01 Service Identity Endpoint
description: The service reports its version and the git commit it was built from, and reports an explicit sentinel when that metadata is absent.
status: draft
generated: { by: oh-my-pi/anthropic-claude-opus-5-5, at: 2026-11-27T00:00:00Z }
sources:
  - { id: endpoint, resource: ../../../crates/api/src/main.rs }
  - { id: decoder, resource: ../../../crates/domain/src/lib.rs }
  - { id: build-metadata, resource: ../../../crates/domain/build.rs }
---

# Statement

`GET /api/version` returns 200 and a JSON object with exactly `version` (the
running crate version) and `commit`: the 40-character lowercase hex commit the
binary was built from, or `"unknown"` when no valid commit was available. The
commit is captured at build time, never read per request, so a deployed build
is identifiable and cannot drift from its binary.

# Oracle

| Build-time commit | `commit` |
| --- | --- |
| 40 lowercase hex characters | that value, unchanged |
| unset or empty | `"unknown"` |
| 39 or 41 characters | `"unknown"` |
| 40 characters, mixed case or non-hex | `"unknown"` |

Every rejected input maps to the one sentinel, so two different rejected inputs
must produce the same value. Decoding is a pure function tested directly; the
route is tested once for wiring and its exact key set.

# Acceptance

| ID | Obligation | Evidence |
| --- | --- | --- |
| AC-1 | 200 with exactly the `version` and `commit` keys. | Route test asserting the key set. |
| AC-2 | A valid commit is returned unchanged; absent or invalid metadata returns `"unknown"`. | Unit tests at each row of the oracle. |

No performance metric applies: the endpoint does no I/O. Build time, host,
branch and dirty-tree markers are out of scope.
