---
type: Workflow
title: Bundle Policy
description: The decisions OKF v0.2 leaves open, fixed for this project.
tags: [workflow, okf, knowledge]
status: draft
generated: { by: oh-my-pi/openai-codex-gpt-6.1-sol, at: 2026-10-12T00:00:00Z }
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
* **Bundle-root path**, beginning with `/` — resolved from `docs/knowledge/`, not the machine filesystem. For example, `/requirements/r02-area-encounters.md` names a concept in the bundle.
* **Relative path** — resolved from the directory of the citing concept. It may point within the bundle or leave it to another repository file; for example, `../../../AGENTS.md` from `docs/knowledge/workflow/okf-policy.md` reaches the repository-root file. Both forms are checked for existence.

An absolute URL is external and is not fetched. A source outside the repository
without a followable repository path uses a scope descriptor in OKF §5.1 form:
name the material and external repository, system, archive, collection, or known
path, and state retrieval limits without inventing unavailable locators. This is
not a substitute for a followable resource when one exists. Session-origin
requirements may name the session and state that no durable source artifact is
available. `file://` is rejected because it names a host-local file.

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
| `Requirement` | `Oracle` and `Acceptance` body headings |
| `Architecture` | A `Testability` body heading |
| `Performance Budget` | `metric` and `threshold` keys |
| `Prototype Result` | `Numbers` and `Limits` body headings |
| `Attested Computation` | `runtime`, `executor`, `attester`, `stale_after` keys |
| `Suppression Record` | A `reason` key |
| `Workflow Decision` | The three resolution body sections |
| `Reference Audit` | The coverage matrix header row |

The validator enforces the listed required keys or body headings and common
metadata presence. It does not assess whether a claim is true, a source is
authoritative, or the human meaning of a concept is sound.

# Status and authority

`draft` is the authoring default by project convention, not a validator-applied
value; use it for concepts that have not been accepted as stable. `stable`
means the concept is intended to be relied on, but a decision's resolution
remains project guidance until superseded as described in that decision.
`deprecated` preserves a superseded concept for history and links. Follow the
outcomes in [Decisions](../decisions/) unless recording a superseding decision;
do not infer human approval from a status label. The validator does not restrict
the status vocabulary or enforce transitions.

The validator checks that `stable` has at least one syntactically valid
`verified` entry and validates actor/time shape. It does not prove that a human
approved the concept, that a `process:` actor ran a deterministic check, that
the check passed, or that a status transition was authorized. Those
provenance, evidence, and approval judgments remain review responsibilities.

Changing a concept from `draft` to `stable` requires human approval under
[AGENTS.md](../../../AGENTS.md#human-gates), even if a machine verifier exists.
Status describes knowledge review, not whether the documented feature is
implemented.

# `stale_after` policy

Required on `Attested Computation` concepts, where the number is bound to a
machine and a toolchain. Optional elsewhere. A concept is stale when
`now >= stale_after`; a stale concept is a review trigger, not a validation
failure.

# `index.md` versus `log.md`

`index.md` answers "what is here, and which concept should I open?" Each index
lists every direct concept and child directory with a concise, accurate
description; entries follow the hierarchy so readers can navigate one level at
a time. Descriptions SHOULD match the linked concept's `description`.
`log.md` answers "what changed and when", is newest-first, and records one
entry per work item. The validator checks index links, direct-concept coverage,
and log ordering; reviewers check that summaries and routes remain useful.

# Maintenance and ownership

* Keep existing concept paths and requirement IDs stable. Change a current
  contract in place; preserve a decision's rationale or supersede it explicitly.
* Keep indexes as previews and routes, not miniature copies of every contract.
  Put operational commands in runbooks, observable obligations in requirements,
  partitions in models, and implementation ownership in architecture.
* Cite the implementation file for current behavior. Label historical findings
  and measurement scope; logs are history, not evidence of present behavior.
* Refresh `generated` on meaningful changes. Never add `verified` merely
  because Markdown validation passed: structural validity is not source truth.
* After an edit, traverse the entry point to the changed concept, check its
  outgoing links, and exercise any changed runnable instructions without
  destructive operations. Update the containing index and work-item log.

# Attested computations

Used for any number that must not be improvised: performance measurements,
extraction coverage counts, and data invariants. An agent may bind `parameters`
only. The computation, executor, and attester are authored by a human-reviewed
change and are never edited by an agent during a work item.
