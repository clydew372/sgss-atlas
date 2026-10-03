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
| Typed but invalid conformance, including a fact outside Atlas's projection | Producer attester rejects before transaction | Error; all existing rows unchanged |
| Parsed and attested dataset | Begin one transaction; replace exact identity's children | One committed complete dataset |
| Exact identity re-import | Same dataset identity, replace children | Same identity and no duplicate rows |
| Different hack or dataset identity | New identity and child scope | Existing dataset facts remain unchanged |
| Database write failure | Transaction rollback | Previous committed dataset remains valid |

The definition-use pairs are complete source JSON → producer-supported typed dataset → full-document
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

## Paired-table decision table

Each table cell is evaluated independently for the explicitly selected Sacred
Gold and Storm Silver datasets. Dataset and area matching scopes all displayed
facts; absence is never a claim about in-game availability.

| Condition | Required display/action |
| --- | --- |
| Both selected datasets publish the same area id, exact name, and region | One shared area choice may be offered; fetch each dataset's details separately. |
| Area identity does not match all three fields, or exists in only one dataset | Keep the area selectable only for its owning dataset; do not join by name or id alone. |
| Same display row facts are identical across hacks, including method, exact time family/literal, species id/form/name, presence versus zero, rates, and complete levels | One row may show both game labels; do not add rates. |
| Any paired row fact differs | Keep separate hack-specific display rows and preserve each source value. |
| A dataset or matching area is absent | Show that per-hack state; never infer that encounters are unavailable. |
| Area detail has `encounters: null` | Show “no published encounter table” for that hack, distinct from empty. |
| A published encounter table has no slots | Show the published-empty state for that hack. |
| Either required list/detail request fails | Block the misleading incomplete paired table and expose retry. |
| A response arrives after the selected pair or area changed | Ignore it; only the response state keyed to the currently selected pair/area may render. |

## Equal split-time rate presentation

Within an existing display row, compare the exact integer basis-point shares,
not formatted percentage strings. This is a rendering-only colspan decision;
source cells, per-hack aggregation, level sets, and split/all distinctions stay
unchanged.

| Condition | Required display/action |
| --- | --- |
| Split-time row has published Morning, Day, and Night cells with identical shares | One white rate cell spans all three time columns and shows the share once; its accessible label identifies all three times. |
| All three cells publish zero | Merge as above and show `0%`, never an absence dash. |
| Any time cell is missing, including all three missing | Keep separate time cells and explicit absence dashes; absence cannot satisfy equality. |
| Any published share differs, including a one-basis-point difference | Keep the three time cells with their existing time backgrounds and exact percentages. |
| Row uses `all` or an unknown time literal | Retain the existing rendering; do not reclassify it as equal split-time data. |

Browser obligations: verify a real equal-rate row and an unequal-rate row against
the scoped API; inspect white background, `colspan=3`, unchanged levels/game
labels, and time accessibility. Supplemental interception exercises equal zero,
each missing time, and each unequal time, plus all/unknown-time preservation.
Inspect the built surface at desktop and 320px widths.

## Browser state graph

1. Initial → two explicit dataset selectors loading → identities loaded or
   failure.
2. A selected dataset identity is scoped to its hack; each hack's version and
   short dataset id disambiguate labels.
3. Selected dataset pair → fetch both complete area lists in parallel without a
   region query. One flat Area selector contains all published Johto, Kanto,
   and Postgame areas; no region menu or region groups are present.
   Shared area choices require identical numeric id, exact name, and region;
   unmatched choices remain available for their owning dataset.
4. Selected area → fetch both details in parallel through the existing scoped
   routes. One response state is keyed to the selected dataset pair and area.
5. Both details ready → paired table; missing dataset/area, unpublished table,
   published empty table, or request failure remain explicit states per hack.
   Failures block a partial table and offer retry.
6. Pair or area changes invalidate prior detail state. Late responses
   cannot overwrite newer selections.
7. Keyboard users can reach each labelled selector, species/method link, and
   horizontal chart scroll region; focus remains visible during transitions.

## Paired-table obligations

* **All-area selection:** compare the exact selector keys with the union of both
  unfiltered API lists. Select Johto, Kanto, and Postgame areas from that same
  list and verify their own paired detail, with no intervening region control.
* **Area identity:** test equal id/name/region as a shared choice, and each
  single-field mismatch as separate ownership; verify no name-only or id-only
  match.
* **Row equality:** identical facts appear as one paired row without rate
  addition; independently vary each match key and verify differing facts remain
  separate and exact.
* **Presence:** test missing row versus published zero; missing table versus
  published empty table; absent dataset and area; none may imply impossibility.
* **Failure and timing:** fail either side's lists/details and require a blocking
  retryable error; deliver a previous pair/area response late and require no
  stale replacement.
* **Producer fidelity:** compare rendered rows to each producer dataset independently,
  including overlays and partial shares. Compare origins through the scoped API.
  Combined display rows contain no source-slot or provenance fields that could
  misleadingly present one hack's originals as the other's.

# Obligations

* **C1/C2:** exercise parsing, full-document attestation, transaction success,
  and rollback branches; accepted and each rejected input must produce different
  observable outcomes.
* **Unprojected family:** mutate a valid fact in `area_connections`,
  `battle_occurrences`, or `item_acquisitions` so conformance fails, and prove
  Atlas rejects it before any projected row changes.
* **Unsupported major:** pass a genuine unsupported schema document to the producer's
  current parser and prove the complete persisted state is unchanged.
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
  keyboard selection, dataset-pair switch, and stale response are exercised on the real
  browser surface.

# Model review

Import states remain reachable: parse/attest failures precede the database
seam, while SQL failure is separately induced after publication begins. Missing
encounter table and published empty table are distinct per-hack states. Each
explicit hack/dataset pair is independently scoped; the browser never falls
through to another dataset. The rate range is closed at 0 and 10,000 bp and
partial overlay groups remain untouched.

# Testability

Synthetic producer fixture JSON controls every input family touched by this
slice. Tests observe transaction state, exact HTTP bodies/statuses, database
query counts, and accessible DOM controls. Database tests reset only a
purpose-created database; the manual integration uses a disposable development
database. The browser seam is a running Atlas API, and the retail ROMs are read
only by sgss-data's documented local extraction commands.
