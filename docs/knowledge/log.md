# SGSS Atlas — Update Log

## 2026-11-27

* **Agent harness removed:** Deleted `AGENTS.md` and `.omp/` (skills, agent
  definitions, commands, rules, the frontmatter hook, config) along with the
  bundle concepts that only described them: the role map, artifact map,
  reference-first directive, reference corpus audit and d19 (the boundary
  between harness and bundle formats).
  [d05](decisions/d05-structural-review-independence.md) and
  [d08](decisions/d08-adr-authority-vs-rederivation.md) are deprecated.
  Decisions that cited a skill or rule as enforcement now name the review or
  gate that remains. Verification commands moved to
  [Definition of Done](workflow/definition-of-done.md#verification-commands)
  beforehand. The validator drops the unused `Reference Audit` type.
* **Rust guidelines:** Replaced the deny-everything Rust lint table (all of
  `pedantic`, `nursery`, `cargo` plus 26 restriction lints) with the Pragmatic
  Rust Guidelines M-STATIC-VERIFICATION set, run with `-D warnings` in CI.
  Kept `unsafe_code = "forbid"` and `float_arithmetic` as project opt-ins.
  [d16](decisions/d16-rust-panic-policy.md) now follows M-PANIC-ON-BUG instead
  of denying `unwrap`/`expect`/`panic`; `clippy.toml` keeps only the
  disallowed names and doc identifiers. Stale `redundant_pub_crate` and
  `print_stdout` expectations were removed, and the suppression ledger lists
  the remaining overrides.
* **Set-based import:** The importer now binds each dataset section (areas,
  species, location catalog, encounters, Headbutt) once as JSONB and expands it
  with one `jsonb_to_recordset` statement, replacing 500-row `QueryBuilder`
  batches, per-row Rust structs and the column-order bind checker (946 to about
  420 lines including tests). A Sacred Gold 1.05 import produced a byte-identical
  table dump (sha256 `e42e6aea…`); eight interleaved runs took a median 0.37 s
  against 0.385 s before, with peak RSS 83 MB against 99 MB.
* **Single-statement reads:** Area detail, the location index and page detail
  each run one statement that builds the nested response in PostgreSQL
  (`json_agg`/`json_build_object`) and reports the dataset hack and v9 status
  beside it; serde decodes it into the typed views. This replaced the
  repeatable-read transactions, joined row streams and per-row Rust decoding in
  `projection.rs` (serving handlers 1,154 to 628 production lines). The flat
  dataset and area lists stay on the row protocol, which measured cheaper for
  that shape. All 2,793 parity requests over both published datasets kept their
  status and bytes; 536 area details changed only in slot order, which the
  contract leaves open and which now matches page detail. Median latency: area
  detail 1.8 to 0.55 ms, location index 23.0 to 5.0 ms, page detail 5.4 to
  4.1 ms, lists unchanged. Out-of-range ROM members, which the schema's CHECK
  constraints already exclude, are no longer re-validated in Rust; the
  pre-v9 503 is now proven through the routes in the lifecycle test.
* **Forwarded JSON:** Detail handlers now send PostgreSQL's JSON text as the
  body instead of decoding it into Rust views and re-encoding it. Over the
  2,793 parity requests every response is JSON-equal to the previous release
  (536 area details differ only in slot order, as recorded above); bodies grow
  9–15% from PostgreSQL's separator spacing. Median latency against the
  previous release: area detail 1.8 to 0.42 ms, location index 22.9 to 4.1 ms,
  page detail 5.4 to 2.5 ms.
* **Uniform encounter tables:** Removed per-article Bulbapedia styling —
  location palettes, method divider rows, walking labels, type-colour species
  badges and method/tree icons — with its catalog, palette metadata, icon files
  and derivation scripts. None carried an encounter fact; varied hue made like
  tables look unlike and dividers repeated each row's Location label (Tidwell
  ch. 9, Krug ch. 3 and 5). Methods now follow one order on every page and cells
  use `scope` headers. R-02 AC-10 drops the tree-sprite clause; see
  [Location Table Formatting](architecture/location-table-formatting.md).
* **Map and panel side by side:** Replaced the floating navigation, zoom,
  legend and encounter-drawer overlays with a grid: one header row (identity,
  Area, time radios, Encounters toggle) above the map, and the encounter panel
  as a collapsible column beside it or a row below it on narrow screens.
  Closing the panel now returns its space to the map (Tidwell ch. 4 Center
  Stage, Collapsible Panels, UI regions), so the measured drawer padding,
  reserved loading height and padded pan bounds are gone. Leaflet's zoom and
  attribution controls replace the custom buttons and credits disclosure; the
  legend, zoom percentage, Locate button, status-line reopen action and
  repeated time labels were removed (Krug ch. 3 and 5). Regions without
  encounters report it in their datatip, and an off-map selection gets a short
  note on the map. R-03 and [Overworld Map](architecture/overworld-map.md)
  record the new layout; desktop and 320 px screenshots of real data checked it.
* **Area list removed:** `GET /api/areas` (with `region` and
  `fields=encounter_presence`) is gone. No client called it; the location index
  already returns every zone with its region and `has_encounters`, so it was a
  second contract for the same facts
  ([Interface Information Budget](architecture/interface-information-budget.md)).
  The parity run differs only on those 30 list URLs, which now get the JSON 404;
  every other response is JSON-equal. Its route-error tests now target area
  detail.
* **Dataset list as JSON:** `/api/datasets` now builds its document in
  PostgreSQL like the other data routes, replacing three row structs and the
  publication join macro. Both filters return the same identities as before
  against a database holding four datasets, two of them published.
* **Closed time vocabulary:** The browser types a slot's time as `morning`,
  `day`, `night` or `all`, the set the `encounter_slots` CHECK constraint
  admits, and drops the third "other" chart family, its literal-keyed ordering
  and the `unknown-time-rate` cell that rendered literals the schema rejects.
  R-03 AC-9 and the area encounter model no longer require them. Static markup
  for all 93 location pages is byte-identical.
* **Encoding benchmark retired:** Removed `crates/bench`, its attester,
  baseline and measurement scripts, the `attest:bench` gate step and the bench
  profile. It gated a synthetic `serde_json` area-list encoder that was never
  on the response path, which now forwards PostgreSQL's JSON and has no area
  list. [d23](decisions/d23-real-path-evidence-vs-synthetic-benchmark.md)
  supersedes d17; the encoding computation concept is deleted, the prototype is
  deprecated history, and the budget, d12, d13, d15, the hot-path rule and the
  reference audit name the served-path area-detail attestation instead.
* **Docs drift sweep:** d18 and d12 described lint levels from before the
  guideline lint table: the cargo group is now `warn` with the gate's
  `-D warnings` making it fatal, and `multiple_crate_versions` is a plain
  `allow`. The map architecture referred to a removed game-cell legend; a log
  anchor pointed at a renamed heading; d21's field-camera path and the system
  concept's brief path no longer resolved (the camera file moved, the brief is
  gone and now says so).
* **OKF v0.3:** The bundle declares `okf_version: "0.3"` with a bundle title
  and description, and the validator requires it. d17 names d23 in
  `superseded_by`; the validator rejects `superseded_by` without
  `status: deprecated` or with an unresolvable target. Bundle Policy cites the
  relocated specification and records v0.3's equal path forms, out-of-bundle
  paths as external, deprecated stubs for moved concepts, and that a rewrite
  after human review voids the human-reviewed tier.
* **Index previews from descriptions:** Category indexes now list each concept by
  its `title` and `description`, and the validator rejects a label or preview
  that differs. 52 hand-written previews had drifted; some contradicted their
  concepts (d22 "reproduces EEVEE's output", d16's pre-guideline panic title,
  seven audited corpora instead of eight). d17's description now says it is
  deprecated. The architecture index's unsectioned Performance Budget entry
  joined the Foreclosure List under Performance; d05 and d08 moved to the
  process group. Two root task routes were updated for the uniform table and
  the R-03 layout.
* **Time-view wording:** The UI labels the comparison choice "All times"
  (`src/App.tsx`); the README, the area encounter model, the table formatting
  and the map architecture still said "Compare all times" or "Compare". The
  map architecture also placed the time radios "inside Areas" and named the
  active view above detail, both from the overlay layout; the radios are in
  the header and a selected-period table names its period in the rate header.
  Its duplicated runbook pointers and blank filler lines were removed.
* **One entitlement record:** Entitlement factors were split between the
  serving architecture and the Interface Information Budget. They are now one
  table in the budget, which AGENTS.md already names, covering every route,
  the Headbutt fields, the publication pointer, the Rust import entry points
  and the browser projections and types. The serving architecture gained a
  Start here route, states that detail routes require `fields=slots`, drops
  the removed area list's region filter and the Axum serialization disclaimer,
  defers thresholds to the Performance Budget, and restates retry as loader
  replacement. The budget's Testability no longer claims data routes pin their
  key set or that query plans are tested; only `/api/version` pins its keys.
* **R-02 defers to its owners:** The requirement repeated its Start here
  pointers to the serving architecture and model, and AC-9's evidence restated
  the page-detail observation the Performance Budget owns. AC-9 evidence now
  says query counts are reviewed, since no test instruments them, and links
  the budget; the scope note names Location Table Formatting instead of "the
  architecture concept". Criterion IDs and obligations are unchanged.
* **Map concepts open with routes:** The map architecture and R-03 were the
  longest concepts without a Start here section. Both now have one, and
  R-03's single Requirement block is split under topic subheadings (regions
  and selection, layout and time view, chrome, outlines, raster, scope)
  without changing its obligations or criterion IDs.
* **Retired benchmark tense:** The deprecated response-encoding prototype
  still described `crates/bench` as present; it now says the crate was
  retired by d23 and that handlers forward PostgreSQL-built JSON.

## 2026-10-12

* **CSS-owned drawer framing:** Scoped the desktop width and clearance to
  `.map-atlas` custom properties and replaced the JavaScript width estimate and
  viewport breakpoint with measured shell geometry and computed positioning.
  Retained the 40px clearance and stacked loading-height reservation. On the
  live surface, a 700px CSS width produced a 700px shell and selected-area center
  x=362 as predicted; 1920×1080 with a 20px root font produced a 680px shell and
  matching measured framing. The 1119/1120px breakpoint resolved to relative/
  absolute positioning; 320px views had no horizontal overflow, and enlarged-text
  controls remained reachable by local scrolling. Intercepted real Route 47
  requests showed the loading reservation holding the selected region at the
  reserved boundary; releasing them loaded 75 tables without moving the region.
  Keyboard Tab focus revealed the off-screen region; Enter and Space changed the
  selection. Frontend format/lint/typecheck, 143 tests, and production build
  passed; the build retains its existing large-chunk warning. Following the
  user's rendered-layout choice permits the deliberate deviation from the old
  544px estimate when root font sizing changes.
  Independent UI review could not be performed because the reviewer had no
  browser-control or command-execution tools; no independent review pass is claimed.

* **OKF progressive-discovery and source-alignment sweep:** Preserved the
  existing 64-document v0.2 bundle, concept paths, criterion IDs, and statuses.
  Added task/section routes, explicit concern ownership, followable implementation
  sources, and maintenance checks beyond the structural validator. Corrected
  unavailable-history API errors, shallow-clone identity wording, native map
  sampling/encoding claims, current lint relief, and exaggerated gate/reviewer
  guarantees. Replaced the native gate checklist's duplicated, incomplete step
  list with a link to `scripts/verify.sh`; removed copied role tool/model tables
  and an unused source footnote. Corrected the encoding concept's nonexistent
  bindable parameters to the unchanged harness's fixed workload; computation,
  executor, attester implementations and baselines did not change.
  Mechanism: Bundle Policy and Definition of Done now explicitly require
  section-link, source-label and child-index review; no new lint or validator
  claim. The initial integration gate exposed six bad model resource paths and
  a missing decision heading; corrected them before the passing full gate.
  Falsification-oriented graph smoke checked 269 Markdown links, 35 heading
  targets, 190 source records, computation/executor/attester paths, and all 62
  direct index children with no unresolved targets. Source footnote joins were
  also checked separately. Full `.githooks/pre-commit` passed Rust format/lint
  and 27 tests, TypeScript format/lint/types and 143 tests, 64-file OKF validation,
  encoding allocation/timing attestation, and Python format/lint/types/dead-code
  checks plus 40 tests. One database integration test remained explicitly ignored
  because `SGSS_TEST_DATABASE_URL` was not supplied; no persistence proof claimed.
  Nonmutating runbook smoke verified 3290 map assets, 143 pinned format articles,
  17 ancillary PNGs/493 species palettes, and 493 canonical Pokémon PNGs.
  Launched the actual API without `DATABASE_URL`: health/version returned 200,
  readiness returned 503 `unconfigured`, and datasets returned JSON 503.
  Exercised importer usage rejection and map-builder `--help`; no imports,
  destructive rebuilds, populated-browser proof, or deployment measurement.
  Native gate prompt compression was run; no temporary files, permanent tests,
  suppressions, behavior changes, status promotions, or commit.
  Reference-first chapters: OKF v0.2 §§3–12; Wiegers/Beatty *Software Requirements*
  1/11/28; Richards/Ford *Fundamentals of Software Architecture* 1/21;
  McConnell *Code Complete* 1/5/32; Fowler *Refactoring* 1/2/3/6;
  Beizer *Software Testing Techniques* 1; Pikus *The Art of Writing Efficient
  Programs* 12 (design, interface/data ownership, trade-offs and evidence);
  Tidwell *Designing Interfaces* 2/4/5/7/9; Norman *The Design of Everyday
  Things* 1/3; Krug *Don't Make Me Think* 3/5/6/12.

* **Crisp overworld rendering:** Classified Functional: the native asset's
  64 jittered samples and Gaussian film gather baked blur into texture edges,
  so browser `pixelated` styling could not recover sharp pixels. Replaced
  film reconstruction with one pixel-centred nearest-texture raster sample
  and lossless native WebP; kept BOX-averaged lossy reduced levels and existing
  viewport tile loading. Human approved full regeneration. Rebuild: 20.40 s,
  3289 tiles; region JSON remained byte-identical (SHA-256
  `8678854cb202124bd6da0d43958d2e0682cd480cbc21d524554a00c0b74d8c61`).
  Native tile storage grows from 37,125,104 to 60,665,382 bytes; zoom-3 overview
  tiles total 115,510 bytes versus 114,140 before. Browser proof at 1440×900
  compared old/new trees and shoreline at 400%, then whole-map zoom-3 tiles;
  fresh 320×740 whole-map view used zoom 1 with no horizontal overflow.
  Every observed tile was 256×256; no giant composite was requested.
  The local server had no database; no region/encounter-selection proof claimed.
  UI review inspected parent-driven actual-surface screenshots, not independent
  browser actions. Domain review found stale d22 parity obligations; corrected
  them to historical evidence and R-03 AC-15's sharp-pixel oracle.
  Exact native-pixel/padding regression rejected old lossy encoding; final
  Python format/lint/types/dead-code checks and 40 tests passed. Frontend gate
  passed 143 tests and 64-file OKF validation; asset checker verified 3290
  assets; production build retains its large-chunk warning.
  Scoped sweep deleted superseded jitter/gather shaders, film buffers, sampling
  helpers and film tests; no aliases, scaffolds, suppressions or prompt-artifact
  changes. Build instructions and offline ownership remain unchanged.
  Reference-first readings: Wiegers/Beatty *Software Requirements* 14,
  McConnell *Code Complete* 23, Beizer *Software Testing Techniques* 6,
  Tidwell *Designing Interfaces* 9, Pikus *The Art of Writing Efficient
  Programs* 12 (design section), Fowler *Refactoring* 3.

* **Continuous region selection:** Matched pkmnmap4 `public/main.js:162–185`:
  white 2 px dotted selection, no fill and no outline on unselected/hovered
  regions. Kept datatips, pressed state and distinct keyboard focus; removed
  obsolete availability-outline legend entries and yellow selection styling.
  Traced cell boundaries before projection and reused averaged presentation
  corners across neighbors. The 75 regions now have 75 rings instead of 122;
  all 82 cross-region cell borders match exactly. Regeneration from retained
  ground measurements preserved all 201 cells, provenance, image and tiles.
  One compound even-odd polygon per area retains holes/disconnected components;
  disabled ring simplification. Domain review exposed touching-hole traversal
  and independent hole hit-target defects; fixed both with regression checks
  and browser hit-testing of an outer ring, excluded hole and separate island.
  Browser proof used the existing real-data Axum surface at 1440×900 and
  320×740: Route 47 single perimeter, selection switching, borderless hover,
  keyboard Enter/Space, unpublished Lavender Town retaining selection and
  touch-only Route 48 activation without document overflow. Screenshot-based
  UI review found a mobile tip under the toolbar; automatic tip placement
  restored a fully visible name/action. Frontend gate passed 143 tests and
  64-file OKF validation; Python checks passed 42 tests; asset checker verified
  3290 assets. Production build retains its large-chunk warning.
  Read Tidwell *Designing Interfaces* 5/9, Krug *Don't Make Me Think* 3,
  Norman *The Design of Everyday Things* 1, McConnell *Code Complete* 7/24,
  and Beizer *Software Testing Techniques* 6; the final contract/sweep pass read
  Wiegers/Beatty *Software Requirements* 11 and Fowler *Refactoring* 3.
  Scoped sweep removed multi-layer
  region consumers and stale styling/comments; requirements/architecture now
  distinguish derived presentation corners from extracted ground facts.
  No API, schema, dataset import, suppression, performance claim or commit.

* **Minimal map UI:** Replaced double frames, bevels and the ball emblem with
  compact single-border panels; VT323 remains only on site identity. Combined
  Areas and active time, made the selected location the detail heading, removed
  redundant headings/gesture prose, shortened status/tooltips and retained
  publication and slot-share qualifiers. R-03 AC-13 owns the fit criteria.
  Built and exercised the existing paired-data API at :8080; launched Axum
  without a database at :8081 for real failure/Retry feedback. A new configured
  startup rejected local PostgreSQL credentials; no database changes were made.
  Desktop 1440×900 and mobile 320×740 checks covered area/interior selection,
  four time modes, native labelled controls, local table scrolling, disclosure
  Escape/focus return, skip-target focus and keyboard region activation.
  Unpublished Lavender Town retained Route 29; Sprout Tower disabled Locate.
  Time-only and Locate changes made no API requests. Controlled empty/delayed
  publication responses preserved the map, disabled Locate and avoided repeated
  per-hack empty messages. At 320×480 with 200% text, navigation/toolbar did not
  overlap and chrome scrolled locally without document-width overflow.
  UI reviewer inspected parent-captured running screenshots (its tools could not
  drive a browser) and found overlapping fixed attribution. Moved full credits
  and the Leaflet link into a native info disclosure inside the legend; keyboard
  opening/closing and link visibility inside the locally scrolled panel passed.
  Reviewer desktop/mobile recheck found no remaining concrete defect.
  Domain reviewer approved shortened publication/rate copy, with static-review
  limits. Frontend gate passed format, lint, typecheck, 143 tests and validation
  of 64 OKF files; production build passed with the large-chunk warning.
  Read Krug *Don't Make Me Think* 3/5, Tidwell *Designing Interfaces* 4, Norman
  *The Design of Everyday Things* 3, Wiegers/Beatty *Software Requirements* 11,
  McConnell *Code Complete* 5, Beizer *Software Testing Techniques* 11 and
  Fowler *Refactoring* 3. Scoped sweep removed obsolete decorative/gesture CSS
  and updated superseded presentation records. No recurring structural smell,
  new suppression, performance claim, permanent test, import or commit.

* **Game-inspired map exploration:** Added CSS-drawn ivory/blue dialogue frames,
  a decorative ball emblem, locally served SIL-OFL VT323 identity/headings,
  bevelled controls and interaction-triggered pressed feedback. Native controls,
  status and source-formatted encounter tables retain system type. Datatips now
  name the place and its action/publication qualifier using text DOM nodes.
  Find selected area frames every matching ring without changing selection,
  time or detail state and without requesting API data; interiors and unavailable
  indexes disable it. No original ROM font/window assets, sound, event markers,
  tile recoloring, producer, API, schema or encounter-table format changes.
  Recorded each visual/interaction choice and alternatives in the
  [map architecture](architecture/overworld-map.md#minimal-map-chrome);
  R-03 AC-10–AC-12 supply the observable criteria.
  Built and served the real frontend through Axum with existing paired
  publications. Desktop 1440×900 smoke proved Night and closed-detail retention
  across overview/recovery with zero API requests. Kanto Route 10's two selected
  rings both fit beside open detail. Keyboard Space selected Route 30; Escape
  returned focus to the detail toggle; unpublished-region activation was
  independently checked. Local VT323 reported loaded. Controlled delayed,
  503 and empty publication responses retained feedback/map and disabled Find;
  restoring real requests restored regions.
  Independent desktop/mobile UI reviews exposed covered zoom controls, keyboard
  regions behind detail, 200% text collapsing grid windows, enlarged-region
  occlusion, and a short drawer initially hiding all rows. Fixed grid-flow
  navigation/toolbar at every width, overlay-aware keyboard reveal, max-content
  grid rows, fixed narrow map canvas, minimum map-space row and compact mobile
  detail headings. Reviewer rechecks confirmed every reported finding resolved.
  At 320×568 the first Pidgey row is visible on opening; trusted touch activation
  opened detail. At 320×568 and 320×800 with 200% text, local chrome scrolling
  keeps intact controls/state reachable and recovery exposes a tappable region
  between toolbar and detail; the document remains 320 px wide. No claim of
  representative-user enjoyment gains or complete assistive-technology testing.
  Design chapters read: Tidwell *Designing Interfaces* 4 (hierarchy/Center Stage),
  5 (color/type/readability/cultural references), 9 (focus plus context/Datatips);
  Norman *The Design of Everyday Things* 3; Krug *Don't Make Me Think* 3 and 6.
  Engineering chapters read: Wiegers/Beatty *Software Requirements* 11,
  McConnell *Code Complete* 5, Beizer *Software Testing Techniques* 11 and
  Fowler *Refactoring* 3. Scoped drift audit retained native build/work triggers,
  producer ownership, performance scope and suppressions; updated superseded
  light-panel/positioning documentation. No unrelated refactor, new suppression,
  permanent test, commit, import or deployment. Production build passed with
  Vite's existing large-chunk warning.
  Final frontend gate passed formatting, lint, typecheck, 143 tests and OKF
  validation of 64 files.

* **Full-window map UI:** Replaced the document header and bounded map/table
  columns with a viewport-sized map and compact light overlays styled from
  `pkmnmap4`'s `public/main.css` and `index.html`. Area/time controls disclose
  from the upper-left identity panel; active time stays visible. Selecting an
  eligible area opens dismissible wild encounters on the desktop right side or
  above the mobile legend/status. Preserved native controls, Compare as a peer,
  interior access, local table scrolling, keyboard regions and skip/detail focus.
  Kept map mounted across panel/time changes; made wheel zoom immediately usable.
  Browser smoke exposed and fixed mobile control overlap, async-detail/edge-region
  occlusion, transformed-pane page overflow and desktop-to-mobile canvas shrinkage.
  Added a persistent native-scale zoom percentage after visual review.
  Built and ran Axum against existing paired local publications. Observed exact
  1440×900 and 320×640 map bounds with matching document width, including touch
  emulation after desktop resize; touch region activation, 200 px local table
  scrolling, non-overlapping mobile controls/detail/status and a visible selected
  Route 29. Exercised keyboard Route 30 activation, pan/zoom/reset, panel toggles,
  Escape focus return, skip-link focus, Sprout Tower access and time retention.
  Night → Compare left the map transform unchanged and issued zero API requests
  (comparison icons did load). Intercepted dataset 503 and empty responses kept
  the map and recovery feedback visible; Retry restored real map regions.
  UI reviewer independently inspected runtime screenshots, not browser actions:
  confirmed overlap correction and identified the missing zoom cue, now fixed.
  Final captures confirmed the zoom cue. Review also noted that existing narrow
  table scrolling moves Pokémon names out of view when reading the rate columns;
  source-pinned table presentation remains intentionally unchanged in this
  map-layout task.
  No producer, API, schema, encounter facts or table-format changes; no new tests,
  suppressions, commit, import or deployment. Updated R-03 and map architecture.
  Design sources read: Tidwell *Designing Interfaces* chs. 4 (Center Stage,
  Collapsible Panels), 7 (Two-Panel Selector), 9 (navigation, legends, coordinated
  views); Norman *The Design of Everyday Things* ch. 3; Krug *Don't Make Me Think*
  chs. 3 and 6. Construction/testing: McConnell *Code Complete* ch. 5; Beizer
  *Software Testing Techniques* chs. 6 and 11. Scoped boundary drift audit read
  Fowler *Refactoring* ch. 3 and the workflow artifact map: removed superseded
  column/sticky/scroll-engagement styling; no unrelated refactor or new mechanism.
  Build/work triggers, recorded producer boundaries, performance claims and
  suppression policy remain unchanged.
  Final `bun run gate` passed formatting, lint, typecheck, 143 tests and OKF
  validation of 64 files. Production build passed with Vite's large-chunk warning.
  Final browser smoke reopened/collapsed controls, applied Morning, and observed
  zoom readout change from 5% to 11%, with no captured browser errors.


* **Integrated map and encounter-time browsing:** Combined the map and selected
  area's paired SG/SS tables into desktop adjacent panels and a narrow stacked
  view. Added explicit Morning/Day/Night radios, initially Day, with an equally
  visible Compare all times choice. Day-first is an intentional lookup default,
  not a game-clock value or a measured usability preference. Kept map tiles,
  region eligibility, request keys, API/schema and producer data unchanged.
  Filter original slots before hack-row comparison, but after complete-source
  floor grouping; preserve zero shares, all-day/Headbutt rows, qualified unknown
  literals and distinct source/publication feedback.
  Recorded the options and reference-grounded rationale in
  [Overworld Map](architecture/overworld-map.md#integrated-area-and-time-interaction)
  and R-03 AC-7–AC-9. Added three meaningful renderer regressions and deleted
  the exact-wording vanilla-legend test. The footer now describes published rows
  rather than inferred in-game availability. UI review's legend-wrapping,
  color-only game applicability and mouse-only guidance findings were corrected:
  indivisible legend items, visible nonmatching-game dashes and neutral gesture
  guidance. Fixed the unfocused skip link appearing over the Area control.
  Final `bun run gate` passed: format, lint, typecheck, 143 Bun tests and OKF
  validation of 64 files; the production browser build passed with the existing
  large-chunk warning. Actual Axum-served browser used existing local v11
  publications: desktop 1440 px adjacency; 320 px stacking and local 500 px table
  scrolling with document width 320; keyboard map/radio selection; active period
  across area changes, delayed loading and intercepted failure/retry; skip/detail
  focus; full comparison and stable Bell Tower floor boundaries. Time-only
  changes issued zero API requests and retained the map node/pane transform.
  Route 29 Night rates/levels/game labels matched both scoped APIs. Domain
  review independently exercised Route 30 periods and Bell Tower, found no new
  renderer defect, and confirmed regression failure mechanisms. UI specialist
  reviewed actual runtime screenshots, not independently issued interactions,
  and confirmed its three visible corrections.
  Domain review also found the old unqualified Bell Tower interval example stale;
  replaced it with the dataset-dependent grouping invariant. It reported an
  existing Route 30 fishing disagreement: shipped `Pokemon Locations.pdf` p. 4
  gives rod shares 60/30/10, while both scoped APIs publish 40/30/30 with ordinary
  provenance `a/0/3/7`, member 3, offset 0, length 192. No producer correction
  was inferred or applied. No ROM extraction/import or user usability study ran.
  Reference reading: Tidwell *Designing Interfaces* chs. 7 (Two-Panel Selector)
  and 9 (Dynamic Queries/coordinated views); Norman *The Design of Everyday
  Things* ch. 3; Krug *Don't Make Me Think* ch. 3; Wiegers/Beatty *Software
  Requirements* ch. 11; McConnell *Code Complete* ch. 5; Richards/Ford
  *Fundamentals of Software Architecture* ch. 21; Beizer *Software Testing
  Techniques* chs. 6 and 11 across the session/review; Fowler *Refactoring*
  ch. 3 for the boundary drift audit. The audit kept documented build/work
  triggers aligned; no unrelated refactor, suppression, performance baseline,
  harness change, concept promotion or commit was made.

* **Progressive-discovery documentation refactor:** Kept existing concept paths,
  requirement IDs, and decision outcomes. Made README and bundle/category indexes
  route by task; added canonical [local startup/import](workflow/local-development.md),
  [map asset maintenance](workflow/overworld-map-assets.md), and
  [presentation asset maintenance](workflow/location-table-presentation-assets.md)
  runbooks. Removed repeated operational detail from entry points and architecture.
  Isolated historical schema-v4 origin findings in [Producer provenance limits](architecture/producer-provenance-limits.md).
  Corrected synthetic-versus-production performance claims, generated-versus-visible
  map regions, table-header scope, OKF path/status semantics, and overstated
  workflow/validator/reviewer enforcement. No application, schema, dataset,
  computation contract, or harness behavior changed; no knowledge status promoted.
  Structural discovery smoke reached all 63 current bundle Markdown files and
  checked 186 local links, heading anchors, and direct-child index coverage.
  Format, lint, typecheck, 141 Bun tests, OKF validation (64 files), browser build,
  and API build passed. Offline checks verified 3,290 map assets, 17 ancillary
  PNGs/493 palettes, 493 Pokémon sprites, and the 143-article/141-table/101-page
  format catalog. Actual no-database startup on an isolated port served health,
  identity, built HTML and assets, and the documented readiness/data 503 responses;
  the importer rejected a missing argument, and the map builder's CLI help
  confirmed flags. No database import, destructive map regeneration, remote
  deployment, or new performance measurement was run. Vite retains its existing
  large-chunk build warning. Reference reading across the main session and slices:
  OKF v0.2 §§3–9, 11–12; Wiegers/Beatty *Software Requirements* chs. 3, 10–11, 17;
  Richards/Ford *Fundamentals of Software Architecture* ch. 21; McConnell *Code
  Complete* chs. 21, 28–29, 32; Fowler *Refactoring* ch. 3; Beizer-derived *Software
  Testing* digest chs. 1, 13; Pikus *The Art of Writing Efficient Programs* ch. 12;
  Tidwell *Designing Interfaces* chs. 2–6, 9; Krug *Don't Make Me Think* chs. 3, 6,
  9–10, 12; Norman *The Design of Everyday Things* chs. 1, 3–4; and the native
  contribution contract.



## 2026-10-08

* **Top-three priority refactors:** Replaced encounter-method behavior branches
  with one typed strategy registry; named the dataset index/detail input
  records and centralized dataset-owner deduplication; decomposed the
  overworld extractor into ordered input, animation, cell, reporting, and
  output phases. Added independent binary/phase fixtures, including explicit
  final-zone-record/trailing-byte parity boundaries and orchestrator output
  order on writer failure. No HTTP, producer schema, or extracted/rendered
  data changed. The frontend gates passed (141 Bun tests, lint, typecheck,
  format, build); fixture-backed browser interactions exercised paired owners,
  method groups, map selection, and missing-publication feedback, without a
  live database. Python formatting, lint, basedpyright, vulture, and all 39
  tests passed. Before/after ROM extraction matched all 470 files, stdout, and
  regions; the full renderer matched all 3,290 published files and both review
  images (only root-dependent scene paths and `manifest.regions.path`
  normalized). Domain review found no production regression; its two test-
  evidence gaps were closed by boundary and writer-failure fixtures. UI review
  found no concrete screenshot regression but could not independently exercise
  the interaction; direct fixture-backed browser checks were run in-session.
  Updated the interface information budget to distinguish compile-time
  TypeScript types from wire promises and record their bottleneck and blast-
  radius rationale. Read Fowler *Refactoring* 2nd ed. chs. 3, 6, and 10;
  McConnell *Code Complete* 2nd ed. chs. 7–8; Beizer *Software Testing
  Techniques* 2nd ed. chs. 3, 5–6, 10; Richards/Ford *Fundamentals of
  Software Architecture* 2nd ed. chs. 3 and 12; the location-table,
  overworld-map, and interface-information-budget contracts.

* **Progressive-discovery documentation:** Reworked the bundle root into task-based routes to the authoritative contracts, shortened the System Concept to product scope and ownership, and removed its unused v9 room-crosswalk citation. Preserved README/AGENTS as the entry points for setup and operational gates. Checked the current importer, scoped API, browser, and map boundaries against their requirements and architecture concepts. Read OKF v0.2 §§3–4, 6, 8–9, 11; *Code Complete* ch. 32; Fowler *Refactoring* 2nd ed. chs. 2–3.


* **Overworld rebuild 551.6 s → 13.05 s.** The work is to rasterize 361,126 triangles into 159 M pixels. A profile put 466 s inside Blender:
  * **Imports, 131.7 s.** The glTF importer's operator calls refresh the whole view layer, so import cost grew with scene size.
  * **Chunk renders.** Identical chunk pixels took 6 to 48 s, CPU-bound, with the GPU at 25–60% load.

  The new build has three parts ([d22](decisions/d22-purpose-built-gl-renderer-vs-blender-eevee.md)):
  * `scene_geometry.py` reproduces `regions.json` byte for byte without a renderer.
  * `render_gl.py` reproduces EEVEE's sampling, film filter, blending, and save dither on OpenGL, citing Blender v5.0.1 source.
  * apicula conversions and WebP tiles run in parallel.

  Against the preserved EEVEE composite, 99.25% of pixels are identical and 99.91% are within one level. The rest are EEVEE defects that are no longer reproduced:
  * coplanar alpha-clip black seams, the previously unexplained "thin dark gaps";
  * skinned-building parts deformed by an un-retargeted armature;
  * importer bone-shape spheres.

  The Python is now gated by ruff, basedpyright, vulture, and a 20-test unit suite in `scripts/verify.sh`, with relief recorded in [Python lint suppressions](suppressions/python-lints.md). Read Pikus *The Art of Writing Efficient Programs* chs. 1–12, *Code Complete* chs. 25–26, *Working Effectively with Legacy Code* chs. 1–4, 6, 8, 11, 13–16, 19, 22, 23, 25, and the *Simple Code, High Performance* notes.

* **Refactor documentation discovery:** corrected the Atlas ROM-reader boundary
  in the README and data classification, clarified that the product includes an
  overworld map, and shortened the system concept to link to the authoritative
  encounter and presentation contracts. Added a direct root-index route for R-03.

* **Overworld shoreline fix:** Sand-to-water edges rendered as a blue band
  inside a sand rim. Root cause: the shore is drawn by field texture
  animations (ground SRT `a/1/4/0`, VRAM transfer `a/1/3/9`; pokemon_gs
  `ground_anime.c`, `field_anime.c`). The static render left them at the
  identity (no SRT) texture offset, which the game never displays. The builder
  now freezes both at frame 27. That frame is an aesthetic fit: in a sweep of
  frames 0–87, its shoreline gave the lowest mean absolute error against
  Bulbagarden's vanilla HGSS Cherrygrove City screenshot, 14.6 against 24.4
  unanimated. Domain review found that the first version left sea filler
  (`ro_sea`, land member 209) unanimated, putting new phase seams where filler
  sea meets town water. The game animates every block except range-out members
  208, 210, and 211 (`MPTL_IsNotGroundAnimeMap`), so the builder now does the
  same. It also guards Maya texture-matrix mode and SRT binding by material
  index. Verified visually against Cherrygrove and Cianwood references. Read
  *Code Complete* ch. 23; the domain review read chs. 21, 23 and Beizer §1–2.

## 2026-10-07

* **Overworld map (R-03, d21):** Six research agents compared Bulbagarden
  Archives HGSS images with custom renders. The hack's map archives are
  byte-identical to retail, so both are faithful, but Archives images are
  arbitrarily cropped, overlap their matrix cells by up to 522 px, carry
  NPC sprites, and miss Kanto Route 23; DSPRE has no game-camera or batch
  render. Atlas now renders the matrix-0 overworld offline at the field
  camera's 48.68° pitch (`tools/overworld-map/`) and links 75 town/road
  regions to the Area selector. Domain review fixed outline heights (ground
  height is in the models, not the matrix byte), building transforms, and
  exclusion reporting; UI review fixed region visibility, wheel capture,
  focus reveal, status wording, and narrow-screen opening view. Residual:
  thin background gaps along some cell edges; no URL state for selection.
  Read Krug chs. 6, 10, 12; Tidwell ch. 3; Richards/Ford ch. 21.


## 2026-10-06

* **Align tree and asset validation policies:** Offline Archives verification
  now uses the parsed shared URL predicate, matching its existing accepted
  host, credential, and nondefault-port policy. The area-detail decoder now
  rejects Unicode Cc controls in TreeLocation text, aligned with the producer's
  scalar-count and edge-whitespace contract; nullability and the no-special-
  trees association remain separate checks. The shell verification runner now
  delegates TypeScript and knowledge stages to `bun run gate`; hook and CI
  continue invoking the full shell runner. URL CLI and decoder boundary smokes
  passed; focused Bun tests passed. The full `./scripts/verify.sh` passed:
  Rust checks/tests, `bun run gate` (132 tests and OKF validation), and benchmark
  attestation. Read Fowler *Refactoring* 2e chs. 3 and 6, McConnell *Code
  Complete* chs. 7–8, and Beizer *Software Testing Techniques* ch. 6.

* **Rock Smash above Headbutt:** `orderChartsForLocation` now ranks ground,
  then Rock Smash, then Headbutt, then the remaining source-ordered sections.
  Before, Headbutt always ranked directly after ground, ahead of Rock Smash;
  Vermilion City's pinned format (Surfing, Fishing, Swarm, no Rock Smash
  divider) rendered Headbutt first. Two ordering tests fail on the old ranking
  and pass now; 129 Bun tests and format/lint/type checks passed. Browser check
  on Vermilion City: Rock Smash, Headbutt Group A/B, Surfing, Fishing, Swarm.
  Rule recorded in [Location Table Formatting](architecture/location-table-formatting.md).
  Reference: *Don't Make Me Think* ch. 3 (visual hierarchy).

* **Shared chart projection and Archives URL policy:** Extracted the common
  dataset/detail-to-chart input conversion and replaced five equivalent
  parsed Archives HTTPS/exact-host checks with one script utility. URL parsing,
  error order/text, floor status signatures, chart ordering, and the distinct
  local manifest regex remain unchanged. 128 Bun tests, formatting/lint/type
  checks, OKF validation, frontend build, nine URL boundary cases, both offline
  asset verifiers, and combined floor/render smoke passed. The synthetic
  1440px/320px browser fixture showed an accessible `2F–3F` chart, paired
  10% rates, tree-location dividers, region artwork, and a 296px horizontal
  scroll region around the 500px table; it did not exercise live API loading.
  Screenshot-only UI review flagged the sole range heading as absent visually
  (it remains in the table's accessible name), rates as offscreen at 320px until
  horizontal scrolling, and active-game presence as color-encoded in this
  fixture. These presentation concerns are outside this refactor and were not
  changed; keyboard/focus and live-data states were not reviewed. Read Fowler
  *Refactoring* 2nd ed. chs. 2, 3, 6–9, 11; McConnell *Code Complete* ch. 7;
  Richards/Ford *Fundamentals of Software Architecture* ch. 3; Beizer
  *Software Testing Techniques* ch. 6; area-encounters and location-table-
  formatting contracts; Tidwell *Designing Interfaces* chs. 4–6, 9; and Krug
  *Don't Make Me Think* chs. 3, 10.

* **Progressive-discovery documentation:** Removed duplicated browser-presentation
  detail from the serving architecture and routed readers to the encounter model,
  location-formatting contract, and R-02. Corrected the model's Group C label
  behavior to match the renderer, fixed the README's table description, and
  removed an inaccurate “third line” claim from the Headbutt feature entry.
  Read OKF v0.2 §§10–11, McConnell *Code Complete* ch. 32, and Fowler
  *Refactoring* 2nd ed. ch. 2.

* **Headbutt tree sprites:** Added the original Bulbagarden Archives Johto and
  Kanto HGSS Headbutt-tree sprites to matching Headbutt Location cells; areas
  outside those two region values retain the text-only label. The asset downloader
  now retrieves and verifies both 20×22 thumbnails, and the manifest records
  their source URLs and checksums. A rendered-table test covers both variants
  and the no-variant fallback. Read Norman *The Design of Everyday Things*
  ch. 1 and Tidwell *Designing Interfaces* chs. 5 and 9; the Knowledge in the
  World, image consistency, and accurate table encoding informed the change.
* **Headbutt special-tree locations:** Atlas imports producer schema v11's
  nullable `special_tree_location` into `headbutt_encounter_areas`, serves it in
  area/page detail, and renders it below “Headbutt” in place of the Group C
  label. The text joins the Group C chart identity so differing cross-hack text
  never merges; ordering still follows the group code. Pre-v11 rows stay `null`.
  Updated R-02 AC-10, the Headbutt model partitions, the serving architecture,
  and the stale Headbutt exclusion in the `rom-data-extraction` skill. Read
  Wiegers and Beatty *Software Requirements* ch. 13, Richards/Ford
  *Fundamentals of Software Architecture* ch. 26, McConnell *Code Complete*
  ch. 8, Beizer *Software Testing Techniques* ch. 6, and Tidwell *Designing
  Interfaces* ch. 9.

* **Progressive-discovery documentation:** Corrected the system concept's stale
  exclusion of Headbutt encounters and schema-v8 reference; Atlas serves the
  producer's schema-v10 Headbutt records while the shipped guide remains a
  non-oracle. Added the service-identity task route to the bundle index.
  Audited the README, repository instructions, and OKF indexes against current
  concepts; kept setup and operational commands at their existing entry points.
  Read OKF v0.2 §§3, 5, 8 and *Code Complete* ch. 32; Fowler *Refactoring*
  chs. 2–3; Beizer *Software Testing Techniques* ch. 1; Richards/Ford

* **Clarify rendered section paths:** Qualified floor headings now display the
  floor label while preserving the producer heading path for identity and
  format lookup. Removed the non-informative `Layout` path component from
  visible encounter labels and missing-section feedback. Regression cases
  preserve distinct floor layouts. Read McConnell *Code Complete* ch. 7,
  Beizer *Software Testing Techniques* ch. 10 and Tidwell *Designing
  Interfaces* ch. 4.


* **Omit lone-room headings:** Suppressed the external room heading when a
  location has only one rendered floor/room group; multi-room floor headings
  remain. Regression coverage checks Dragon's Den and multiple floors. Frontend
  checks, build, OKF validation, and the full commit gate passed. The running
  Atlas surface showed Dragon's Den without the room heading and Bell Tower
  with all four floor headings. Debt/drift sweep found no recurring smell or
  record mismatch; no rule, suppression, or measured path changed. Read Krug
  *Don't Make Me Think* ch. 3 and Tidwell *Designing Interfaces* ch. 4.


* **Fowler top-three smell refactor:** Replaced positional Headbutt area and
  slot insertion tuples with named rows; added a served-facts comparison
  against the producer fixture; centralized chart identity/time-literal access;
  and derived encounter-table column spans from the hack and split-time lists.
  The chart ordering test passes, all 108 Bun tests pass, and the rendered
  encounter-table markup for Cerulean Cave, Azalea Town, and Bell Tower matched
  the pre-edit capture byte-for-byte. Rust fmt/clippy/workspace tests and the
  production build pass. The dedicated PostgreSQL lifecycle test passed; a
  temporary `rate_bp`→slot-index bind mutation failed specifically at the
  served-versus-producer facts assertion, then passed after restoration. Read
  Fowler *Refactoring* 2e chs. 4, 6, and 7; the serving architecture.

* **Independent floor encounter charts:** Each visible page-level or floor/range
  group now renders as its own accessible HTML table and horizontal-scroll
  region. Full ordinary and Headbutt chart facts, source states, and resolved
  formats govern grouping; consecutive verified equal floors retain actual
  coverage, including synthetic B1F–1F, without pooling member facts or rates.
  Frontend format, lint, typecheck, 107 Bun tests, production build, and OKF
  validation passed. Against the populated local Atlas database, Chromium
  rendered Bell Tower as four separate tables (2F–3F, 4F–6F, 7F–9F, 10F);
  each repeated headers and had a labeled scroll region. At 320px the document
  stayed 320px wide, tables remained 500px inside 296px scroll regions, all
  four regions were keyboard reachable, and browser errors/failed requests were
  empty. Reference-first work read Beizer *Software Testing Techniques* chs. 1
  and 10 and Tidwell *Designing Interfaces* chs. 4 and 9.
* **Floor headings outside tables:** Rendered each floor/range caption as a
  visible heading immediately before its table; floor labels no longer appear
  as table rows. Updated R-02 and the behavior/presentation contracts. All
  frontend gates, 107 Bun tests, build, and OKF validation passed. On the running
  local-data UI, Bell Tower kept four labeled floor tables; Burned Tower showed
  separate “Layout → 1F before rival battle” and “B1F” headings above their
  respective tables, with no internal floor-heading rows. At 320px document
  width stayed 320px, both tables retained 500px horizontal scrolling, and
  browser errors remained empty.
* **Commit-boundary debt sweep:** Reviewed the changed chart grouping/renderer
  and checked build instructions, artifact triggers, recorded decisions,
  performance budget, and suppressions against current practice; no drift or
  recurring smell found, so no new mechanism or deletion was warranted. Left
  the unrelated untracked `scripts/start-tailscale-site.sh` untouched.


## 2026-10-05

* **Top-three refactors:** Extracted encounter-rate cell rendering, introduced
  discriminated chart-only method identities, and centralized repeated SQLx
  failure logging/error mapping. Source method spelling, generated/source
  Headbutt key collision and aggregation, sorting, API payloads, and original
  SQL error messages remain unchanged. Two stable pre-edit API captures and
  frozen React markup for all 92 choices / 187 responses were replayed after
  the cutover. Live browser proof covered Cherrygrove Headbutt groups, Bell
  Tower floor ranges, Route 29 missing/unequal split cells, and Cerulean Cave
  equal and unequal split cells; at 320px, document width stayed 320px and
  keyboard End scrolled the focused table region. Header references resolved;
  browser errors were empty. Typed-identity domain review found no actionable
  defect. UI review found none in parent-captured screenshots/DOM; direct
  browser interaction was unavailable to the reviewer. The full pre-commit
  gate passed: 105 Bun tests, Rust fmt/clippy/tests, OKF validation and encoding
  attestation; the dedicated-database lifecycle test remained ignored. No
  wire/schema, producer data, transaction behavior, lint rule, or suppression
  changed.
  Read Fowler *Refactoring* 2e chs. 6, 7, 10; McConnell *Code Complete* ch. 7;
  Beizer *Software Testing Techniques* chs. 6, 10; Richards/Ford
  *Fundamentals of Software Architecture* ch. 3; Tidwell *Designing
  Interfaces* ch. 9; Norman *The Design of Everyday Things* ch. 3; and Krug
  *Don't Make Me Think* ch. 12.

* **Gate runs Bun tests:** Closed the gap recorded below: `scripts/verify.sh`
  (shared by `.githooks/pre-commit` and CI) and `bun run gate` now run
  `bun test`, so the frontend and script tests block a red commit. `AGENTS.md`
  and the definition of done list it in the TypeScript gate.
* **Smell-audit refactor sweep:** Acted on the top three findings of a
  Fowler bad-smell audit. Headbutt became a special case inside the method
  module (Repeated Switches), client wire ranges became one named table
  (Duplicated Code / Primitive Obsession), and zone columns became one
  parameter object (Data Clumps). Each change was test-first; one injected
  mutation per new test failed it. No rule, lint, or suppression changed.
  Deferred: a typed chart-method identity (waits for a second non-registry
  chart kind), single-sourcing client ranges from sgss-data (cross-repo,
  needs design review), and a shared `#[sqlx(flatten)]` zone row (needs SQL
  alias changes). Gap found: `scripts/verify.sh` and CI do not run
  `bun test`. Read Fowler *Refactoring* 2e chs. 3, 6, 7, and 10; McConnell
  *Code Complete* ch. 24.
* **Top-three refactor debt sweep:** Centralized Headbutt slot presence,
  dataset identity, and split-time policy; removed the duplicate inline
  Headbutt check, private area `DatasetId`, and page-local rate query. The
  behavioral boundaries now have presence/rendering/query tests, while raw UUID
  call rejection is enforced by the newtype. No additional rule or suppression
  was warranted. Drift audit: `AGENTS.md` matches the build and hook; triggered
  artifacts and recorded decisions were followed; the performance budget is
  unchanged; no suppression changed. Read Fowler *Refactoring* 2e chs. 3, 6–8;
  McConnell *Code Complete* ch. 7; Richards/Ford *Fundamentals of Software
  Architecture* ch. 3; Beizer *Software Testing Techniques* ch. 6.
* **Top-three refactor execution:** Captured two stable live API baselines and
  the frontend decoder output before editing. Named importer binds now fail
  before SQL execution when they differ from the header order; a deliberate
  same-typed `min_level`/`max_level` swap failed with the expected assertion,
  then passed after restoration. TypeScript and Rust share one zone summary.
  The canonical location catalog moved into `area::location` with its existing
  request scope and joined area-detail dependencies. Both retail datasets'
  API snapshots remained byte-identical, and live decoder output matched.
  The PostgreSQL importer/location lifecycle test, Rust checks, TypeScript
  checks, and final `.githooks/pre-commit` gate passed (`gate passed`). Added
  one documented `redundant_pub_crate` expectation for the crate-root module
  route. Read Fowler *Refactoring* 2nd ed. chs. 6, 7, 8, and 10.


* **Encounter chart refactor sweep:** Centralized Headbutt method-code creation
  and decoding, area slot assembly, and the chartable-slot predicate. Extracted
  chart preparation, time-row policy, category grouping, and table-head markup.
  The generator uses the exported frontend catalog schema, with a compile-time
  catalog assignment as the drift check. Removed duplicate predicate bodies
  and script-local schema types; added no lint rule or suppression. Compared
  every published area DOM after React-id normalization: 92/92 hashes matched,
  including 58 Headbutt pages; captured the Headbutt table surface. The offline
  catalog check, 61 Bun tests, production build, and full verification gate
  passed. Read Fowler *Refactoring* 2e chs. 6 and 8, McConnell *Code Complete*
  chs. 7 and 24, Beizer *Software Testing Techniques* ch. 10, and Tidwell
  *Designing Interfaces* ch. 9.

* **Documentation consistency:** Added task routes from the bundle index to
  location-formatting and performance concepts. Clarified that the area p95
  receipt and one-time page-detail observation use producer schema v9, while
  v10 and deployment performance are unverified; corrected R-02's evidence
  claim and documented that page detail has no repeatable benchmark command.
  Read OKF v0.2 §§4.2, 5, 6, 8–9, 11–12 and Fowler *Refactoring* chs. 2–3.
  No implementation behavior changed.

* **Bulbapedia Headbutt group formatting:** Moved Headbutt slots into the
  general encounter table and matched the pinned Johto Route 29 divider:
  centered “Headbutt” with “Group A/B/C” on a smaller line, using its `land`
  palette. Checked the cached page 9209/revision 4614002 wikitext and rendered
  HTML directly. Chromium fixture showed one unified table, source-shaped group
  markup, and `#A2E0A3`; all 60 tests, frontend gates, and OKF validation passed.
  Updated the behavior model and R-02. Removed the obsolete separate Headbutt
  tables/styles. No API, producer facts, measured paths, or suppressions changed.
  Drift review found no other project contract to correct.


* **Canonical-location consumer projection:** Added Atlas v9 persistence for
  producer page/section/area identities and provenance, then exposed explicit
  dataset-scoped location index and pinned page-detail routes. Exact zone tables
  remain independent; the raw area UI was retained at this implementation point
  because chamber evidence was absent. The producer's complete 143-article local
  source set was audited; both retail artifacts attested from the producer root
  (15,820 records, 48,926 provenance entries, zero standard-data fallbacks).
  Both retail artifacts imported into an isolated user-owned PostgreSQL cluster;
  live indexes returned 143 pages, 540 areas, and 135 slot-bearing zones per
  hack. Browser loaded the flat selector and rendered Mt. Silver Cave zone 122.
  Runtime exposed a missing `encounter_source` SELECT alias; fixed it and
  corrected the fixture regression's expected catalog counts. The PostgreSQL
  lifecycle regression passed. At that time canonical page p95 was unmeasured
  and grouped UI was gated; see the amended scope and proof in the 2026-10-04 entry.
  Read Richards/Ford ch. 21, McConnell ch. 5, Beizer ch. 10, and Pikus ch. 12;
  reviewed Mt. Silver Cave on Bulbapedia.

## 2026-10-04


* **Dataset-scoped request and decoder refactor:** Grouped dataset identity and
  hack validation on the server; client fetches preserve `DatasetIdentity`;
  page sections decode once; hack ordering and labels have one owner. The gate,
  56 Bun tests, build, decoder checks, and no-database validation routes passed.
  Populated-DB mismatch and UI flows were unavailable because local database
  URLs were unset. The sweep found no remaining copies of the three targeted
  rules; no new enforcement mechanism, suppression, schema, or measured-path
  change was needed. Read Fowler *Refactoring* 2nd ed. chs. 6, 8, and 11.
* **Progressive-discovery documentation:** Split revision-pinned location table
  formatting from the serving contract, linked it from the architecture index
  and README, and removed duplicated inventory detail. Removed duplicate
  API/browser model obligations and an obsolete snapshot count; documented exact
  page, raw-zone, and page-member pairing identities. Clarified scope-descriptor
  provenance and index summaries. No product behavior changed. Read OKF v0.2
  §§4.2, 5.1–5.2, 8–9, McConnell *Code Complete* ch. 32, and Fowler
  *Refactoring* 2nd ed. ch. 2.
* **Behavior-exact top-three refactors:** Consolidated repeated location SQL
  projections and row conversions, moved App's request/header/section logic to
  focused modules, and named the location membership checks. Compared 1,406
  real-data API responses byte-for-byte (raw bodies had zero differences) and
  all 89 location DOMs; normalized React `useId` tokens were the only rendered
  differences. The multi-floor Mt. Silver Cave page rendered in Chromium with
  no browser errors. The PostgreSQL lifecycle regression passed after its SQL
  composition check caught and fixed an extra aggregate parenthesis. The final
  `.githooks/pre-commit` gate passed; `bun test` passed 56 tests across 7 files.
  Reference-first work read Fowler *Refactoring* 2nd ed. chs. 6 and 8; reviewed
  the performance budget, serving architecture, workflow definition of done,
  and reference audit.


* **Top-three refactor sweep:** Moved the duplicate area/page-member projection
  into a compile-time SQL macro, central encounter-method facts into one
  TypeScript table, and paired index/detail requests into a dedicated module.
  Removed the superseded method maps and duplicated loading branches. Reviewed
  the SQL path: the domain reviewer found no blocking issue; the only note was
  a missing blank separator, now fixed. No suppression, schema, HTTP contract,
  transaction boundary, or method behavior changed.
  Pre-edit and post-edit comparisons matched byte-for-byte for 1,369 API
  responses and all 89 rendered locations from both real datasets. The ignored
  PostgreSQL lifecycle test, encoding attestation, production build, live
  screenshots of Mt. Silver Cave 1F plus sound/swarm rows, final gate and 38
  Bun tests passed.
  Reference-first work read Fowler *Refactoring* chs. 3, 6, 8, 10; McConnell
  *Code Complete* ch. 24; Beizer *Software Testing Techniques* chs. 1, 4;
  Tidwell *Designing Interfaces* chs. 5, 9; Norman *The Design of Everyday
  Things* ch. 1; and Krug *Don't Make Me Think* ch. 3.

* **Progressive-discovery docs:** Simplified the README to product scope,
  startup, import, and asset maintenance; made the OKF root index task-first;
  removed duplicated presentation details from R-02 in favor of the serving
  architecture; and aligned the requirement section heading across the
  validator policy, elicitation skill, and R-01. Read Wiegers/Beatty ch. 11,
  Richards/Ford ch. 21, McConnell ch. 32, Fowler ch. 3, and Beizer ch. 1.

* **Remove duplicate encounter headings:** User rejected the extra Normal,
  Sound and Swarm encounter header rows because source method dividers already
  distinguish those encounters. Removed the added rows, category header
  references and unused CSS; retained floor headings, ordering, source method
  dividers and explicit floor/method/species/column/time cell associations.
  Real-browser comparison across 89 locations/89 tables found no extra category
  headings, dangling header references, displayed encounter-cell differences
  or feedback differences. Bell Tower screenshot shows Special Pokémon and
  Swarm followed directly by the next floor's normal rows. Build and 42 Bun
  tests passed; browser errors/console are empty. Current display contract and
  changelog updated; no gameplay facts or API changed. References applied:
  Tidwell ch. 7, McConnell ch. 7, Beizer ch. 10 and Wiegers/Beatty ch. 13.

* **Unified location encounter table:** User supplied Celestial Tower as a
  layout example and requested floor sections within one table, with normal
  encounters separated from swarm/sound per floor. Class: **Requirements** —
  the preceding correction still emitted separate outer floor tables. The
  private section renderer now shares one header/footer and horizontal region
  per location, keeps each floor heading with its rows, and presents Normal,
  Sound and Swarm categories with original method labels/icons. Existing exact
  floor-range compression, member projections, feedback and slot shares remain.
  The table-wide time header covers any source-required or unequal/missing
  split-time cells; no API, dataset or persistence change. Final production
  browser sweep: 89 locations, 89 encounter tables, zero before/after displayed
  cell or feedback differences, broken eight-column grids, alerts or category
  order defects. Bell Tower retains 122 rows and 1F/Roof feedback; maximum
  table volume is Mt. Silver Cave's 148 rows. Desktop and final 320px screenshots
  show Sound/Swarm/next-floor separation; document width remains 320px and
  focused ArrowRight scrolls the named table region. Browser errors/console
  are empty. Build, 42 Bun tests and full shared gate passed; one dedicated-DB
  Rust lifecycle test remains ignored. UI review found no actionable defect
  from parent-supplied final screenshots/DOM; no independent browser access.
  Domain review found overlapping rowgroup header associations, category palette
  inheritance from the first floor and stale System Concept wording. Corrected
  all three: explicit per-cell header references, per-section palette inheritance
  and unified-table product wording. Rebuilt-browser sweep checks all 89 pages
  for missing/duplicate header IDs and wrong floor/category references: zero
  defects and unchanged facts/feedback. Upper mountainside's category bars
  match the snow palette `#DCEBEF`.
  Iteration cleanup removed repeated outer tables, redundant source-path
  headings, duplicate chart partitioning and obsolete independent-table
  contract wording. No temporary scripts, new suppressions, measured Rust
  paths or prompt-shaped artifact changes. References: Celestial Tower
  (layout only), Tidwell ch. 7, McConnell ch. 7, Beizer ch. 10 and
  Wiegers/Beatty ch. 13.

* **Shared-floor presentation correction:** User found Bell Tower's repeated
  floor tables and incorrect Cave label. Class: **Requirements** — the previous
  display contract required independent tables and omitted walking-location
  formatting. Extended the oracle beyond frame/colors/dividers to floor
  consolidation and source walking labels/icons. Verified numeric consecutive
  floors share only exact-equal paired display charts/states/formats; original
  source sections remain, rates and slots are never pooled. Guide-block scope
  stays unresolved without blocking verified floor names. Pinned Bell Tower
  page 3039/revision 4513125 supplies 2F–10F stairs presentation; actual SGSS
  differences require five tables: 2F–3F, 4F–5F, 6F, 7F–9F and 10F. Live rows
  are 22/22/22/28/28, first shares 35/30/30/20/20%, not multiplied by floor
  count. 5F/6F swarm Raticate/Rattata and 9F/10F levels remain separate.
  Desktop screenshot showed source stairs and actual floor labels; 320px width
  remained contained with focused ArrowRight scrolling. Tohjo Falls retained
  Cave and its cave icon; 1F/Roof retained both games' no-table messages. Build,
  42 Bun tests, catalog offline check and 15 ancillary PNG/493 palette asset
  checks passed; browser errors/console were empty. Final rebuilt-site sweep:
  89 locations, 131 tables, no broken eight-column grids or alert states.
  Union Cave's 1F/B1F/B2F retain Cave/cave.png: source floor-label narrowing
  prevents the tower fix changing real caves. Domain review found that boundary
  and a nondiscriminating nine-floor lookup loop; narrowed the override and
  deleted the padding test rather than re-pinning it. UI review found no defect
  in parent-supplied screenshots/DOM, with no independent browser access.
  Iteration sweep: retained the new floor equality boundary regressions and
  deleted redundant catalog checks; updated obsolete independent-floor display
  wording. No measured Rust path, producer schema, suppression or prompt-shaped
  artifact changed. Read Tidwell ch. 7, Beizer ch. 10, McConnell ch. 7 and
  Richards/Ford ch. 21.

* **Location-specific table formatting:** Audited all 143 cached articles;
  resolved 141 HGSS Catch tables on 101 pages and recorded 42 no-table articles.
  Generated section-aware, revision-matched table themes/time headers/divider
  colors and source order; no producer/API/database facts changed. Independent
  comparison with all 143 complete rendered crosswalk snapshots found zero
  theme/time-header differences across 141 source tables. Source reviewer found
  black fallback text incorrectly replacing volcano yellow and global method
  order incorrectly moving Mt. Silver 1F Special below water methods; fixed both
  and kept syntax/ordering regressions. Final live sweep checked 89 choices and
  135 tables: zero palette/header/divider-order/grid differences, maximum 52
  body rows. Desktop was 1280×900; settled Route 28 icons/sprites loaded; 320px
  Cerulean Cave stayed 320px wide and focused ArrowRight scrolled horizontally.
  Four vanilla no-time tables retain time headers for unequal hack shares.
  Safari Zone remains page-level: uses its land infobox, not a guessed subarea.
  UI reviewer inspected parent screenshots/DOM, not an independent browser;
  its initial blank-icon capture was resolved by settled-image proof.
  Build, 35 Bun tests, offline derivation check and the full shared gate passed;
  one Rust database lifecycle test remains explicitly ignored without its
  dedicated test database. No browser console/errors; owned proof tab closed.
  No third-party script dependencies. Read Tidwell ch. 7, Norman ch. 1,
  McConnell ch. 7 and
  Beizer ch. 10; source reviewer read Wiegers/Beatty ch. 13 and Beizer chs. 6, 9;
  UI reviewer read Krug chs. 3, 6, 12 and Tidwell chs. 7, 9.
  Iteration drift sweep: removed unused template-argument bookkeeping and the
  global table-theme assumption; kept template syntax in a tested helper and
  catalog drift detectable by offline `--check`. Producer ownership, measured
  API/encoding paths, suppressions and prompt-shaped artifacts are unchanged.

* **Caption-free encounter tables:** Removed descriptive zone/game-version
  captions at the user's request, plus their unused CSS. Place/section headings,
  encounter facts and nonvisual table/scroll-region labels remain. Built the
  frontend and verified the live cave's 3F surface: six section headings, seven
  tables, zero captions and no rejected descriptive text. Applied previously
  read Tidwell ch. 7, Norman ch. 1 and Krug ch. 12.

* **Verified canonical grouped navigation:** User explicitly authorized grouped
  pages using current verified titles/headings without waiting for the missing
  Expert Belt/Moltres chamber bindings. Replaced raw-area browser composition
  with canonical choices and independent page/section/member tables; retained
  unresolved/non-applicable slot-bearing ROM-name/Zone-ID fallbacks. Removed
  obsolete browser area-list helpers and hidden-caption CSS. Retry refreshes
  publication/indexes/details together; keyed state suppresses stale responses
  before effects run. No producer mapping, table fact, or migration changed.
  Browser proved one cave choice, six sections, seven independent charts, Summit
  no-table, Mt. Silver page-level member, raw Lake of Rage zone 88, keyboard
  scrolling and no page overflow at 320px. Offline failures/Retry and delayed old
  page responses were sensitized. Isolated browser interception exercised empty
  and unresolved sources, missing counterparts, equal present zeros, and corrupt
  reverse section membership. Domain review exposed the missing reverse check;
  two regressions failed before the fix and passed afterward. All 25 projection
  and chart tests passed. Read-only comparison matched all 66 eligible pages per
  hack (82 members, 3,559 slot tuples); cave area/table/species/section provenance
  also matched source. Local HTTP/full-JSON p95: cave 42.20 ms, zone 122 8.48 ms
  (10 warmups, 200 samples, development binary, 150 ms threshold).
  Independent browser-enabled UI review passed desktop and 320px canonical/raw
  navigation, captions, links, artwork, keyboard reachability and table scrolling.
  Its review tab was closed; missing chamber labels were explicitly excluded.
  Read Wiegers/Beatty *Software Requirements* ch. 7, Richards/Ford
  *Fundamentals of Software Architecture* ch. 21, McConnell *Code Complete*
  ch. 5, Beizer *Software Testing Techniques* ch. 10, Tidwell *Designing
  Interfaces* ch. 7, Norman *The Design of Everyday Things* ch. 1, and Krug
  *Don't Make Me Think* ch. 12. The feature cutover removed its obsolete helpers;
  iteration drift audit found no new suppressions or producer-ownership changes.

* **Priority refactor cutover:** Extracted the encounter row as a private
  `EncounterChartRow`, centralized decimal-u64 revision validation, and made
  executable `scripts/verify.sh` the single ordered owner for local-hook and CI
  checks. Production Kanto Route 28 DOM facts and screenshots matched before and
  after at desktop and 320px; the built-App interception matrix passed equal,
  zero, each missing/unequal time, all-day, unknown-time, form, and disjoint-level
  cases. The revision boundary probe accepted exact string endpoints and rejected
  malformed/out-of-range values with unchanged diagnostics. Hook and runner
  passed executable/root/order/fail-fast probes at all eight check positions.
  Full local gate, 25 encounter/location projection tests, and production build
  passed. Reviewer found no supported extraction defect from supplied evidence,
  but could not independently access a browser. Read Fowler *Refactoring* chs. 3,
  6, 7, 10, 11; McConnell *Code Complete* chs. 7, 24; Beizer *Software Testing
  Techniques* chs. 6, 10; Norman ch. 1; and Tidwell ch. 11. No producer facts,
  migrations, measured hot paths, or suppressions changed.

* **Published producer room identities:** The producer's v9 crosswalk maps 395
  of the 451 formerly unresolved zones; 484 of 540 are now mapped overall (252
  section-level, 232 article-level), with 56 unresolved. Re-extracted both V1.05
  images and attested each dataset at 15,950 records, 49,380 provenance entries,
  and zero standard-data fallbacks. Imported both into a new isolated PostgreSQL
  cluster; the populated smoke database was untouched. Each live index returned
  143 pages, 540 areas, 484 mapped areas, and 214 sections. The running site
  exposed 89 page choices; Bell Tower rendered 11 exact section paths, and Ruins
  of Alph rendered 16 headings with five independent encounter tables. At 320px
  the document remained 320px wide and tables scrolled in focusable regions;
  browser console and page errors were empty. Existing UI consumes producer
  headings directly; no API, schema, or UI-code change was needed. Read Tidwell
  *Designing Interfaces* chs. 2, 3, 7; Norman *The Design of Everyday Things*
  ch. 1; and Krug *Don't Make Me Think* ch. 6. Producer crosswalk commit
  `ea261a0`; its current room-identity receipt is at `092268a`.

## 2026-10-03

* **Documentation refactor:** Corrected the product and R-02 descriptions to
  match automatic publication and the single flat Area selector. Kept HTTP and
  persistence details in the architecture; clarified producer ownership,
  removed stale map-UI/schema-v4 claims, and marked schema-v4 timing historical.
  Read OKF v0.2 §§5.1, 6, 8; Wiegers/Beatty *Software Requirements* chs. 10–11;
  Richards/Ford *Fundamentals of Software Architecture* ch. 21; McConnell
  *Code Complete* ch. 32; Fowler *Refactoring* chs. 2, 4; Beizer *Software
  Testing Techniques* chs. 1, 13. `bun run validate:okf` passed.

* **Published encounter navigation:** Replaced version dropdowns with automatic
  server-publication identities and retained only areas with slots in either
  published hack. One native Area control remains, with plain visible versions
  and selected-region heading context. A forward pointer migration and importer
  transaction define publication without deleting histories or guessing recency.
  Requested presence metadata uses SQL slot existence; published zero counts,
  table markers alone do not. Retained choices preserve all matching owners.
  Both real 540-area API projections match raw producer documents; the complete
  retained union has 135 identities (72 Johto/54 Kanto/9 Postgame).
  Independent domain review matched all 1,080 SQL/API/source identities and
  found no correctness findings. UI review verified the single control,
  exact union, keyboard/focus/scrolling, sprites/rates, desktop/320px containment,
  and rechecked resolved visible-version/region context findings.
  Isolated synthetic imports proved pointer switching/history preservation and
  a late write failure's complete rollback; migration smoke rejected ambiguous
  backfill. Actual SQL/API/UI proved absent/empty/zero-slot distinctions.
  Supplemental interception proved no publication/choices, null/empty
  counterparts, duplicate rejection, identity/list retry, and stale-area exclusion.
  Updated R-02, model, architecture, interface budget, ownership, foreclosures,
  product concept, README, and changelog. Read Wiegers/Beatty ch. 28, McConnell
  ch. 5, Beizer ch. 10, Richards/Ford ch. 21, Tidwell ch. 7, Norman ch. 1,
  and Krug ch. 12. Cutover sweep removed the selection state/effect, version
  controls, and obsolete selection alias; aligned a stale API comment and
  current contracts. No recurring mechanism was needed; no prompt-shaped
  artifacts, suppressions, producer facts, or measured detail path changed.
  Full commit gate and production build passed: Rust format/clippy/tests,
  frontend checks, OKF54, and encoding attestation. Final compiled cutover
  smoke reconfirmed 135 choices, visible publication/region context, 320px
  containment, and unchanged equal-rate facts. Temporary fixture files and
  browser/tool resources were released; the separate smoke API was stopped.
* **Equal split-time rate cells:** Added a rendering-only exact-integer equality
  decision to `EncounterCharts`: three present, equal Morning/Day/Night shares
  display once in a white `colspan=3` cell with explicit accessible time names.
  Equal zero merges; absent/differing times do not. Existing per-hack projection,
  level partitions, provenance, all/unknown families, and navigation stay intact.
  R-02 and the pre-implementation model record the decision table and obligations.
  Real Route 28 Rapidash matched both APIs' independent 1000-bp/time, level-64
  facts; Ponyta remained split. Supplemental synthetic browser cases exercised
  zero, each missing/differing time, and all/unknown preservation. Domain review
  independently verified Route 28/29 facts and resolved an optional-prefix
  tooltip defect on the final bundle. Desktop/320px screenshots and frontend
  checks/build passed. Read Wiegers/Beatty ch. 28, McConnell ch. 5, Beizer ch. 10,
  Tidwell ch. 7, Norman ch. 1, and Krug ch. 12, plus the requested Mt. Silver
  reference. No source acquisition, extraction, schema, or performance change.
  Final UI review found no defects in equal/unequal real rows, accessible time
  labels, header alignment, focus, or 320px keyboard scrolling. Scope sweep
  reused existing styling without new abstractions or obsolete artifacts;
  no prompt-shaped files, measured paths, or suppressions changed.
* **Unified area selection:** Removed the Region control and its selection state,
  request-key component, and TypeScript area-client filter argument. One flat
  selector now lists all published Johto/Kanto/Postgame areas. Exact area
  identity and duplicate-name labels remain; the backend's optional region
  filter remains available to other consumers. Current R-02, model, architecture,
  product concept, README, and changelog agree with this user-requested cutover.
  Browser proof matched all 540 selector keys with both unfiltered API lists
  (330 Johto, 197 Kanto, 13 Postgame); selected each region without a region
  control, verified 320px layout, and exercised the updated empty-list state.
  Frontend checks and production build passed. Reference-first work read
  Wiegers/Beatty ch. 28, McConnell ch. 5, Beizer ch. 10, Richards/Ford ch. 21,
  Tidwell ch. 7, Norman ch. 1, and Krug chs. 6 and 12. Scope sweep removed
  obsolete region-control code and aligned current contracts; no measured Rust
  path, suppressions, or prompt-shaped artifacts changed.
  Independent live UI review found no defects in the flat list, selection across
  regions, keyboard navigation/focus, or 320px layout; reviewed screenshots and
  closed its private tab. Knowledge validation passed for all 54 files.
* **Workflow update:** Required each agent to classify assigned work against the reference audit and read applicable source chapters before substantive work; documented source selection, delegation, and inaccessible-reference handling in [Reference-First Work](workflow/reference-reading.md).
* **Gate repair — Integration / interfaces:** Producer commit `77236e0` replaced standalone rejection datasets with `.case.json` recipes, leaving Atlas's test includes stale. Importer checks now create accurate negative datasets with the producer's checked materializer; all three regressions and the producer fixture CLI passed. The complete commit gate passed without suppressions or baseline changes; see the [changelog](../../CHANGELOG.md).
* **Documentation refactor:** Added task-oriented entry routes to the OKF bundle, reduced duplicate README/index descriptions, and aligned the ingestion architecture's route inventory with the health, version, and readiness handlers. `bun run validate:okf` passed for all 54 bundle files.
* **Bulbagarden encounter charts:** Added method/time-family tables with source-slot disclosure, exact canonical icon acquisition, and the forward method-constraint migration. Both producer schema-8.0.0 Sacred Gold/Storm Silver v1.05 datasets were re-extracted, attested, and imported into an isolated cluster. Route 29 zone 33 was compared against source JSON through API and browser with no mismatches; mobile, overlay, retry, empty/unpublished, sprite-failure, and stale-area behavior were exercised. Details and dataset checksums are in the [changelog](../../CHANGELOG.md).
* **Encounter-only wiki presentation:** The player-facing request supersedes visible source/service panels, without changing API provenance or operational endpoints. Downloaded Route 31 HTML/wikitext/CSS and original art into an organized local cache; matched the table presentation and added documented local method/time assets and decorative Gen IV palettes. Independent raw producer-to-DOM comparison passed 218 exact fact cells across four areas in both hacks. See the [changelog](../../CHANGELOG.md). Reference-first work read McConnell *Code Complete* ch. 5, Beizer *Software Testing Techniques* ch. 10, Tidwell *Designing Interfaces* ch. 7, Norman *The Design of Everyday Things* ch. 1, Krug *Don't Make Me Think* chs. 6 and 12, Richards/Ford *Fundamentals of Software Architecture* ch. 21, and Wiegers/Beatty *Software Requirements* ch. 28.
* **Presentation verification and sweep:** `bun run gate`, six projection tests, the offline 14-PNG/493-palette check, and the production build passed. Live UI review verified both hacks and the largest table, exact reference style measurements, 320px keyboard scrolling, doubled text, and light colors under dark emulation. Domain findings were corrected with accessible share/overlay descriptions and own-key method lookups; the prototype-name ordering regression failed before and passed afterward. Supplemental unknown/form/zero/gap/image-failure and recovery cases rendered correctly. Removed obsolete service clients and aligned current requirements/models with the encounter-only request. Sweep retained applicable workflow triggers, unchanged API/performance boundaries, and unchanged suppression policy; no prompt-shaped artifact or measured Rust path changed.
* **Paired Sacred Gold/Storm Silver encounter tables:** The current request
  supersedes selected-hack-only display and hack-first navigation. Current
  requirements, state model, serving architecture, system concept, README, and
  changelog now reflect the implemented two-dataset flow. Independent raw-to-DOM
  proof covered 1,244 fact cells across 20 areas, including all 14 differing
  hack tables. Browser checks exercised per-hack absence, list/detail retries,
  id/name/region collisions, returned metadata, paired loading, late area and
  dataset responses, explicit dataset labels, and unchanged local artwork.
  Full integration gate, ten projection tests, and production build passed.
  Live UI review's color-only/contrast findings were corrected and rechecked;
  no visible legend is an intentional user requirement. Domain review corrected
  source-display and schema-oracle wording and confirmed no outstanding findings.
  The display-only combined projection does not mislabel one hack's originals
  as shared source evidence; the scoped API retains them. Sweep removed obsolete
  single-hack navigation/local splitting and restored accidentally omitted prior
  log entries. Existing API, performance boundaries, suppression policy, and
  workflow triggers remain applicable; no prompt-shaped artifact changed.
  Reference-first work read Wiegers/Beatty *Software Requirements* ch. 28,
  McConnell *Code Complete* ch. 5, Beizer *Software Testing Techniques* ch. 10,
  Richards/Ford *Fundamentals of Software Architecture* ch. 21, Tidwell
  *Designing Interfaces* ch. 7, Norman *The Design of Everyday Things* ch. 1,
  and Krug *Don't Make Me Think* chs. 6 and 12.

## 2026-09-24

* **R-02 v4 runtime proof:** Complete v4 retail artifacts were regenerated and attested against producer revision `78072ffa13befceaa33db398ea54c5eac369ffa9`, imported/re-imported, and compared from producer JSON through PostgreSQL, HTTP, and Chromium. Malformed, genuine-v3, invalid-provenance, unprojected-v4, and forced-publication failures left the projected-state fingerprint unchanged. Browser checks cover delayed stale responses, empty tables, zero shares, retries, keyboard focus, and 320px overflow. Local v4 p95: 1.91 ms; producer distribution/revision remains a clean-runner prerequisite. Evidence is in the [R-02 changelog](../../CHANGELOG.md) and [area API attestation](computations/bench-area-api-attestation.md).
* **Documentation refactor:** Reorganized bundle indexes for progressive discovery, corrected the system concept to describe the shipped area/encounter browser rather than the planned map and unimplemented data families, aligned the reference audit count, and removed stale Phase 0 framing from current entry points.
* **Producer provenance limitation:** Domain review verified two semantic-origin mismatches in both retail v4 artifacts; schema conformance checks provenance coverage but not source-span truth. Atlas does not invent or rewrite origins. The affected area-region and unprojected item-acquisition families, concrete ROM spans, and producer-owned remediation boundary are recorded in the [ingestion architecture](architecture/dataset-ingestion-and-area-serving.md) and [R-02 changelog](../../CHANGELOG.md).
* **Historical v3 R-02 checkpoint**: This first implementation was exercised
  against schema-v3 JSON before the producer moved to v4. Its repeat-import,
  failed-validation, rollback, API, browser, and 5.27 ms p95 results are
  historical v3 evidence, not proof of the current v4 boundary. The two producer
  `places` receipts reported document disagreements; Atlas kept ROM-derived
  values and made no guide-agreement claim.

* **Requirement recorded before implementation**: R-02 defines the area/encounter consumer boundary, producer-attested import, dataset-scoped persistence, HTTP errors and query intent, accessible browser states, provenance checks, repeat-import behavior, and measured detail-query budget. Added its lifecycle/domain/state model and the PostgreSQL/API architecture decision; all remain `draft`. No implementation or retail dataset counts are asserted by this entry.

## 2026-09-22

* **Bugfix**: `gate` was red on GitHub after the first push. `scripts/okf-validate.ts` resolved a `file://` resource against the local filesystem, and fourteen citations in the Reference Audit, System Concept, Bundle Policy, and Performance Budget named absolute paths present only on the authoring workstation. The check therefore asserted facts about one machine: green locally, fourteen `resource does not resolve` violations on the runner. Reproduced from the committed tree by making those paths absent, yielding the runner's exact violations. Classed Architecture/environment — the rule assumed a machine, so the mistake could not be diagnosed at the point of authorship. Resource classification now rejects `file://` and uses portable external URLs, bundle paths, relative paths, or explicit scope descriptors; validation passes in CI.
* **Bugfix**: The first commit did not appear in `/api/version` — the endpoint still reported the `"unknown"` sentinel after `ab89a47` existed. Root cause: `crates/domain/build.rs` declared the resolved ref (`../../.git/refs/heads/main`) as a cargo input only when that file already existed. On an unborn branch it does not exist, so cargo never learned of any input covering the first commit and never re-ran the build script; the recorded value stayed stale. Classed Data. The ref is now declared unconditionally, including while absent. Verified: the built binary reports `ab89a4748cf8a508e016cb074c85554969824ef5`, equal to `git rev-parse HEAD`. No unit test is kept — the behaviour lives in a cargo build-script interaction that `cargo test` cannot exercise; the regression guard is the build-identity row in `AGENTS.md`.
* **Creation**: Established the knowledge bundle and its [System Concept](system-concept.md).
* **Creation**: Recorded the [Reference Audit](audits/reference-audit.md) covering seven reference corpora and the commit contract.
* **Creation**: Recorded the [Workflow Decision](decisions/) set resolving every conflict in the register.
* **R-01**: Implemented the [service identity endpoint](requirements/r01-version-endpoint.md) from its [model](models/version-endpoint.md). `GET /api/version` now answers `{version, commit}`: `crates/domain/build.rs` records the build-time git commit, and `Commit::decode` echoes an accepted 40-character lowercase hexadecimal value unchanged or reports the `"unknown"` sentinel for the whole complement of the accepted domain — absent, empty, 39 characters, 41 characters, mixed case, non-hex. The decision-table rows and the exact key set are pinned by unit tests in `crates/domain`, the 200 and the payload shape by a router test in `crates/api`, and the commit is rendered by the status panel in `src/App.tsx`. Both mutations tried against `decode` (a wrong length constant, a dropped alphabet clause) failed the rows that defend them, so every row is sensitized.
* **Pruned**: Deleted `current_reports_the_manifest_version`, which asserted that `VersionInfo::current` copied `VERSION` into a field — a shape assertion that passed by construction. The payload contract it nominally defended is re-pinned by the key-set, value-type, and interior-point cases, which can fail.
* **Entitlement**: The new public API (`Commit`, `UNKNOWN_COMMIT`) records both factors. Likelihood of being a bottleneck: none — the endpoint does no I/O and is on no hot path. Blast radius: the browser client ships in the same deploy, so a change is a coordinated release rather than a compatibility window.
* **Fixed**: The observation above is resolved rather than left standing. `DEFAULT_STATIC_DIR` in `crates/api` now names `dist/`, where `vite build` actually writes, and the `AGENTS.md` layout row matches. Verified on the real surface: `GET /` answers 200 with `text/html` under the shipped configuration, where it previously answered 404. Classed Integration/interface; the defect was in the initial project setup, not in R-01.
* **Update**: Tightened `scripts/okf-validate.ts` to require a `resource` on every `sources` entry, per OKF §5.1. The Reference Audit now records seven reference corpora plus the commit-contract source.
* **Update**: Corrected two enforcement claims in the [Reference Audit](audits/reference-audit.md) that named mechanisms this project does not yet have. The layer-boundary fitness function is now `OMITTED` with a reason — no layer boundary has been drawn yet, so the check would pass vacuously — and the static-analysis row now cites `Cargo.toml [workspace.lints]` rather than the harness settings file.
* **Update**: Compressed the prompt-shaped artifacts (this file's siblings: `AGENTS.md`, the skills, the agent definitions, the commands) with `omp compress`. 9,474 to 8,326 tokens, 12.1% smaller; the only dropped text was connective prose, no identifier, path, threshold, or obligation.
* **Observation**: Project-scoped artifacts are discovered relative to the session's working directory. A session started one level above the repository runs without `.omp/agents`, `.omp/skills`, `.omp/rules`, and `.omp/config.yml` — the first attempt to dispatch `domain-reviewer` failed preflight for exactly this reason. Recorded as a session-hygiene rule in `AGENTS.md`.
