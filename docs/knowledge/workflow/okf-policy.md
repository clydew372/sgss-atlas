---
type: Workflow
title: Bundle Policy
description: The decisions OKF v0.2 leaves open, fixed for this project.
tags: [workflow, okf, knowledge]
status: draft
generated: { by: oh-my-pi/openai-codex-gpt-6-luna, at: 2026-10-04T00:00:00Z }
sources:
  - id: okf-spec
    resource: https://github.com/GoogleCloudPlatform/open-knowledge-format/blob/main/SPEC.md
    title: Open Knowledge Format v0.2 specification
---

# Where the bundle lives

`docs/knowledge/`, committed with the repository. The bundle root
`index.md` declares `okf_version: "0.2"`. Harness artifacts are linked from
concepts, never given frontmatter.

# Resource forms

`resource`, `sources[].resource`, and body links take one of OKF §6.2's forms.
The validator resolves the two that name a file in this repository and fails
when the file is missing:

* **absolute URL** — reachable by anyone, for example the specification above.
  Not fetched: validation is offline and deterministic.
* **bundle-relative path**, beginning with `/` — a concept or an asset in this
  repository. Checked.
* **relative path**, resolved against the citing concept. Checked.

A source this repository cannot contain gets a **scope descriptor** instead,
written `scope: <what it is>; outside this repository at <path>`. §5.1 allows a
descriptor for an artifact a consumer cannot follow, which is every corpus in
the [reference audit](../audits/reference-audit.md): a copyrighted book, a
course document, the hack's own documents, and the ROM library are deliberately
not mirrored here, and the descriptor keeps the path a human needs to find
them.

`file://` is **rejected**, not resolved. It names a file on the machine running
the validator, so a bundle citing one passes on the author's workstation and
fails on every other machine — the mistake surfaces in CI, where it cannot be
diagnosed, instead of at the point it was made.

# Type vocabulary

Fixed and closed. A new type requires editing the vocabulary list in
`scripts/okf-validate.ts`, which makes the change visible in review.

`Architecture`, `Attested Computation`, `Baseline`, `Data Classification`,
`Defect Taxonomy`, `Domain Note`, `Interface Contract`, `Model`,
`Performance Budget`, `Prototype Result`, `Reference Audit`, `Requirement`,
`Runbook`, `Suppression Record`, `System Concept`, `Workflow`,
`Workflow Decision`.

# Required families per type

These are project conventions layered on OKF's optional metadata and free-form
body; the validator enforces the listed requirements:

| Type | Also required |
| --- | --- |
| `Requirement` | `## Oracle` and `## Acceptance` body sections |
| `Architecture` | A `## Testability` body section |
| `Performance Budget` | `metric` and `threshold` keys |
| `Prototype Result` | `## Numbers` and `## Limits` body sections |
| `Attested Computation` | `runtime`, `executor`, `attester`, `stale_after` keys |
| `Suppression Record` | A `reason` key |
| `Workflow Decision` | The three resolution body sections |
| `Reference Audit` | The coverage matrix header row |

Every concept also carries `title`, `description`, and `generated` by project
convention, although OKF v0.2 requires only `type`.

# Status transitions

* `draft` is the default for anything an agent wrote. No verification needed.
* `draft` → `stable` requires at least one `verified` entry, and that entry is
  either a `human:<id>` sign-off or a `process:` actor backed by a deterministic
  check. The validator enforces the presence; the choice of verifier is review.
* `stable` → `deprecated` when a concept is superseded. Deprecated concepts stay
  for links and history and are not deleted.

# `stale_after` policy

Required on `Attested Computation` concepts, where the number is bound to a
machine and a toolchain. Optional elsewhere. A concept is stale when
`now >= stale_after`; a stale concept is a review trigger, not a validation
failure.

# `index.md` versus `log.md`

`index.md` answers "what exists here and why would I open it" and is updated
in the same change that adds or removes a concept; the validator fails when it
is not. `log.md` answers "what changed and when", is newest-first, and replaces
standups: one entry per work item, naming the decision or the defect class.

# Attested computations

Used for any number that must not be improvised: performance measurements,
extraction coverage counts, and data invariants. An agent may bind `parameters`
only. The computation, executor, and attester are authored by a human-reviewed
change and are never edited by an agent during a work item.
