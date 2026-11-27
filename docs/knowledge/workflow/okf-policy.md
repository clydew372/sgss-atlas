---
type: Workflow
title: Bundle Policy
description: Project rules for what OKF v0.3 leaves open — resource forms, type vocabulary, trust and lifecycle, index and log roles, and maintenance checks.
tags: [workflow, okf, knowledge]
status: draft
generated: { by: oh-my-pi/anthropic-claude-opus-5-5, at: 2026-11-27T00:00:00Z }
sources:
  - id: okf-spec
    resource: https://github.com/open-knowledge-format/open-knowledge-format/blob/main/SPEC.md
    title: Open Knowledge Format v0.3 specification
---

# Where the bundle lives

`docs/knowledge/`, committed with the repository. The bundle root
`index.md` declares `okf_version: "0.3"` with the bundle `title` and
`description` (OKF §8.1). Harness artifacts are linked from concepts, never
given frontmatter ([d19](../decisions/d19-knowledge-format-boundary.md)).

The repository [README](../../../README.md) and tool READMEs are native entry
points: introduce the project or tool, then link to the authoritative concept.
The [changelog](../../../CHANGELOG.md) records user-visible changes; bundle
`log.md` records work evidence. Neither is a second current-behavior contract.

# Choose a maintenance task

* **Author or reorganize a concept:** use the type requirements and ownership
  rules below; preserve existing paths and criterion IDs.
* **Cite implementation or external material:** use resource forms below.
* **Judge trust or freshness:** use status, authority, and `stale_after` below.
* **Review discovery:** use index/log rules and the maintenance checklist below.

# Resource forms

`resource`, `sources[].resource`, `superseded_by`, and body links take one of
OKF §6's forms. The validator resolves the two that name a file in this
repository and fails when the file is missing:

* **absolute URL** — reachable by anyone, for example the specification above.
  Not fetched: validation is offline and deterministic.
* **Bundle-root path**, beginning with `/` — resolved from `docs/knowledge/`, not the machine filesystem. For example, `/requirements/r02-area-encounters.md` names a concept in the bundle.
* **Relative path** — resolved from the directory of the citing concept. It may point within the bundle or leave it to another repository file; for example, `../../../AGENTS.md` from `docs/knowledge/workflow/okf-policy.md` reaches the repository-root file. Both forms are checked for existence.

OKF v0.3 treats both in-bundle forms as equal; prefer relative paths, which
the bundle already uses. A relative path that leaves `docs/knowledge/` is
*external* to an OKF consumer, which will not read it from disk; the project
validator still checks that it exists in this repository, so implementation
citations cannot silently rot.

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
body. Every concept requires `type`, `title`, `description`, and `generated`;
the validator additionally enforces these type-specific requirements:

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

The validator checks metadata presence, actor/time syntax, headings, selected
body text, `superseded_by` placement and target, and repository path existence.
Timestamps must use the RFC 3339 date-time form with an offset; OKF also
admits a bare date, but date-times compare `verified` against `generated`
exactly. Its actor regex currently accepts
`oh-my-pi/<version>`, `human:<id>`, and `process:<id>`, not every producer name
allowed by OKF §7. This is a tooling limitation, not a narrower OKF standard.
It does not assess claim truth, source authority, or the human meaning of a
concept. It also does not fetch URLs, resolve heading fragments, require
child-directory entries, or validate executor/attester
resource targets. Review those separately; a green validator is structural
evidence only.

# Status and authority

`draft` is the authoring default by project convention, not a validator-applied
value; use it for concepts that have not been accepted as stable. `stable`
means the concept is intended to be relied on, but a decision's resolution
remains project guidance until superseded as described in that decision.
`deprecated` preserves a retired concept for history and links; when another
concept replaces it, `superseded_by` names that concept (OKF §5.4). To move or
rename a concept, leave a short deprecated stub at the old path with
`superseded_by` pointing at the new one, so existing links keep working. Follow the
outcomes in [Decisions](../decisions/) unless recording a superseding decision;
do not infer human approval from a status label. The validator does not restrict
the status vocabulary or enforce transitions.

Only a verification event at or after `generated.at` counts (OKF §5.3). An
agent's meaningful rewrite of a human-verified concept therefore drops it out
of the human-reviewed tier; keep the old `verified` entry as history and ask
for a fresh review rather than moving its timestamp.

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

`index.md` answers "what is here, and which concept should I open?" Each
category index lists every direct concept as a bullet whose link text is the
concept's `title`, followed by ` - ` and its `description`, both copied
verbatim from frontmatter (OKF §8) and grouped under task headings. A concept's `description` is therefore its preview: write it to tell
a reader whether to open the concept, and fix a weak preview in the concept,
not the index. The bundle-root index is a task router; its previews name the
task, and its `Browse the bundle` section lists every category.
`log.md` answers "what changed and when", is newest-first, and records one
entry per work item. The validator checks index links, direct-concept coverage,
category-index titles and descriptions, and log ordering; reviewers check that
groupings and task routes remain useful.

# Maintenance and ownership

* Keep existing concept paths and requirement IDs stable. Change a current
  contract in place; preserve a decision's rationale or supersede it explicitly.
* Keep indexes as previews and routes, not miniature copies of every contract.
  Put operational commands in runbooks, observable obligations in requirements,
  partitions in models, and implementation ownership in architecture.
* Give a long concept a short contract and task/section routes before detailed
  tables or rationale. Keep one concept per knowledge concern, not one per
  arbitrary line budget; do not remove required exceptions to shorten a page.
* Cite the implementation file for current behavior. Label historical findings
  and measurement scope; logs are history, not evidence of present behavior.
* Refresh `generated` on meaningful changes. Never add `verified` merely
  because Markdown validation passed: structural validity is not source truth.
* After an edit, traverse README → bundle index → category → concept; check
  local heading fragments, outgoing links, source IDs/footnotes, and child
  directory coverage separately from validation. Exercise changed runnable
  instructions without destructive operations. Update the containing index
  when its preview changes and record the work item in `log.md`.

# Attested computations

Used for any number that must not be improvised: performance measurements,
extraction coverage counts, and data invariants. An agent may bind `parameters`
only. The computation, executor, and attester are authored by a human-reviewed
change and are never edited by an agent during a work item.
