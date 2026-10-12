---
type: Model
title: Area Encounters
description: Decision tables and state transitions that partition the R-02 import, API, and paired-browser behavior.
tags: [model, data-flow, state-graph, domain-partition]
status: draft
generated: { by: oh-my-pi/openai-codex-gpt-6-luna, at: 2026-10-12T00:00:00Z }
sources:
  - id: requirement
    resource: /requirements/r02-area-encounters.md
    title: R-02 Area Encounter Data Vertical Slice
  - id: map-requirement
    resource: /requirements/r03-overworld-map.md
    title: R-03 coordinated map and time-filtered encounters
  - id: api
    resource: ../../../crates/api/src/area.rs
    title: Dataset and area API behavior
  - id: location-api
    resource: ../../../crates/api/src/area/location.rs
    title: Canonical location API behavior
  - id: importer
    resource: ../../../crates/api/src/importer.rs
    title: Import validation and publication
  - id: browser
    resource: ../../../src/App.tsx
    title: Browser publication, selection, and loading states
---
# Start here

Use [R-02](../requirements/r02-area-encounters.md#acceptance) for obligations.
This model is the detailed oracle for import/API partitions and browser state,
including [Headbutt](#headbutt-chart-partitions), paired tables, and time-view
projection. Implementation ownership and exact wire fields are in
[Dataset Ingestion and Area Serving](../architecture/dataset-ingestion-and-area-serving.md).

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

## Published dataset and location navigation

Publication is server-owned, not the first identity in an unordered API list.
Each successful import atomically publishes that exact dataset for its hack;
failed imports leave the previous publication intact. Existing installations
with one identity per hack initialize that identity as published. Multiple
historical identities cannot establish recency: none is guessed during migration,
and an explicit successful import establishes publication.

| Condition | Required result |
| --- | --- |
| Published identity exists for each hack | Use those two exact identities automatically, regardless of API order or version text; render no dataset/version dropdown. |
| One hack has no publication | Keep the available hack usable and identify the missing publication without falling back to history. |
| Neither hack has a publication | Disable Area and show the no-published-dataset state. |
| A canonical page has an ordinary encounter or Headbutt slot in either published hack | Offer the page; include matching-page owners even when that owner's member has no ordinary slots. |
| A non-mapped area has ordinary or Headbutt slots | Offer it as a raw ROM-name/zone fallback, preserving unresolved or not-applicable identity status; zero-share slots count. |
| Neither eligible page nor raw area has ordinary or Headbutt slots | Omit it; absent or empty tables alone do not create a choice. |
| Index or required selected-detail request fails | Block partial/stale content and expose retry. Retry refreshes publication and index as well as detail. |

Canonical page choices pair only by page ID and pinned revision, with title and
permalink required to agree. Raw non-mapped choices pair by zone ID, ROM name,
region, both ROM-map member identities, and location-identity status. Within a
page detail, member facts pair by zone ID, ROM name, region, and both ROM-map
member identities; each member must also map back to the page and its declared
sections. Rates are never concatenated or summed across zones.

## Paired-table decision table

Each table cell is evaluated independently for the published Sacred Gold and
Storm Silver datasets. Dataset and area matching scopes all displayed
facts; absence is never a claim about in-game availability.

| Condition | Required display/action |
| --- | --- |
| Both indexes contain the same page ID and revision, with matching title/permalink and at least one mapped member with slots in either dataset | Offer one page choice and include each matching page owner, even when that owner's member has no slots. |
| A non-mapped zone has the same ID, ROM name, region, ROM-map member identities, and identity status | Pair that exact raw-zone choice only when it has slots; never join zones by name or ID alone. |
| Same display row facts are identical across hacks, including method, exact time family/literal, species id/form/name, presence versus zero, rates, and complete levels | One row may show both game labels; do not add rates. |
| Any paired row fact differs | Keep separate hack-specific display rows and preserve each source value. |
| A dataset or matching area is absent | Show that per-hack state; never infer that encounters are unavailable. |
| Area detail has `encounters: null` | Show “no published encounter table” for that hack, distinct from empty. |
| A published encounter table has no slots | Show the published-empty state for that hack. |
| Either required list/detail request fails | Block the misleading incomplete paired table and expose retry. |
| A response arrives after the selected pair or area changed | Ignore it; only the response state keyed to the currently selected pair/area may render. |

## Headbutt chart partitions

Headbutt is a separate producer family, not a map-wide encounter method.
Schema-v10 records provide per-area source provenance and independently
published groups; schema v11 adds a nullable special-tree location; older
imported schema identities have no Headbutt family.

| Condition | Required display/action |
| --- | --- |
| `headbutt_encounters` is `null` | Render no Headbutt rows; retain compatibility with datasets predating schema v10. |
| A published Headbutt record has no groups | Render no empty Headbutt section. |
| A group A, B, or C has source slots | Render rows in the applicable independent location/floor table, using the existing Pokémon/Games/Location/Levels/Rate columns and a group divider; preserve source slot, species, levels, share, dataset, member, and provenance. |
| Two hacks publish identical Headbutt facts | Merge only identical display rows into one row with both game labels; do not add group shares. |
| Area has Headbutt slots but no map-wide encounter slots | Render Headbutt rows in the applicable chart without claiming a map-wide ordinary encounter table exists. |
| Source group differs or is absent in one hack | Keep the group and source facts within that hack; absence is not in-game unavailability. |
| Group C has slots and `special_tree_location` is text | Render “Headbutt”, then the location text on the divider; the Group C label is omitted. A/B dividers retain their group labels. |
| Group C has slots and `special_tree_location` is `null` (pre-v11 import or a producer image without pinned descriptions) | Render “Headbutt” without a Group C label or location line; do not substitute vanilla or guessed text. |
| Two hacks publish Group C with different location text | Keep separate Group C charts and dividers, each with its own text; merge only when the text is identical. |
| One hack publishes Group C text and the other `null` | Keep separate Group C charts and dividers; the `null` hack's divider has no location line and never borrows the other hack's text. |
| `special_tree_location` is text but `special_tree_count` is 0, or the text is empty, padded, or longer than 256 characters | Reject the detail response as malformed rather than render a location for absent trees. |

Group rates are integer basis-point slot shares within the selected group, not
tree-availability or encounter-trigger probabilities. The browser presents
Groups A/B/C only; it does not classify trees as normal or special. For Group C,
the producer-published location text appears below “Headbutt” in place of the
group label, attributed in the scoped detail response's provenance.


## Equal split-time rates in Compare all times

Within an existing display row, compare the exact integer basis-point shares,
not formatted percentage strings. This is a rendering-only colspan decision;
source cells, per-hack aggregation, level sets, and split/all distinctions stay
unchanged.

| Condition | Required display/action |
| --- | --- |
| Split-time row has published Morning, Day, and Night cells with identical shares | One white rate cell spans all three time columns and shows the share once; its accessible label identifies all three times. |
| All three cells publish zero | Merge as above and show `0%`, never an absence dash. |
| Any split-time rate within one chart is unequal or missing | Show a time header for that chart so the distinction is visible for every section in that chart; retain separate time cells and explicit 0% cells for missing comparison periods. |
| All displayed split-time rows within a chart have three present, identical shares and its source format omits time headings | A single header row is sufficient; each equal rate may span the three time columns. |
| Row uses `all` or an unknown time literal | Retain the existing rendering; do not reclassify it as equal split-time data. |

Browser obligations: verify a real equal-rate row and an unequal-rate row against
the scoped API; inspect white background, `colspan=3`, unchanged levels/game
labels, and time accessibility. Supplemental interception exercises equal zero,
each missing time, and each unequal time per chart, plus all/unknown-time preservation.
Inspect the built surface at desktop and 320px widths.

## Map-linked time view

For R-03 AC-7–AC-9, browser state is `(area choice, time view, load state)`.
Time view is Morning, Day, Night, or Compare all times, initially Day.
Area selection and retry change only their existing request state; time changes
only the presentation projection. A time change while loading applies to the
eventual current-area result, never a stale result. The map's selected region,
geometry, viewport and publication-based availability do not depend on time.

| Input partition | Selected-period result | Compare result |
| --- | --- | --- |
| Split-time slot matches selected period | Exact source share, levels and hack label | Complete three-period projection |
| Split-time slot belongs only to another period | Excluded; never relabelled or shown as a fabricated zero | Original period cell |
| Matching slot has published zero share | Retained as zero | Retained as zero |
| Source time is `all`, including Headbutt | Retained unchanged | Retained unchanged |
| Source time is an unknown literal | Retained with explicit literal; never interpreted as selected period | Retained with explicit literal |
| SG/SS agree for selected time but differ at another time | May share one identical selected-time row | Keep differing complete projections separate |
| A species changes level intervals between periods | Only selected-period levels | Original level-specific rows |
| Complete nonempty source has no rows matching the view | Publication-scoped no-matching-row feedback | Original complete source |
| Source member/table is missing, empty or uninspected | Existing distinct feedback; no inference about in-game availability | Existing distinct feedback |

Filtering precedes hack-row comparison, but follows complete-source floor
grouping. Verify Day → Morning → Night → another area → Compare, and time
changes during loading/failure followed by success/retry. Check each intermediate
period and area, not just the final table. Renderer regressions sensitize
equal-selected/different-other-period hacks, period-specific levels, absent
versus published-zero cells, all-day and unknown literals, and filtered-empty
content. Browser evidence additionally checks no time-only request or map
movement, keyboard radio operation, desktop adjacency and 320 px stacking.


## Browser state graph

1. Initial → published identities loading → identities loaded or retryable
   failure. No dataset/version controls exist.
2. Each hack uses only its server-published identity; game and version remain
   identified above the tables, not in table captions. Missing publication never
   selects history.
3. Published pair → fetch both location indexes in parallel, without a region
   query. Build one flat Area selector from eligible mapped pages and raw
   non-mapped slot-bearing fallbacks.
4. Selecting a page fetches one complete page detail per matching page/revision
   owner; selecting a raw zone fetches its exact-area detail per exact owner.
   No section/member request fan-out occurs. State keys include the pair,
   selection and browse-refresh epoch.
5. Retry increments the shared browse-refresh epoch, refreshing publication,
   indexes and selected detail. Ready data whose key does not match the current
   pair/selection/epoch cannot render; late responses cannot replace newer state.
6. Ready page details present page-level content in its own encounter table and
   each visible floor/range in a separate table with its heading above the
   table, plus its own header/footer and horizontal scroll region. Only
   consecutive verified floors with complete, nonempty inspected tables and
   identical paired visible charts, source states, and formats share a
   range-labelled table; B1F immediately precedes 1F. Every table retains its
   member-specific rows, feedback, labels, and formats. Normal encounters come
   first, followed by Swarm and then sound-based methods using their existing
   source dividers. Grouping never combines member slots, source provenance, or rates.
   Missing members/publication, no-table, published-empty, unresolved
   source/inspection, and request failure remain distinct. Any required pair
   request failure blocks partial paired content.
7. Keyboard users can reach the labelled Area control, species/method links,
   and each labeled horizontal chart scroll region; focus remains visible.

## Location-format decision table

The oracle is each pinned article's HGSS `Catch/header`/`Catch/div` calls and
the referenced `Locationcolor` templates, not its vanilla encounter values.
Independent wikitext derivation and the rendered DOM establish theme, header
and divider fidelity; gameplay facts continue to use the producer oracle.

| Condition | Required display |
| --- | --- |
| Exact article revision and section has a covered table label | Use that section's palette/divider sequence and time-header preference, subject to that chart's unequal/missing-rate rule. |
| Combined floor heading covers the section leaf | Use the covered source format in the independent floor table; do not confuse 1F with B1F. |
| Qualified section leaf starts with a table floor label | Use that floor's covered format in its independent table, e.g. 1F before rival battle. |
| No section match; source tables agree on theme | Use the article's first table format. |
| No section match; source table themes differ | Use the article's infobox type; do not invent subarea bindings. |
| Unknown revision/page or no HGSS table | Use the template's documented road default. |
| Compare all times: source includes the time header, or any split-time rate in that chart is unequal/missing | Keep the chart's Morning/Day/Night header and exact per-row cells; do not hide hack distinctions. |
| Compare all times: source omits the time header and all displayed split-time rows in that chart have three equal, present shares | A single header row is sufficient; equal row rates may span three columns. |
| Consecutive verified numeric floors; complete nonempty member tables; all paired visible facts, source states, and formats match | Render one independent table labelled with actual floor coverage; retain source sections and zone IDs. B1F may combine with 1F. |
| Missing floor, differing ordinary or Headbutt chart, dataset presence, rate, time, levels, species/form, or format | Render separate labeled tables; never add rates or fabricate contiguous coverage. |
| Empty/uninspected tables or non-floor section leaves | Preserve each visible section's heading and feedback in its own appropriate chart; do not collapse the location-level no-table/missing/empty distinction. |
| Floor has normal and swarm/sound encounters | Show normal rows first, then Swarm rows, then sound-based rows using the existing source method dividers; do not add redundant Normal/Sound/Swarm encounter headers or pool slots. |
| Multiple methods in one floor rowgroup | Explicit cell header references name only that cell's floor, method, species, column and applicable time; no preceding unrelated method leaks into its associations. |
| Tables have different source themes | Each floor table uses its resolved section palette; method dividers retain their source palettes. |
| Bulbapedia Celestial Tower table | Layout example only; it supplies no SGSS encounter facts or floor grouping oracle. |
| Known source floor walking label with mapped floor leaf/range | Use the actual displayed floor label and source stairs icon; internal method remains unchanged. |
| Cave, water, rod or overlay source presentation | Preserve its own location label/icon; a tower override never relabels other methods. |

# Model review

The import sequence has reachable parse/attest failures before the database
seam and separately induced transaction failures. Missing encounter tables and
published empty tables are distinct states. Each area and fact remains scoped
to its dataset; partial overlay shares are not normalized.

# Testability

Synthetic producer fixture JSON controls every input family touched by this
slice. Tests observe transaction state, exact HTTP bodies/statuses, database
query counts, and accessible DOM controls. Database tests reset only a
purpose-created database; the manual integration uses a disposable development
database. The browser seam is a running Atlas API, and the retail ROMs are read
only by sgss-data's documented local extraction commands.
