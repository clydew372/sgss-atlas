---
type: Requirement
title: R-01 Service Identity Endpoint
description: The service reports its version and the git commit it was built from, and reports an explicit sentinel when that metadata is absent.
tags: [requirement, observability]
status: draft
generated: { by: oh-my-pi/openai-codex-gpt-6-luna, at: 2026-10-12T00:00:00Z }
sources:
  - id: model
    resource: /models/version-endpoint.md
    title: Version endpoint decision table and obligations
  - id: endpoint
    resource: ../../../crates/api/src/main.rs
    title: Version route
  - id: identity-type
    resource: ../../../crates/domain/src/lib.rs
    title: Build identity payload and commit decoding
---

# Start here

Use the [acceptance table](#acceptance) for the HTTP contract and the
[version model](../models/version-endpoint.md) for commit-input partitions.

# Statement

`GET /api/version` returns HTTP 200 and a JSON object containing exactly the
keys `version` and `commit`. `version` is the crate version of the running
binary. `commit` is the 40-character lowercase hexadecimal git commit the binary
was built from, or the literal string `"unknown"` when no valid commit was
available at build time.

# Rationale

A deployed build must be identifiable from outside. Without it, a bug report
cannot be tied to a revision, and a stale deployment is indistinguishable from a
current one. R-01 was the initial service-contract slice; the current data
vertical slice is specified in [R-02](r02-area-encounters.md).

# Oracle

Correctness is recognized without reading the implementation:

* **Interior point** — with build metadata `0123456789abcdef0123456789abcdef01234567` (40 lowercase hex), the response body's `commit` equals that string.
* **Absent** — with no build metadata, `commit` equals `"unknown"`.
* **Boundary, off-point** — with 39 or 41 characters, `commit` equals
  `"unknown"`.
* **Boundary, on-point** — with exactly 40 characters that are not lowercase
  hex, `commit` equals `"unknown"`.
* **Domain closure** — two different rejected inputs produce the same value.
* **Interface** — the JSON key set is exactly `{version, commit}`.

Each row is checkable by reading a response body, so every row is an oracle. The
values are computed from the decision table, not observed from the
implementation.

# Acceptance

| ID | Observable obligation | Evidence |
| --- | --- | --- |
| AC-1 | `GET /api/version` answers 200 with exactly the `version` and `commit` keys. | HTTP response and exact key-set assertion. |
| AC-2 | A valid 40-character lowercase hexadecimal commit is returned unchanged; absent or invalid metadata returns `"unknown"`. | Unit tests at valid, absent, and invalid input boundaries. |

# Performance

No metric applies. The endpoint performs no I/O and is on no hot path; it is
excluded from the [performance budget](../architecture/performance-budget.md)
deliberately, and adding a metric here would be a metric that measures nothing.

# Out of scope

Build timestamps, build host, branch name, and dirty-tree markers. Each would
need its own oracle for a value nobody has asked for.
