# Requirements

Each requirement states behavior you can observe, the oracle that decides
whether the behavior is right, and acceptance criteria with the evidence that
satisfies each one. [Testing](testing.md) explains how the evidence is
gathered.

## R-01 Build identity

`GET /api/version` returns 200 and a JSON object with exactly two keys:
`version`, the running crate version, and `commit`, the 40-character lowercase
hexadecimal commit the binary was built from. When no valid commit was
available at build time, `commit` is `"unknown"`. The commit is captured by
`crates/domain/build.rs` when the crate compiles, never read per request, so
the answer can't drift from the binary that gives it.

### Oracle

| Commit seen at build time | `commit` |
| --- | --- |
| 40 lowercase hexadecimal characters | That value, unchanged |
| Unset or empty | `"unknown"` |
| 39 or 41 characters | `"unknown"` |
| 40 characters, mixed case or not hexadecimal | `"unknown"` |

Every rejected input maps to the one sentinel. Decoding is a pure function
tested directly; the route is tested once for wiring and its exact key set.

### Acceptance

| ID | Obligation | Evidence |
| --- | --- | --- |
| AC-1 | 200 with exactly the keys `version` and `commit`. | Route test that asserts the key set. |
| AC-2 | A valid commit is returned unchanged; absent or invalid input returns `"unknown"`. | Unit tests at each oracle row; the CI smoke test compares `commit` with `git rev-parse HEAD`. |

No performance budget applies, because the route does no I/O. Build time,
host, branch and dirty-tree markers are out of scope.

## R-02 Area encounters

Atlas imports only datasets that the producer supports and that pass full
attestation. A successful import replaces that dataset's rows and publishes it
for its hack, atomically. The browser uses each hack's published dataset,
offers one flat **Area** menu and shows both hacks' facts for a place together,
without pooling source zones or inventing identities.

### Correctness rules

* Rates are integer basis points of published slot shares, not encounter
  frequency. Atlas never normalizes partial overlays and never adds shares
  across hacks or zones. Headbutt shares are within their group, not tree or
  trigger odds.
* A missing cell, a published zero, an absent table (`encounters: null`) and a
  published empty table are four different facts. No absence implies that a
  Pokémon is unavailable in the game.
* Provenance stays with the dataset and member that supplied it. Grouping rows
  for display never merges source records.
* Bulbapedia and the guide shipped with the hack are not oracles for SGSS
  facts.

### Oracle

The producer's parser and attester accept the input. Stored and served values
must equal the producer document field by field, provenance included; that
proves faithful consumption, not source truth. The database state before and
after a rejected import shows atomicity. HTTP status and JSON bodies show API
behavior. The running browser shows what the user sees.

**Import.** Malformed JSON, an unsupported schema major version and a
conformance failure, even in a family Atlas doesn't store, all stop before the
transaction and leave every row unchanged. A failed write rolls back.
Importing the same identity again replaces its rows without duplicates; a
different identity is stored beside it.

**API input partitions.** A malformed dataset UUID is 400 and an unknown one is
404. A missing, unknown or mismatched `hack` is 400. An area id that isn't a
decimal integer, is negative or exceeds 65,535 is 400; an unpublished one is
404. A missing `fields=slots` is 400. Rates of 0, 1, 9,999 and 10,000 basis
points render as 0%, 0.01%, 99.99% and 100%.

**Publication and choices.** Each hack uses the dataset the server publishes
for it, never the first or newest-looking entry in a list. If one hack is
unpublished, the other stays usable and the page names the gap; if neither is
published, the **Area** menu is disabled. A page or raw zone is offered when
either hack has an ordinary or Headbutt slot there. Zero-share slots count;
empty tables don't. Pages pair across hacks by page id and revision with a
matching title and permalink. Raw zones pair by zone id, ROM name, region,
both map-member identities and identity status.

**Paired rows.** Rows with identical display facts may share one row labelled
with both games. Display facts are method, time, species and form, presence
versus zero, rates, levels, Headbutt group and Group C text. Any difference
keeps the rows separate.

**Headbutt.** `headbutt_encounters: null` (datasets before schema 10) renders
nothing, and a record with no groups renders no section. Groups A and B are
named in the Location cell. Group C shows the published
`special_tree_location` instead of its label, or no location line when that
field is `null`; Atlas never supplies the text itself. The importer rejects as
malformed a location with zero special trees, and text that is empty, has
leading or trailing spaces, or exceeds 256 characters.

**Browser states.** Loading, failure, missing publication, no table, published
empty table and unresolved source stay distinct. A failed request blocks the
paired table and offers a retry. A retry refreshes publication, indexes and
detail under one epoch, and a response for an older pair, selection or epoch
never renders.

### Acceptance

| ID | Obligation | Evidence |
| --- | --- | --- |
| AC-1 | Malformed, unsupported or nonconforming documents are rejected before any database change. | Producer fixtures; database state before and after. |
| AC-2 | Stored facts keep their dataset scope, source values and provenance; identities of different schema versions coexist. | Imported rows compared with the source document. |
| AC-3 | Re-importing replaces without duplicates; a new identity keeps existing datasets. | Repeated and cross-identity imports on a disposable schema. |
| AC-4 | Publication changes atomically, keeps history and never guesses among ambiguous historical identities. | Import success and rollback cases; migration review. |
| AC-5 | Data routes need explicit scope, answer with deliberate JSON 400, 404 or 503, and never fall through to HTML. | Malformed, mismatched and unknown requests in router tests. |
| AC-6 | The browser states above stay distinct, and stale responses can't replace the current selection. | API fixtures in unit tests; transitions in the running browser. |
| AC-7 | The browser uses the published pair and the flat menu; page content and each floor or floor range render as separate headed tables. | Rendered rows compared with the scoped API; keyboard and 320 px checks. |
| AC-8 | Imports use the `sgss-data` crate; Atlas owns no extraction or schema code. | Workspace review. |
| AC-9 | Detail query count doesn't grow with slot count, and area detail meets its p95 budget. | Query review; [Performance](performance.md). |
| AC-10 | Headbutt groups and special-tree text follow the rules above. | Served facts compared with producer input; the running browser. |

## R-03 Overworld map and time view

### Regions

One pan-and-zoom map shows Johto and Kanto, rendered from the game's map data.
It shows only what the game's camera can show from somewhere the player can
stand; the rest is background, and the image is cropped to what remains.
The regions are exactly the non-placeholder matrix-0 zones whose map type is
town or road. Interiors, caves, gates and other matrices aren't regions. There
are no item, trainer, NPC or entrance markers. A region takes its label and
target from the served location index, and it's drawn only once that index has
loaded and contains the area.

### Selection

Activating a region that has an **Area** choice selects that same choice.
Activating one without a choice says that no wild encounters are published
there, and the selection stays unchanged. Choosing an area in the menu marks
and frames its regions, or says that the place isn't on the overworld map.

### Layout

The map is the largest part of the window, under one header that holds the
site name, the **Area** menu, the time choices and an **Encounters** toggle. On
wide screens the encounter panel is a column beside the map; on narrow screens
it's a row below it. The panel scrolls by itself. Closing it returns its space
without resetting the selection, the time view or the map position. Nothing
overflows horizontally at 320 px.

### Time view

Morning, Day, Night and All times are always-visible choices that start at
Day and survive area changes and retries. A single period shows only the
published rows for that period, with their exact levels, shares and hack
labels. Changing the time never fetches data or moves the map. Floor grouping
uses the complete source first; filtering by time comes next, and pairing rows
across hacks comes last. So two hacks that agree for Day may share a Day row
even if their Night rows differ.

| Source slot | One period selected | All times |
| --- | --- | --- |
| Matches the period | Exact share, levels and hack label | Full three-period row |
| Only another period | Left out, never shown as a made-up 0% | Its period's cell |
| Published zero | Kept as 0% | Kept as 0% |
| Time `all`, including Headbutt | Kept and labelled All day | Kept |
| No matching rows | A "no matching rows" message for that publication | Full source |

The schema allows only `morning`, `day`, `night` and `all`. The time view is a
display filter: it never recolors tiles, changes which places are offered,
pools rates or implies that a Pokémon is unavailable.

### Controls and outlines

* Controls are plain, with a single border. The retro font appears only in
  the site name.
* Leaflet's zoom buttons sit beside a **Whole map** button and Leaflet's
  attribution. There are no legends, zoom readouts or gesture instructions.
* A datatip names the region and says whether it opens encounters.
* Motion happens only in response to the user and honors reduced-motion
  settings.
* The selected region gets a white 2 px dotted outline (`dashArray: "3"`) and
  no fill. Unselected regions have no outline, even on hover.
* Keyboard focus looks different from selection.
* Each connected area is one outer shape across height changes, with holes and
  separate parts kept, and neighbors share identical edges.
* Close-ups show the renderer's exact native pixels. Distant views use reduced
  256 × 256 tiles, never one large composite image.

### Oracle

The builder's region cells (`tools/overworld-map/build/regions.json`) and the
manifest's exclusions are checked against the source ROM.
`bun run check:assets` checks committed files against the manifest. Browser
behavior is observed in the running app against the served location index;
unit tests supplement that observation and don't replace it.

### Acceptance

| ID | Obligation | Evidence |
| --- | --- | --- |
| AC-1 | Regions are exactly the eligible zones, and each exclusion is reported with its reason. | Builder report; area ids in `regions.json`; manifest `excludedZones`. |
| AC-2 | No seams or baked-in sprites; committed files match the manifest. | Inspection of the whole map; `bun run check:assets`. |
| AC-3 | Activating a region matches the **Area** menu, or reports no publication without changing the selection. | Running browser; `src/locationPages.test.ts`. |
| AC-4 | Choosing an area frames its regions or reports that it's off the map. | Running browser. |
| AC-5 | Regions work by keyboard, with focus, names and pressed state; selection isn't shown by color alone; a skip link bypasses the map. | Keyboard, pointer and accessible-name inspection. |
| AC-6 | Pan, zoom and **Whole map** work at 320 px and on touch screens. | Running browser on desktop and at 320 px. |
| AC-7 | Layout and panel behavior match the rules above without remounting the map. | Desktop and 320 px; panel toggle and Escape. |
| AC-8 | Time choices start at Day, persist across area changes and retries, and send no requests. | Day → Morning → Night → new area → All times, with the network log open. |
| AC-9 | Rows for a single period follow the time table above. | Scoped API compared with the browser; renderer regression tests. |
| AC-10 | The control rules hold on desktop, at 320 px and with enlarged text. | Running browser. |
| AC-11 | **Whole map** changes only the viewport. | Transition checks and the network log. |
| AC-12 | Datatips and touch, Enter and Space activation work; nothing animates on its own. | Pointer, keyboard, touch and reduced-motion checks. |
| AC-13 | Header and detail content follow the layout rules, with no duplicated status text. | Desktop and 320 px screenshots. |
| AC-14 | One outline per connected region; neighbors' shared borders trace the same projected line; cell membership, `groundY`, provenance and tiles are unchanged. | Geometry regression tests; regeneration diff. |
| AC-15 | Native tiles are pixel-exact, close-ups to 400% stay sharp, and distant views use reduced tiles. | Encoding regression test; tile requests. |
| AC-16 | Every pixel the field camera can show from a standing position is kept; pixels no position's view reaches are background; the image is cropped to the kept pixels. | Floor and view-mask regression tests; manifest `camera.viewMask`; inspection of the whole map. |
