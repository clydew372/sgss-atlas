# Changelog

Notable changes, newest first. One entry per work item.

## 2026-10-16 — Update paths after workspace reorganization

* Updated current Atlas session commands and documentation references for the
  `pokemon/sgss-atlas` location and workspace-level `refs`, `tools`, and harness
  resources. Historical evidence was left unchanged.

## 2026-10-12 — Align OKF discovery and source contracts

* Added focused task and section routes across the existing OKF v0.2 bundle;
  preserved concept paths, requirement IDs, and knowledge-review statuses.
* Consolidated command and role configuration ownership. Corrected stale API
  errors, build-metadata assumptions, map raster claims, suppression records,
  and claims about what the gate or reviewers enforce.
* Added concrete implementation sources and repaired source-label joins.
  Documented the fixed encoder workload instead of nonexistent runtime knobs;
  kept historical performance evidence separate from production guarantees.
* Application code, data, assets, benchmark executables, and baselines are unchanged.

## 2026-10-12 — Preserve crisp overworld pixels

* Removed jittered Gaussian film reconstruction from the offline renderer;
  native texture boundaries remain sharp instead of baking blur into tiles.
* Encoded native tiles losslessly. Kept compact reduced-resolution WebP levels
  and existing viewport-only XYZ loading for distant views.
* Rebuilt tiles and manifest; region geometry, ROM provenance, image dimensions,
  browser controls and encounter data are unchanged.
* Added an exact-pixel regression covering tile boundaries and edge padding.

## 2026-10-12 — Minimize map UI chrome and text

* Replaced decorative frames, bevels and the ball emblem with compact,
  single-border panels. Kept retro type only on site identity.
* Combined Areas and active time; removed redundant map/detail headings and
  gesture instructions. Shortened status, tooltip and encounter-legend copy
  without changing publication or slot-share meaning.
* Retained all filters, map controls, interior access, keyboard navigation and
  encounter tables. Map credits disclose inside the legend instead of
  overlapping narrow-screen controls.

## 2026-10-12 — Refactor documentation discovery

* Made README and OKF indexes task-oriented while preserving concept paths and
  requirement IDs.
* Consolidated local startup/import, map rebuilding, and presentation-asset
  maintenance into focused OKF runbooks; shortened the map tool README.
* Corrected implementation drift in performance, map visibility, table headers,
  and workflow enforcement. Separated historical producer-origin findings from
  current contracts; clarified OKF path, status, provenance, and maintenance rules.
* Application behavior, data, and attested computation contracts are unchanged.

## 2026-10-08 — Refine OKF documentation discovery

* Corrected the documented ROM-reader boundary: `sgss-data` owns dataset
  extraction, while Atlas's offline overworld-map builder also reads ROMs;
  runtime and importer paths do not.
* Updated the README to describe the map accurately, shortened the system
  concept to link to encounter and presentation contracts, and added a direct
  index route for R-03.

## 2026-10-08 — Fix the overworld map's shorelines

* **Bugfix**: Sand met water through a solid blue band with a sand-coloured
  rim outside it. The game and Bulbagarden's screenshots show sand, then a
  light foam fringe, then sea. Cause: the map render had dropped the field's
  two texture animations. Without them, the `swave_p` wave strip sits at a
  texture offset the game never shows. `tools/overworld-map/` now freezes both
  at one field frame:
  * The ground texture-SRT scroll (ROM `a/1/4/0`) becomes glTF texture offsets.
    As in the game (`MPTL_IsNotGroundAnimeMap`), it applies to every cell,
    including sea filler, except range-out members 208, 210, and 211.
  * The VRAM texture transfer (`a/1/3/9`) overwrites the animated texels.

  Frame 27 is an aesthetic fit to Bulbagarden's vanilla HGSS Cherrygrove City
  screenshot, not a game constant. Classed Data. The frame, its basis, and every
  resolved value are in `public/overworld/manifest.json`. 1,205 tiles changed;
  region geometry is unchanged.

## 2026-10-07 — Add the overworld map

* New pan-and-zoom Johto and Kanto overworld map above the encounter tables
  (R-03). Its 75 regions are the matrix-0 town and road zones; activating one
  selects the same location as the Area selector, and choosing an area marks
  and reveals its regions. Interiors, caves, gates, items, and trainers are not
  linked or marked.
* The base map is rendered offline from the game's own map models at the
  default field-camera pitch (d21) by `tools/overworld-map/`, Atlas's only ROM
  reader. Both hacks' map archives and zone tables are byte-identical, so one
  render serves both. Output: 3,289 WebP tiles (52.7 MB) plus
  `src/overworld/regions.json`, all hashed in `public/overworld/manifest.json`
  and verified by `bun run scripts/check-overworld-assets.ts`.

## 2026-10-06 — Align tree and asset validation policies

* Offline Archives asset verification now uses the shared parsed-URL policy,
  including its existing host, credential, and nondefault-port behavior.
  Client TreeLocation decoding rejects Unicode Cc control characters while
  preserving scalar-length, whitespace, nullability, and area-association rules.
  `scripts/verify.sh` delegates the TypeScript and knowledge stages to
  `bun run gate`.

## 2026-10-06 — Share encounter species decoding

* Reused one species identity/name/provenance decoder for regular and Headbutt
  slots, with separate Headbutt slot and group decoders. Existing range checks
  and field-specific error labels remain intact.

## 2026-10-06 — Type the Headbutt JSONB view

* Decode database Headbutt JSONB into producer scalar types with unknown-field
  rejection. Required nullable location and nested slot data fail closed on
  missing fields, out-of-range values, or schema drift.

## 2026-10-06 — Extract API errors and area projection modules

* Moved the shared area-detail projection into `area/projection.rs`, API error
  responses into `error.rs`, and pool access onto `AppState`.

## 2026-10-06 — Centralize Headbutt method presentation

* Centralized chart ordering sections, presentation icons, and divider equality
  in `encounterMethods.ts`. Existing chart labels, sprites, dividers, and order
  remain unchanged.

## 2026-10-06 — Drop source-coded Headbutt presentation

* Removed the obsolete `headbutt_group_` source-code presentation path. Only
  typed Headbutt encounters receive Headbutt labels and group dividers.

## 2026-10-06 — Share chart and Archives URL policies

* Extracted the area-to-chart input conversion for floor comparison and page
  rendering, and the parsed Archives HTTPS-host predicate for both asset
  downloaders. URL construction, guard order, messages, and separate local
  manifest verification remain unchanged.
* Chart consumer tests and floor/render smoke preserve paired 10% shares,
  Group C location splits, and region artwork. Nine URL boundary cases and
  both offline asset checks passed.

## 2026-10-06 — Match encounter table legend

* Added Bulbapedia's small, bold, left-justified availability legend to each
  wild encounter table footer.

## 2026-10-06 — Add Headbutt tree sprites

* Added Bulbapedia's Johto and Kanto HeartGold/SoulSilver tree sprites to the
  wild encounter Location cells. Region-matched assets are served locally and
  checksummed in the Bulbagarden asset manifest.

## 2026-10-06 — Show Headbutt special-tree locations

* Producer schema v11 publishes where each zone's special (Group C) Headbutt
  trees are, from pinned Bulbapedia location revisions. Atlas stores it in the
  new nullable `headbutt_encounter_areas.special_tree_location` column, serves
  it as `headbutt_encounters.special_tree_location`, and renders it below
  “Group C” on the divider row. Imports before v11 keep `null`.
* The decoder rejects empty, padded, over-256-character, or tree-less
  locations. Group C charts whose text differs between hacks stay separate;
  ordering still follows the group code.

## 2026-10-05 — Run Bun tests in the gate

* `scripts/verify.sh`, and so the pre-commit hook and CI, now runs `bun test`
  after the TypeScript typecheck; `bun run gate` runs it too. Previously the
  93 frontend and script tests ran only by hand.

## 2026-10-05 — Smell-audit refactors: Headbutt, client ranges, zone columns

* Headbutt chart presentation now resolves in `encounterMethods.ts`:
  `methodLocation` and a `MethodDivider.subheading` replace three
  prefix checks in `pageCharts.tsx`. Divider grouping compares subheadings,
  so Groups A/B/C keep separate rows; a new test pins that.
* The API client names every wire integer range once (`RANGES`, an
  `IntegerRange` parameter object) instead of repeating bare literals; new
  boundary tests cover each scalar's on- and off-points.
* Server zone conversion takes one `ZoneColumns` parameter object holding all
  seven persisted zone columns; new unit tests pin the 503 pre-v9 versus 500
  corrupt-member classification.
* All 1,272 API responses for both retail hacks stayed byte-identical; all
  92 location pages decoded and rendered byte-identically; Cherrygrove City's
  live table showed separate Group A/B/C rows with no browser errors. The
  lifecycle test passed on an isolated cluster; 93 Bun tests and the full
  gate passed. Mutations (widened species bound, collapsed Headbutt label,
  pre-v9 reported as 500) each failed their new test.

## 2026-10-05 — Centralize encounter policies

* Extracted Headbutt-only slot presence without broadening the page fallback,
  and added one API-owned `DatasetId` across importer and HTTP consumers. SQL
  boundaries retain UUIDs; HTTP serialization and error behavior stay unchanged.
* Moved the canonical Morning/Day/Night tuple and shared-rate query into the
  encounter chart model. Existing all-day, unknown-time, zero-rate and missing
  time rendering remain unchanged.
* Rust formatting, Clippy and workspace tests passed; the ignored binary
  lifecycle regression passed against an isolated PostgreSQL cluster. Repeated
  fixture imports retained the same UUID and all twelve dataset-scoped child
  counts. A raw UUID consumer failed with E0308; explicit `DatasetId::new`
  compiled. TypeScript formatting, lint, typecheck, production build, and all 66
  Bun tests passed.
* All 16 captured API response bodies/statuses and five HTTP error cases matched
  the pre-refactor clone. Real Chromium projections matched for Route 29
  (82 rows, 54 rate cells) and Mt. Silver Cave (500 rows, 238 rate cells).
  At 320px, the focused table region had a visible 3px outline and horizontal
  scrolling moved from 0 to 180px; no browser errors were recorded.
* Read Fowler *Refactoring* 2e chs. 3, 6–8; McConnell *Code Complete* ch. 7;
  Richards/Ford *Fundamentals of Software Architecture* ch. 3; Beizer
  *Software Testing Techniques* ch. 6; and the repo's strong-type, hot-path,
  serving, information-budget and data-classification contracts.

## 2026-10-05 — Consolidate encounter chart responsibilities

* Centralized Headbutt method-code construction/decoding, moved area slot
  assembly to the encounter module, and shared the chartable-slot predicate.
  Extracted section preparation, time-row policy, category grouping, and table
  head rendering from `EncounterCharts`. The generator now type-checks its
  catalog against the frontend's exported schema. Duplicate predicates and
  script-local schema declarations were removed; API and rendered behavior
  remain unchanged.
* All 92 published area DOM hashes matched before/after (58 Headbutt pages);
  the Headbutt table screenshot was captured. Generator check verified 143
  articles, 141 tables, and 101 table pages. The `FormatCatalog` probe produced
  the expected type errors, then was reverted. 61 Bun tests, production build,
  and `./scripts/verify.sh` passed.
* Read Fowler *Refactoring* 2e chs. 6 and 8; McConnell *Code Complete* chs. 7
  and 24; Beizer *Software Testing Techniques* ch. 10; Tidwell *Designing
  Interfaces* ch. 9. Sweep mechanisms: single-owner functions/constants and
  compile-time `FormatCatalog` assignment. No new lint rule or suppression was
  needed.

## 2026-10-04 — Refine dataset-scoped fetches

* Grouped server dataset identity and hack validation in `DatasetScope`; client
  fetches now accept the complete `DatasetIdentity`. Location detail sections
  decode once, and hack ordering/abbreviations have one owner. The response,
  request parameters, and rendered ordering remain unchanged. For a malformed
  section combined with a second page defect, the first reported decoder error
  can change because provenance now decodes with the section.
* The full verification gate, 56 Bun tests, production build, decoder smoke, and
  no-database validation-route smoke passed. Populated-database mismatch and UI
  flows were unavailable because `DATABASE_URL` and
  `SGSS_TEST_DATABASE_URL` were unset.
* Read Fowler *Refactoring* 2e ch. 6 ("Extract Function," "Change Function
  Declaration," "Introduce Parameter Object"), ch. 8 ("Move Function"), and
  ch. 11 ("Preserve Whole Object").

## 2026-10-04 — Refine progressive documentation

* Split pinned location-table formatting into a focused OKF concept and added
  its architecture-index route. Removed duplicate browser/API model obligations
  and an outdated snapshot count; clarified source-scope and index-summary
  policies. No product behavior changed.

## 2026-10-04 — Name canonical membership checks

* Extracted the mapped-to-page predicate and the index/page-detail membership
  checks into named functions. Kept validation order and runtime error text
  unchanged.

## 2026-10-04 — Split App request and section logic

* Moved the keyed request hook, method-header association, and page encounter
  section assembly into focused modules. Kept the `PageCharts` export and
  rendered structure unchanged.

## 2026-10-04 — Share location and list SQL projections

* Centralized page membership and section-object SQL fragments and reused them
  in index/detail reads. Shared dataset/area list projections at compile time,
  keeping region filtering in SQL. Reused the existing JSON decoder and named
  ROM-map conversion.


## 2026-10-04 — Centralize location membership checks

* Shared section-to-zone and zone-to-section validation across the location
  index and page-detail paths. Preserved their existing error messages and
  page-level membership checks; added characterization coverage for missing
  reciprocal membership and duplicate section IDs.

## 2026-10-04 — Reuse paired location identity checks

* Reused the location projection's zone identity and page-metadata comparisons
  when validating paired detail responses. Added coverage for each zone identity
  field and both visible page metadata fields; response behavior is unchanged.

## 2026-10-04 — Decode database enums through serde

* Replaced manual hack/region decoder tables with the producer's snake-case
  serde representation, retaining the zero-allocation SQL region spelling and
  internal-error mapping. Added a wire-spelling round-trip test.
* Read Fowler *Refactoring* chs. 3–4 and Beizer *Software Testing Techniques*
  ch. 9.

## 2026-10-04 — Consolidate top refactor findings

* Gathered encounter-method ordering, dividers, Location labels, links, overlay
  status and categories in one metadata table. Moved paired dataset loading and
  hack-prefixed errors into focused modules. Shared the area/page-member SQL
  projection at compile time; bind parameters and both route transaction paths
  remain unchanged.
* Compared 1,369 real-dataset API responses and all 89 rendered location tables
  against pre-edit captures; both byte comparisons matched. The ignored
  PostgreSQL lifecycle test, encoding attestation, production build, browser
  screenshots, and final project gate passed. No response or rendered output
  changed.
* Read Fowler *Refactoring* chs. 3, 6, 8, 10; McConnell *Code Complete* ch. 24;
  Beizer *Software Testing Techniques* chs. 1, 4; Tidwell *Designing Interfaces*
  chs. 5, 9; Norman *The Design of Everyday Things* ch. 1; and Krug *Don't Make
  Me Think* ch. 3.

## 2026-10-04 — Remove duplicate encounter headers

* Removed the extra Normal/Sound/Swarm encounter heading rows. Floor headings
  and source method dividers remain in the unified location table, with unchanged
  encounter ordering, values and explicit cell header associations.

## 2026-10-05 — Unify location encounter tables

* Documented one location-wide encounter table with a single outer header,
  footer, and horizontal scroll region. Floor/range/member sections remain
  internal; each floor shows normal encounters before separately identified
  swarm/sound encounters. One time header covers the table whenever split-time
  rates are unequal or missing.
* Kept exact-identity floor compression, per-member source data and provenance,
  source palettes/icons, and distinct no-table/missing/empty feedback. The
  Celestial Tower reference is layout-only, not an SGSS factual oracle. No API
  or persistence contract changed.
* Read Tidwell *Designing Interfaces* ch. 7, McConnell *Code Complete* ch. 7,
  and Beizer *Software Testing Techniques* ch. 10.

## 2026-10-05 — Import canonical locations

* Added the v9 location catalog migration/import projection and explicit
  `/api/locations` index/page-detail routes. Pinned decimal revisions, page and
  section ordinals, source provenance, map resources, tagged source states,
  memberships, and exact zone encounter facts remain dataset-scoped. At that
  implementation point the raw selector was retained; the grouped UI gate was
  amended by the user authorization recorded in the 2026-10-04 entry.
* The initial import used the then-current v9 artifacts: both passed producer
  attestation and imported into an isolated user-owned PostgreSQL cluster. Live
  readiness returned reachable; both indexes returned 143 pages, 540 areas, and
  135 slot-bearing areas. Browser rendered Mt. Silver Cave zone 122's charts.
  That first detail request exposed a missing SQL projection for
  `encounter_source`; the query and lifecycle regression were fixed, and the
  ignored import/re-import, presence, identity-switch and rollback test passed
  on PostgreSQL. Page-detail p95 was unmeasured at that time; see later runtime
  evidence rather than treating that observation as current.
* Read Richards/Ford *Fundamentals of Software Architecture* ch. 21, McConnell
  *Code Complete* ch. 5, Beizer *Software Testing Techniques* ch. 10, and Pikus
  *Parametric Thinking* ch. 12; reviewed Bulbapedia's Mt. Silver Cave article.

## 2026-10-04 — Correct shared-floor table presentation

* Consolidate exact-identical, consecutive verified floor tables without pooling
  slots or adding rates. Bell Tower's nine populated floors now use five tables:
  2F–3F, 4F–5F, 6F, 7F–9F and 10F. Hack-specific species/overlay/level
  differences prevent copying vanilla's single 2F–10F table.
* Derive walking labels and icons from pinned HGSS Catch entry parameters,
  including floor ranges inside method dividers. Tower rows now use their
  displayed floor range and locally served source-backed stairs icon, not Cave.
  Actual cave rows and sound/swarm/water/rod presentation remain distinct.
* Preserve original source sections, scoped slots/provenance and 1F/Roof
  no-table feedback. Add regressions for floor equality boundaries, overlays,
  missing floors, game presence, empty/uninspected states and unscaled rates.

## 2026-10-04 — Match location-specific table formats

* Walked all 143 cached Bulbapedia articles: 141 HGSS Catch tables across 101
  pages; 42 articles have no HGSS Catch table. Generated a revision-scoped
  catalog with section/floor coverage, 17 palettes, time-header flags, divider
  colors/order, source references and hashes, plus an offline derivation check.
* Replaced the global Route 31 palette with each location/section's own
  header, border, frame, footer and divider styling. Mt. Silver Cave's upper
  mountainside uses snow; 1F puts Special Pokémon before Surfing/Fishing.
  Cinnabar Island uses the source's yellow volcano header text.
* Preserved per-zone encounter facts and SG/SS presence semantics. Four
  source-no-time tables retain time headings because the hack's shares differ
  by time. Safari Zone has no published subarea binding; its page-level table
  uses the article's land infobox theme instead of guessing a vanilla subarea.
* Independently compared the complete rendered crosswalk corpus with the
  catalog: 143 matching article revisions, 141 tables, zero theme/header
  differences. Production-browser sweep: all 89 locations and 135 tables,
  zero palette/header/divider-order/grid differences; largest table 52 body
  rows. Settled time icons loaded; at 320px keyboard horizontal scrolling
  worked with visible focus and no document overflow.
* Source review exposed non-black switch parsing and source-divider ordering
  defects; corrected both with regressions. Build, 35 Bun tests, and offline
  derivation check passed. Scripts use standard Bun APIs, no third-party
  libraries. Read Tidwell *Designing Interfaces* ch. 7, Norman *The Design of
  Everyday Things* ch. 1, McConnell *Code Complete* ch. 7 and Beizer *Software
  Testing Techniques* ch. 10.

## 2026-10-04 — Publish additional room identities

* The producer's updated v9 crosswalk maps 395 of the 451 formerly unresolved
  zones to pinned article identities; 484 of 540 areas are now mapped overall
  (252 section-level, 232 article-level), with 56 unresolved. Both current V1.05
  datasets attested at 15,950 records, 49,380 provenance entries, and zero
  standard-data fallbacks.
* Imported both artifacts into a new isolated PostgreSQL cluster; the prior
  populated smoke database was not touched. Both live indexes returned 143
  pages, 540 areas, 484 mapped areas, and 214 named sections. The site exposed
  89 page choices; Bell Tower rendered 11 section paths, and Ruins of Alph
  rendered 16 headings with five independent encounter tables. At 320px the
  document stayed 320px wide and tables scrolled inside focusable regions.
  Browser console and page errors were empty.
* Existing grouped-page UI consumes these producer names without schema, API,
  or UI-code changes. Read Tidwell *Designing Interfaces* chs. 2, 3, and 7,
  Norman *The Design of Everyday Things* ch. 1, and Krug *Don't Make Me Think*
  ch. 6.

## 2026-10-04 — Remove descriptive table captions

* Removed repeated place/section/zone/game-version sentences above encounter
  tables. Place and section headings and encounter facts remain unchanged;
  tables retain nonvisual accessible names. Removed unused caption styles.
* Built and exercised the live cave page: all six section headings and seven
  tables remain, with zero visible captions or rejected descriptive sentences.
* Applied the previously read UI references: Tidwell ch. 7, Norman ch. 1, and
  Krug ch. 12.

## 2026-10-04 — Group verified canonical locations

* Replaced raw-zone navigation with one flat Area selector of eligible canonical
  Bulbapedia pages plus exact raw non-mapped slot-bearing fallbacks. Selecting a
  place renders every published section and member table together; source-member
  facts, rates, and provenance remain independent per zone. Captions visibly
  identify place, section, zone when needed, and game/version; page links use
  pinned producer permalinks.
* At that time, the inspected artifacts had 66 eligible mapped pages and 57 raw
  fallbacks (123 paired choices). These counts describe that data snapshot, not
  permanent product constants.
* The initial grouped-UI cutover used only the verified page titles and section
  headings available in that snapshot. The source-backed `Expert Belt chamber`
  and `Moltres's chamber` identities were added to the producer crosswalk in the
  preceding `Publish additional room identities` update; neither name was guessed
  from aliases or prose locators.
* Updated browser-state semantics so Retry refreshes publication, indexes, and
  detail under one browse-refresh epoch, and stale keyed responses cannot
  replace the current selection.
* Browser verified cave sections and seven source-member encounter charts in
  that historical layout, Mt. Silver's page-level table, raw Lake of Rage zone
  88, keyboard selection/scrolling, and no page overflow at 320px. Offline
  selection hid stale charts; Retry refreshed publication, both indexes, and
  detail. Delayed cave responses could not replace Mt. Silver. Isolated browser
  interception sensitized empty/unresolved sources, missing counterparts, and
  white colspan-3 present-zero cells.
* At that time, all 66 eligible pages per hack matched producer metadata and
  memberships (82 member zones, 3,559 slots per hack). Local end-to-end p95 with
  full JSON parsing was 42.20 ms for the cave page and 8.48 ms for zone 122
  (10 warmups, 200 samples; running development binary; 150 ms threshold).
  Projection/chart regressions passed: 25 tests. Domain review also found a
  missing reverse section-membership check; failing-before/passing-after
  regressions and browser interception now prove malformed indexes fail closed.
* Read Wiegers/Beatty *Software Requirements* ch. 7, Richards/Ford
  *Fundamentals of Software Architecture* ch. 21, McConnell *Code Complete*
  ch. 5, Beizer *Software Testing Techniques* ch. 10, Tidwell *Designing
  Interfaces* ch. 7, Norman *The Design of Everyday Things* ch. 1, and Krug
  *Don't Make Me Think* ch. 12.

## 2026-10-03 — Progressive-discovery documentation

* Aligned the system concept and R-02 with automatic dataset publication and
  the single flat Area selector. Kept HTTP and persistence detail in the
  ingestion architecture, shortened the requirement/model duplication, and
  corrected workflow UI triggers and obsolete schema-version labels. Recorded
  the last schema-v4 performance result as historical; no current-schema
  measurement is claimed. No product behavior changed.
* Read OKF v0.2 §§5.1, 6, 8; Wiegers/Beatty *Software Requirements* chs. 10–11;
  Richards/Ford *Fundamentals of Software Architecture* ch. 21; McConnell
  *Code Complete* ch. 32; Fowler *Refactoring* chs. 2, 4; Beizer *Software
  Testing Techniques* chs. 1, 13.

## 2026-10-03 — Published datasets and encounter-bearing areas

* Removed dataset/version dropdowns. The browser automatically uses each hack's
  server-published identity and offers one native Area control. Plain text keeps
  published game/version context visible; selected area headings include their
  published region, without restoring a region menu.
* Added a forward publication-pointer migration. A successful import switches
  its hack's pointer inside the existing fact-import transaction; historical
  datasets remain scoped and preserved. Migration seeds only hacks with one
  stored identity. Ambiguous histories require re-importing the intended dataset,
  rather than guessing from unordered results or version strings.
* `GET /api/datasets?published=true` requests current identities; the default
  historical listing remains. `fields=encounter_presence` on scoped area lists
  requests a slot-existence boolean in the same bounded SQL query. Unrequested
  area identity JSON and detail/provenance responses remain unchanged.
* Area choices require slots in at least one published hack. Empty or absent
  lists in both hacks are excluded; zero-rate slots still count. All matching
  owners remain attached to a retained choice so an empty or unpublished
  counterpart receives a truthful state rather than being labelled absent.
* Real selector proof retained exactly 135 of 540 identities: 72 Johto,
  54 Kanto, and 9 Postgame. Both complete 540-area presence projections match
  the independent producer documents. Independent domain review also compared
  all 1,080 scoped SQL/API/source records and found no correctness findings.
* Isolated PostgreSQL smoke imported distinct synthetic identities, switched
  publication, and preserved history. An injected late pointer-write failure
  rolled back every dataset/projection/pointer row. Migration smoke preserved
  three historical identities while publishing only the unambiguous hack.
  Actual API and UI checks distinguished absent tables, empty tables, and a
  zero-rate slot without changing the real review database.
* Supplemental browser interception verified no publication, no retained areas,
  null/empty counterparts, identity/list failure and retry, duplicate-publication
  rejection, and delayed area responses. Real navigation selected each region;
  desktop/320px screenshots, native keyboard selection, visible focus, table
  scrolling, game labels, and merged white rates were independently reviewed.
  Review findings about hidden version/region context were corrected and
  rechecked on the running surface. No ROM/document agreement or new latency
  claim is made; no release or deployment is included.
* The full `.githooks/pre-commit` gate and production build passed, including
  Rust format/clippy/tests, frontend checks, all 54 knowledge files, and existing
  encoding benchmark attestation. Final-bundle smoke reconfirmed the 135 choices,
  visible publication/region context, 320px containment, and unchanged Rapidash
  level-64 white `10%` cell. Synthetic fixture files and reviewer/browser resources
  were removed or released; the isolated smoke API was stopped.

## 2026-10-03 — Merge equal Morning/Day/Night rate cells

* Match the [Mt. Silver encounter table](https://bulbapedia.bulbagarden.net/wiki/Mt._Silver):
  when an existing row publishes identical Morning, Day, and Night shares,
  display the percentage once in one white cell spanning all three columns.
  The accessible cell name identifies all three times. Published equal zero
  remains `0%`; missing or unequal cells keep their separate time treatment.
* Equality compares exact integer basis points before formatting. No slot
  shares are added across times or hacks, and existing level-scoped rows,
  game labels, all-day/unknown-time facts, overlays, sources, and navigation
  remain unchanged. Reuse the existing white rate-cell style.
* Both real scoped Route 28 APIs independently publish Rapidash at level 64
  with 1000 bp in each time. The built DOM now shows one white `10%` cell
  with `colspan=3`, not three repeated values or a combined share. Ponyta's
  differing level/rate rows remain split. Independent domain review also
  verified Route 29 and partial swarm/radio shares; its tooltip finding was
  corrected and verified on ordinary and overlay rows.
* Supplemental browser interception exercised equal nonzero and zero shares,
  each individually missing time beside zero, each individually differing time
  by one basis point, undivided all-time zero, and unknown Twilight at 1 bp.
  The unknown-time oracle initially expected lowercase text; only that oracle
  was corrected and its case rerun. No producer fact or implementation was
  changed to fit it. Desktop and 320px screenshots were inspected; page width
  stayed 320px with table overflow contained at 296px/500px.
  Frontend formatting, lint, typecheck, and the production build passed.
* Final live UI review found no defects: merged and unequal real rows, accessible
  time names, header alignment, game labels, 320px containment, visible focus,
  and keyboard horizontal scrolling were verified. The targeted review did
  not repeat prior loading/error, maximum-volume, or text-zoom checks.

## 2026-10-03 — One area list across all regions

* Removed the Region selector, region selection state, and frontend list
  filtering. The Sacred Gold and Storm Silver dataset selectors now feed one
  flat Area selector spanning every published Johto, Kanto, and Postgame area.
  Exact id/name/region identities and duplicate-name disambiguation remain;
  region metadata is not erased or used to partition the selector.
* The TypeScript area client no longer accepts a region argument. The HTTP API
  retains its optional database region filter; no backend, producer, schema,
  or paired encounter projection changed.
* Live browser comparison found exactly the complete union of both unfiltered
  API lists: 540 choices (330 Johto, 197 Kanto, 13 Postgame), no region control
  or option groups, and no `region` query in either list request. Route 31,
  Route 8, and Route 28 loaded their paired tables from the same selector.
  At 320px, page width remained 320px and controls remained readable. A
  supplemental empty-list interception showed a disabled Area control and
  “No areas are published in the selected datasets,” without fabricated rows.
  Frontend formatting, lint, typecheck, and the production build passed.
* Independent live UI review found no defects. It confirmed all-region choices,
  Johto/Kanto/Postgame selection, keyboard selector traversal, visible focus,
  ArrowDown selection updates, and ArrowRight table scrolling. Desktop and
  320px screenshots were inspected. This targeted review did not repeat prior
  encounter-fidelity, slow-response, error, or text-enlargement verification.
  Knowledge validation passed for all 54 files.

## 2026-10-03 — Paired Sacred Gold and Storm Silver encounter tables

* The latest request supersedes the selected-hack-only encounter display and
  hack-first navigation recorded below. The browser keeps separate explicit
  Sacred Gold and Storm Silver dataset selectors and presents both datasets in
  one Route 31-style table. Exact matching published facts may share a row;
  differing facts remain separate and rates are never combined across hacks.
* Area choices are combined only for matching numeric id, exact name, and
  region; unmatched areas remain available for their owning hack. The existing
  dataset-scoped API routes and producer facts remain unchanged.
* Independent producer-to-DOM comparison passed 1,244 exact time/rate/level cells
  across 20 areas in both hacks, including all 14 areas whose encounter slots
  differ between the two raw datasets. Final-bundle spot checks repeated Route 8
  and Route 31. The domain reviewer independently compared ten real API responses
  with raw area, species, slot, and provenance facts; no consumer mismatches.
* Supplemental browser interception verified per-hack missing dataset, unmatched
  area, unpublished and empty tables, list/detail failure and Retry, each area
  identity field mismatch, mismatched response metadata, paired loading, late
  area responses, and a late previous-dataset response after changing only SS.
  Duplicate version labels retained short-id disambiguation; 0.01% stayed exact.
* Live UI review covered shared/exclusive rows, both dataset selectors, method
  sections, local native-resolution sprites, 320px keyboard scrolling, focus,
  enlarged text, dark preference, and accessible table headers. Inactive game
  labels now use normal-weight strikethrough as a non-color cue; SG/SS text
  contrast is 5.61:1/5.39:1 on white. Visible legends/notes remain intentionally
  absent; meanings remain in accessibility labels and hover titles.
* Domain review corrected contradictory provenance promises and stale current-v4
  oracle prose. The combined projection exposes display facts only, not one
  hack's originals under a shared label; the scoped API retains both sources.
  Historical v4 audit evidence stays historical. Both reviews have no remaining
  blocking findings. The full integration gate, ten projection tests (42
  assertions), and production build passed. Text enlargement was DOM font
  scaling, not native browser zoom; no spoken screen-reader claim.

## 2026-10-03 — Encounter-only Bulbapedia tables (historical)

This earlier selected-hack-only presentation was superseded by the paired-table
request above. The checks recorded here describe that earlier implementation.


* Replaced the method cards with one table matching the downloaded
  [Johto Route 31](https://bulbapedia.bulbagarden.net/wiki/Johto_Route_31)
  HTML/CSS: green two-pixel frame and spacing, rounded corners, system
  typography, colored time/game cells, white all-day rates, sprite badges,
  method icons, and internal section dividers. Games shows only the selected
  SG/SS hack; retail wiki encounters and availability are not substituted.
* Removed source disclosures, technical area metadata, service panels and
  their unused frontend clients, explanatory captions/notes, legends, and
  attribution text from encounter pages. Sources and operational endpoints
  remain available through the unchanged API.
* Kept exact integer shares and level gaps. Differing time-level sets use
  repeated species rows, not widened explanatory level text; absent cells
  remain distinct from published zero. Partial overlays are not normalized.
* Added 14 exact local method/time PNGs, 16 icon keys, and decorative wiki
  palettes for all 493 species, with historical Generation IV type overrides
  and source/hash manifests. The downloader supports offline integrity checks
  and palette-only refreshes; the existing Pokémon sprite bytes are unchanged.
  Reference files are organized in
  `~/.cache/sgss-atlas/references/bulbapedia/johto-route-31/`.
* Running-browser comparison against independent producer JSON passed all 218
  method/time/species/form/rate/level cells across both hacks' Route 31 (zone 35),
  cave (7), Rock Smash (54), and night-fishing (357) tables.
* Compared computed font, border, spacing, corner, badge, and icon measurements
  with the fully loaded authoritative reference. Live UI review exercised both
  hacks, the largest real table (Cerulean Cave 451), 320px keyboard scrolling,
  doubled text sizes, dark-mode palette invariance, image failure, loading,
  unpublished/empty tables, and error/retry. Text enlargement used private DOM
  font scaling, not native browser zoom; no screen-reader announcement claim.
* Domain review identified ambiguous rate interpretation and prototype-named
  unknown-method handling. Kept visible `Rate` while adding slot-share and
  partial-overlay hover/accessibility descriptions. Fixed own-key lookups and
  method ranking; an unknown `constructor` API fixture crashed the browser
  before the correction and rendered afterward. One permanent ordering
  regression failed before and passed after. Supplemental browser inputs
  covered published zero, 0.01%, absent cells, gapped levels, unknown methods
  and times, nonzero forms, image failure, and recovery. Late Route 29 completion
  did not replace the newer Route 31 view.
* `bun run gate`, all six projection tests (31 assertions), offline asset
  integrity checks, and `bun run build` passed. Both domain findings are
  resolved. The UI review's low-severity black-link discoverability trade-off
  is intentionally retained to match the wiki; hover underlines and visible
  keyboard focus remain.

## 2026-10-03 — Bulbagarden wild encounter charts

* Replaced the flat slot list with method- and time-specific charts. Integer
  slot shares stay partial; absent cells remain distinct from published zero
  rates; level unions preserve gaps; source slots and producer provenance remain
  inspectable. Rates are identified as source shares, not per-step encounter
  frequencies; the night-fishing overlay calls out its combined Good/Super Rod
  total as not a per-rod probability. Added a forward migration for the current
  `surf_swarm` and `night_fishing` methods without changing the historical
  migration.
* Downloaded and verified all 493 canonical `MS3.png` originals from Bulbagarden
  Archives. The local manifest records each source URL, timestamp, dimensions,
  size, and SHA-1. Vite copies the original bytes into the API-served build.
* Extracted and attested both Sacred Gold and Storm Silver v1.05 schema-8.0.0
  datasets with the producer runbook, then imported them into an isolated
  PostgreSQL cluster. Both imports retain 6,291 encounter slots with no
  standard-data fallback.
  Dataset IDs: Sacred Gold `f941221d-52df-421e-b82e-4872b50b450d`; Storm
  Silver `fe95f323-28c7-446f-b8f3-a19f9a2ab1be`. JSON SHA-256: Sacred Gold
  `89378c6b19cacb27f33662c0f43678a11f25bc8a44f965d185a7467a095557fe`;
  Storm Silver `87b5a6683668482551b66d69ccff111d83b248f55917ff88580a0da7552b1487`.
* Compared Route 29 zone 33 against source JSON for both hacks: 43 source/API
  slots per hack and 15 rendered species rows with no rate, level, or source-slot
  mismatches. Exercised surf, rods, all published overlays, error/retry,
  unpublished and empty tables, image failure, and delayed stale-area switching.
  At 320px the document stayed 320px wide; only chart regions overflowed. All 15
  Route 29 icons loaded at 32×32 from the same origin.

## 2026-10-03 — Restore importer rejection fixtures

* Producer commit `77236e056982c0952eba89b64c52524b9e037515` replaced standalone negative datasets with recipes over `fixtures/dataset-v3/valid.json`. Atlas now creates its negative datasets with the producer's checked `fixtures::apply_case` interpreter instead of including the removed files.
* The authoritative `invalid-provenance-gap.case.json` removes species 1 form 0's `abilities` provenance; `invalid-schema-version.case.json` declares unsupported version `2.1.0`. Existing importer checks still require `ProvenanceGap` and `SchemaVersion` respectively, and the unprojected dangling-area check remains intact. No production import behavior or producer files changed.
* All three importer regression checks passed. The producer's fixture CLI accepted the current base and rejected all 130 negative cases for their recorded reasons.

## 2026-09-24 — R-02: schema-v4 completion

* Verified against sgss-data checkout revision `78072ffa13befceaa33db398ea54c5eac369ffa9`. The two freshly regenerated, attested V1.05 retail documents contain 6,156 top-level records, 6,291 encounter slots, 20,265 provenance entries, and zero fallbacks each. SHA-256: Sacred Gold `3ccee350025e3ea0d9dc522d8d5565578a4b1b527c5564176e26df504b4d3c24`; Storm Silver `436ada4e080166b87b7b651b2c1ed8b0e0f6c51922bb7dd39bc93fac9ee99b6a`.
* Imported both retail documents and repeated each in the existing disposable PostgreSQL cluster. Stable IDs: Sacred Gold `0680a1cf-a724-4c64-8fa2-b8b1141511dd`; Storm Silver `3899d473-8635-491a-aefd-5d6c84488d53`. Each projects 540 areas, 505 species/forms, 135 encounter tables, and 6,291 slots. The three pre-existing schema-v3 dataset identities remained alongside the four new schema-v4 identities.
* Rejected malformed JSON, a genuine v3 document, invalid provenance, a v4 dangling area connection outside the Atlas projection, and a forced SQL publication failure. The publication failure rolled back; the aggregate fingerprint of datasets and projected rows was identical before and after all failures. Added a regression test for the unprojected dangling-area-connection case.
* Compared all 540 area listings and details per hack to producer JSON, including area and slot provenance, absent tables, method/time groups, partial shares, names, and all 6,291 slots. Exercised error statuses and JSON bodies. The region plan used `areas_dataset_region_idx`; observed requests for 6-slot and 66-slot areas each executed one joined detail `SELECT`.
* Rebuilt and exercised the browser against the running API at 1280px and 320px. Verified keyboard focus and source disclosures, dataset loading/empty/error-retry states, empty region results, absent versus empty encounter tables, an exact zero-rate slot, and a delayed stale detail response arriving after a newer area selection. At 320px the document stayed 320px wide and the 928px table scrolled inside its 296px container.
* The populated schema-v4 Storm Silver zone-60 HTTP measurement was 1.91 ms p95 over 200 requests after 10 warmups, below the 150 ms workstation threshold. This is not a controlled comparison with the historical schema-v3 5.27 ms result and does not establish deployment latency.
* Both current producer `places` receipts reported 122 blocks, 112 matched, 2,158 facts, 1,732 checked, 57 not checkable, and 423 disagreements. Atlas preserves producer ROM-derived values; it does not claim guide agreement.
* Domain review identified producer-owned provenance limits not detected by structural attestation: each retail artifact's 13 postgame region values cite ARM9 headers rather than the document ordering used for normalization, and 272 `item_acquisitions.gate` origins cite an area header rather than the event appearance flag per artifact. Atlas passes these tags through; see the ingestion architecture record. Producer correction and regenerated source documents remain necessary before treating those origins as semantically verified.
* Clean-runner Cargo verification remains blocked on an authoritative producer distribution/access strategy and immutable revision: `sgss-data` is `publish = false`, its available checkout has no Git remote, and the GitHub workflow checks out Atlas alone. README and the ingestion architecture record this prerequisite; the local sibling checkout is sufficient only for this workstation.

## 2026-09-24 — R-02: original schema-v3 implementation (historical)

The checks in this original R-02 entry were performed against schema-v3 data.
They are historical evidence and do not establish v4 runtime behavior.

* Replaced Atlas-owned ROM extraction with an attested `sgss-data` import
  command, dataset-scoped PostgreSQL rows, area/encounter HTTP routes, and an
  accessible browser for hack, dataset, region, area, slot, and provenance
  inspection.
* Extracted and attested both V1.05 retail datasets using the producer runbook;
  imported and repeated both in a throwaway PostgreSQL cluster. Repeat imports
  returned stable dataset IDs. An invalid provenance document and a forced
  database failure left the published row totals unchanged.
* Compared live list, region filter, area detail, slot groups, rate shares,
  species/form names, and source provenance against the producer JSON for both
  hacks. The absent-table and published-empty-table states remain distinct.
* Exercised the screen in Chromium at 1280px and 320px, including keyboard
  focus, source disclosures, and the database-unavailable error/retry state.
  At 320px the page fits the viewport and the table scrolls inside its own
  container.
* The local populated-area HTTP p95 measured 5.27 ms over 200 requests after 10
  warmups against a 150 ms workstation threshold; deployment latency remains
  unverified. Both producer `places` receipts report document disagreements;
  Atlas preserves ROM-derived source values rather than rewriting them to match
  the guide.

## 2026-09-22 — CI: the knowledge gate ran off machine-local paths

* `scripts/okf-validate.ts` resolved `file://` resources against the local
  filesystem, so the bundle's fourteen out-of-repo citations passed on the
  authoring workstation and failed on the runner. `file://` is now rejected as
  a target form, and a source this repository cannot contain is cited by a
  `scope:` descriptor, which is what OKF §5.1 provides for an artifact a
  consumer cannot follow. The accepted forms and the reason are recorded in the
  bundle's policy concept.

## 2026-09-22 — R-01: service identity endpoint

* `GET /api/version` reports `{version, commit}`: the crate version of the
  running binary, and the 40-character lowercase hexadecimal git commit it was
  built from, or `"unknown"` when the build carried no valid commit. The commit
  is captured at build time by `crates/domain/build.rs` and never read at
  request time, so the reported identity cannot drift from the compiled binary.
* The status panel renders the reported commit beside the version.

## 2026-09-22 — Phase 0: workflow established

* Established the OKF knowledge bundle under `docs/knowledge/` and recorded the
  confirmed system concept.
* Recorded the reference audit across all eight reference corpora, with a
  verdict and an enforcement mechanism per row.
* Recorded twenty workflow decisions, one per conflict in the register.
* Configured the Rust and TypeScript gates at maximum strictness, plus the
  non-bypassable pre-commit hook and CI job that run them.
* Measured the response-encoding decision, chose the reused-buffer strategy, and
  wired the allocation-count attestation that enforces it.
* Ran the R-01 work item end to end in a fresh session as the Phase 0 dry run,
  which also surfaced a static-asset path mismatch between the API default and
  the frontend build output; fixed and verified on the running surface.
