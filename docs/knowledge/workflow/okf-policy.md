---
type: Workflow
title: Bundle Policy
description: Project rules for what OKF v0.3 leaves open — resource forms, type vocabulary, trust and lifecycle, indexes, and maintenance checks.
status: draft
generated: { by: oh-my-pi/anthropic-claude-opus-5-5, at: 2026-11-27T00:00:00Z }
sources:
  - { id: okf-spec, resource: https://github.com/open-knowledge-format/open-knowledge-format/blob/main/SPEC.md }
  - { id: validator, resource: ../../../scripts/okf-validate.ts }
---

# Layout and ownership

The bundle is `docs/knowledge/`; its root `index.md` declares
`okf_version: "0.3"`. The [README](../../../README.md) and tool READMEs
introduce and link; the [changelog](../../../CHANGELOG.md) lists user-visible
changes; commit messages hold work evidence. None of them is a second contract.

One concern, one owner: requirements own observable obligations and their
partitions, architecture owns implementation contracts, runbooks own commands,
[decisions](decisions.md) own rationale. Link instead of repeating. Keep each
concept short: contract first, detail only where a reader needs it, without
dropping required exceptions. To move a concept, update every inbound link in
the same commit.

# Resource forms

`resource`, `sources[].resource`, `superseded_by` and body links use an
absolute URL (not fetched), a bundle-root path starting with `/`, or a path
relative to the citing file (preferred; it may leave the bundle). The validator
fails when a repository path does not exist. Material outside the repository is
a `scope:` descriptor naming the source and its location or retrieval limits.
`file://` is rejected because it is host-local.

# Types

The vocabulary is closed; adding a type means editing `VOCABULARY` in
`scripts/okf-validate.ts`. Every concept needs `type`, `title`, `description`
and `generated`; timestamps are RFC 3339 date-times with an offset, and actors
are `oh-my-pi/<model>`, `human:<id>` or `process:<id>`.

| Type | Also required |
| --- | --- |
| `Requirement` | `Oracle` and `Acceptance` headings |
| `Architecture` | `Testability` heading |
| `Performance Budget` | `metric` and `threshold` keys |
| `Prototype Result` | `Numbers` and `Limits` headings |
| `Attested Computation` | `runtime`, `executor`, `attester`, `stale_after` keys |
| `Suppression Record` | `reason` key |
| `Workflow Decision` | `Winner`, `How the loser's purpose survives`, `Enforced where` headings |

# Status and trust

`draft` is the default. `stable` needs at least one `verified` entry and human
approval; only a verification at or after `generated.at` counts, so an agent
rewrite of a verified concept needs a fresh review (keep the old entry).
`deprecated` marks retired content, with `superseded_by` naming its
replacement. Status is about knowledge review, not feature delivery. A concept
past its `stale_after` should be re-checked; that is not a validation failure.
Never add `verified` because the validator passed: it checks structure, links
and paths, not truth, heading fragments or approvals.

# Indexes

Each category `index.md` lists every direct concept as a bullet linking its
file with the concept's `title` as link text, then ` - ` and its `description`,
copied verbatim from frontmatter, so write descriptions as previews. The root
index is a task router and lists every category.

# Maintenance checks

After an edit: run `bun run validate:okf`; follow README → index → category →
concept; check heading fragments and outgoing links; smoke-test changed commands
without destructive steps; refresh `generated`.
