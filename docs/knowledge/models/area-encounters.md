---
type: Model
title: Area Encounters
description: Import lifecycle, area API partitions, and browser transitions for R-02.
tags: [model, data-flow, state-graph, domain-partition]
status: draft
generated: { by: oh-my-pi/openai-codex-gpt-6-luna, at: 2026-09-24T00:00:00Z }
sources:
  - id: requirement
    resource: /requirements/r02-area-encounters.md
    title: R-02 Area Encounter Data Vertical Slice
---

# Model

R-02 combines a data lifecycle, identifier/range boundaries, and two user-state
machines. This model is the oracle checklist, not an implementation outline.

## Import data flow

| Input state | Required next stage | Observable result |
| --- | --- | --- |
| Malformed JSON | Stop before database transaction | Error; all existing rows unchanged |
| Unsupported schema major, including genuine v3 input | Producer version probe rejects before full parsing | Error names schema mismatch; all existing rows unchanged |
| Typed but invalid conformance, including a v4 fact outside Atlas's projection | Producer attester rejects before transaction | Error names attestation failure; all existing rows unchanged |
| Parsed and attested dataset | Begin one transaction; replace exact identity's children | One committed complete dataset |
| Exact identity re-import | Same dataset identity, replace children | Same identity and no duplicate rows |
| Different hack or dataset identity | New identity and child scope | Existing dataset facts remain unchanged |
| Database write failure | Transaction rollback | Previous committed dataset remains valid |

The definition-use pairs are complete source JSON → v4 typed dataset → full-document
attestation → transaction → area/encounter projection → persisted provenance/API
response. An unprojected fact is still validated before publication. A rejected
input must never reach publication; a committed row must retain its source.

## API domain partitions

* Dataset UUID: malformed → 400; valid unknown → 404; valid known → continue.
* Hack: missing or unknown → 400; known but inconsistent with dataset → 400.
* Area id: non-decimal, negative, or greater than `u16::MAX` → 400; valid but
  unpublished id → 404; valid published id → detail.
* `fields`: missing or unsupported → 400; `slots` → joined detail.
* Region: absent → no region predicate; each closed-vocabulary region filters
  in PostgreSQL; unknown value → 400.
* Encounter record: absent → `encounters: null`; present with slots → slot rows;
  present with no slots, if producer data permits it → an empty slot list with
  its provenance. Neither absence state means encounters are impossible.
* Rate: 0, 1, 9,999, and 10,000 bp stay integers and render as 0%, 0.01%,
  99.99%, and 100%. Values outside producer range cannot parse. Trimming decimal
  zeros is presentation only; published zero never becomes an absent-cell dash.

## Browser state graph

1. Initial → datasets loading → loaded or failure.
2. Loaded → hack chosen → matching dataset chosen → area list loading → area list
   loaded, filtered-empty, or failure.
3. Area chosen → detail loading → encounter rows, no published table, or failure.
4. Hack/dataset/region changes invalidate any previously selected area/detail;
   stale asynchronous responses cannot overwrite the newer selection.
5. Keyboard users can reach each labelled control, species/method link, and
   horizontal table scroll region; focus remains visible during every transition.
6. An encounter-only table uses the wiki's method sections and time colors.
   Unequal time-level sets render as repeated species rows; the same method,
   species/form, and time's original rate/levels remain associated exactly once.
   Provenance and operational status are API resources, not browser panels.

# Obligations

* **C1/C2:** exercise parsing, full-document attestation, transaction success,
  and rollback branches; accepted and each rejected input must produce different
  observable outcomes.
* **Unprojected v4 family:** mutate a valid fact in `area_connections`,
  `battle_occurrences`, or `item_acquisitions` so conformance fails, and prove
  Atlas rejects it before any projected row changes.
* **Unsupported major:** pass a genuine schema-v3 document to the current v4
  parser and prove the complete persisted state is unchanged.
* **Identity:** import both hacks with colliding area ids/names and prove each
  response returns only its scoped facts.
* **Repeat:** exact re-import preserves the dataset identity and does not increase
  scoped area/species/table/slot row counts.
* **Database lifecycle:** successful replacement, failed replacement, and a
  separate dataset preserve valid-to-valid transaction states.
* **Interface closure:** exact response key sets, empty table representation,
  400/404 JSON bodies, and no HTML for API misses.
* **Filter sensitization:** a region query excludes rows in other regions;
  removing the region predicate yields those rows.
* **Rates:** boundary bp values produce exact decimal text without percentage
  normalization or frequency language.
* **No N+1:** query instrumentation shows a constant query count when slot count
  changes.
* **UI transitions:** load, no datasets, no area/table, request failure,
  keyboard selection, hack switch, and stale response are exercised on the real
  browser surface.

# Model review

These states are reachable: parse/attest failures precede the database seam,
while SQL failure is separately induced after publication begins. Missing
encounter row and present table are distinct. Hack and dataset selection are
separate so a mismatched pair cannot silently select another dataset. The rate
range is closed at 0 and 10,000 bp and keeps partial overlay groups untouched.

# Testability

Synthetic producer fixture JSON controls every input family touched by this
slice. Tests observe transaction state, exact HTTP bodies/statuses, database
query counts, and accessible DOM controls. Database tests reset only a
purpose-created database; the manual integration uses a disposable development
database. The browser seam is a running Atlas API, and the retail ROMs are read
only by sgss-data's documented local extraction commands.
