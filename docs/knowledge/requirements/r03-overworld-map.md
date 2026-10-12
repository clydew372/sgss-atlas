---
type: Requirement
title: R-03 Overworld Map
description: A coordinated Johto and Kanto map and selected-area encounter browser with explicit time filtering and all-times comparison, without marking interiors, items, or trainers.
tags: [requirement, map, ui, accessibility]
status: draft
generated: { by: oh-my-pi/openai-codex-gpt-6-luna, at: 2026-10-12T00:00:00Z }
sources:
  - id: user-request
    resource: "scope: overworld map request in the 2026-10-07 Atlas development session; no durable source artifact"
    title: Interactive overworld map, overworld regions only, no item or trainer sprites
    author: human:clydew372
  - id: map-source
    resource: ../decisions/d21-rendered-overworld-vs-bulbapedia-maps.md
    title: Rendered overworld map vs Bulbapedia map images
  - id: map-architecture
    resource: ../architecture/overworld-map.md
    title: Offline map artifacts and browser selection contract
  - id: asset-runbook
    resource: ../workflow/overworld-map-assets.md
    title: Map asset rebuild and manifest validation
  - id: interaction-reference
    resource: "scope: local reference checkout at /home/clydew372/projects/refs/pkmnmap4/public/main.js and functions.js"
    title: pkmnmap4 selected-region encounter panel and shared mapTime
  - id: design-references
    resource: "scope: workstation design corpus at /mnt/data12/library/books/design"
    title: Tidwell chapters 4, 5 and 9; Norman chapter 3; Krug chapters 3 and 6
  - id: full-window-request
    resource: "scope: human request in the 2026-10-12 Atlas session; no durable source artifact"
    title: Full-window interactive map styled like the local pkmnmap4 reference
  - id: playful-map-request
    resource: "scope: human request in the 2026-10-12 Atlas session; no durable source artifact"
    title: A more playful interactive map with game-like font and windows, grounded in design references
  - id: minimal-ui-request
    resource: "scope: human request in the 2026-10-12 Atlas session; no durable source artifact"
    title: Minimalistic UI with the absolute minimum visible text
  - id: region-outline-request
    resource: "scope: human request in the 2026-10-12 Atlas session; no durable source artifact"
    title: White dotted selected-region outlines, borderless unselected regions, single shapes and aligned borders
  - id: crisp-render-request
    resource: "scope: human request in the 2026-10-12 Atlas session; no durable source artifact"
    title: Crisp close-up overworld images without huge distant-view images
---

# Requirement

The browser MUST provide one pan-and-zoom map of Johto and Kanto rendered from
game map data per [d21](../decisions/d21-rendered-overworld-vs-bulbapedia-maps.md).
Its artifact MUST contain regions only for non-placeholder matrix-0 zones whose
map type is town or road; interiors, caves, gates, and separate-matrix areas
MUST NOT be regions. The map MUST NOT add item, trainer, NPC, or entrance markers.

A displayed region MUST use the served location index for its label and
selection target, never a label or encounter fact invented by the map. For a
region with an eligible Area-selector choice, activating it MUST select that
same choice and update the existing encounter view. A region without a choice
MUST report that no wild encounters are published and MUST leave the current
selection unchanged. Choosing an Area-selector option MUST mark matching
choice-bearing regions and bring them into view when the selection changes.
The map MUST show regions only after the location index is ready; an artifact
region with no corresponding indexed area has no available label or target and
is not drawn.

The map MUST occupy the full browser viewport, with compact floating controls
and a dismissible selected-area encounter panel. The panel overlays the right
side on wide desktops and stacks above the map legend/status on narrow screens;
its tables scroll locally rather than enlarging the page. Activating an eligible
map region or choosing an Area MUST open that area's detail. Closing a panel
MUST retain selection, time view and map position, and provide a way to reopen it.
The conventional Area selector MUST retain access to interiors and other
locations not represented on the overworld. The labelled **Areas** disclosure
MUST expose Morning, Day, Night, and All times as peers, initially Day; the
active time MUST remain visible in its closed button.
Selecting a period MUST update the selected area's published split-time rows
and their levels, shares, and hack labels without a new request or map reset.
All-day methods remain visible; unknown source time literals remain explicitly
qualified rather than interpreted as a period. All times restores the
complete existing three-period tables. The chosen view MUST survive area
changes and retries and MUST be named above the detail content.

This is a presentation filter, not an encounter-model or game-clock change.
It MUST NOT recolor map tiles, change region eligibility, infer in-game
unavailability, pool rates, or regroup floors using a partial time projection.

The map's supporting windows MUST use minimal, single-border panels without
decorative emblems, bevels, repeated section titles or gesture instructions.
Retro typography MAY remain on site identity only; controls, status, headings and
data MUST retain readable system type. A **Locate** action MUST frame
all matching visible region rings without changing area, encounter time, detail
visibility or fetching data. It MUST be disabled when the selection has no
visible region. Region datatips MUST identify the location and distinguish
opening published encounters from an area without published encounters.
Motion MUST be interaction-triggered and respect reduced-motion preferences.
On short screens or with enlarged text, chrome MUST remain reachable through
bounded local scrolling without overlapping controls; the map canvas and outer
document MUST retain viewport bounds.

Selected regions MUST use the pkmnmap4 reference's white 2 px dotted outline
(`dashArray: "3"`) without fill. Unselected regions MUST have no visible outline,
including on pointer hover; hover/focus datatips retain their label and action.
Keyboard focus MUST remain visibly distinguishable from selection. Connected
cells of an area MUST form one outer shape regardless of ground-height changes,
without filling holes or bridging disconnected source cells. Adjacent regions
MUST reuse identical projected shared corners and edges. These are presentation
boundaries, not newly extracted terrain facts; cell membership, measured ground
heights, eligibility and ROM provenance MUST remain unchanged.

Close-up tiles MUST preserve the renderer's native pixel values without spatial
reconstruction or lossy native encoding. Distant views MUST use reduced-resolution
256×256 pyramid tiles, not the full composite. Zoom beyond native resolution
enlarges pixels and invents no detail. The current sampling and encoding contract
is documented in [map architecture](../architecture/overworld-map.md#crisp-raster-and-zoom-levels).

This is for players exploring places and checking wild Pokémon, not a game
simulation. Original ROM fonts/window assets, sound, decorative event markers,
tile recoloring, persistent progress and new data/API contracts are out of scope.
No new performance claim applies: selection framing uses existing geometry.

# Oracle

Use distinct evidence for the offline artifact and browser behavior:

- The builder records each emitted cell's matrix zone-byte offset and reports
  every excluded matrix-0 zone with its reason. Compare the region inventory
  with those records and the source ROM. See the
  [asset maintenance runbook](../workflow/overworld-map-assets.md) for the
  extraction boundary and limits.
- `bun run scripts/check-overworld-assets.ts` compares committed map files with
  `public/overworld/manifest.json` and checks the manifest's regions-file hash
  and byte count. It does not validate the ROM facts or browser behavior.
- Observe the running browser against its served location index for selection,
  status, keyboard, pan/zoom, and responsive behavior. Region target unit cases
  supplement but do not replace that surface observation.

# Acceptance

| ID | Observable obligation | Evidence |
| --- | --- | --- |
| AC-1 | The generated region artifact contains exactly the eligible non-placeholder matrix-0 town/road zones, and every excluded matrix-0 zone is reported with its reason. | Builder extraction report; `src/overworld/regions.json` zone provenance checked against the source ROM. |
| AC-2 | The base map has no seams, chunk boundaries, or baked-in event sprites; committed tiles and region geometry match their manifest entries. | Inspect generated overview and region overlay; `bun run scripts/check-overworld-assets.ts`. |
| AC-3 | Activating a choice-bearing region selects the same eligible page or raw-zone choice as the Area selector; a region without a choice reports no published wild encounters and does not change the selection. | Running browser with served location index; target cases in `src/locationPages.test.ts`. |
| AC-4 | Changing the Area selector marks and frames its matching choice-bearing regions; an indexed area absent from the map is reported as not an overworld region rather than assigned invented map data. | Running browser with served location index. |
| AC-5 | Regions are keyboard-operable with visible focus, accessible names and pressed state. Selection uses a white dotted outline rather than color alone; datatips and accessible labels explicitly distinguish opening published encounters from no published encounters. Unselected regions have no outline on hover. A skip link bypasses the map. | Running browser keyboard, pointer and screen-reader-name inspection against pkmnmap4's `main.js` lines 162–185. |
| AC-6 | Users can pan, zoom, and reset to the whole map; it remains usable at 320 px width and on touch without hover. | Running browser at 320 px and desktop widths; touch activation without hover. |
| AC-7 | The map's bounds match the browser viewport, with no page-level horizontal overflow at desktop and 320 px. Floating Area/time controls and a dismissible detail panel retain non-overworld selection, local table scrolling, visible selection/time/legend and keyboard opening/closing; selecting an eligible area opens its detail without remounting the map. | Running browser at desktop and 320 px; route/cave/tower selection, time changes, panel toggles, Escape and skip-target focus. |
| AC-8 | A labelled keyboard-operable selector starts at Day; Morning/Night immediately update the detail, All times restores three-period comparison, and an area change or retry retains the chosen view without resetting the map or fetching for a time-only change. | Running browser: Day → Morning → Night → area change → All times; inspect active choice, detail period, viewport and requests. |
| AC-9 | A selected period displays exact published levels, shares and hack labels, excluding nonselected-only rows but retaining published zero and all-day rows; unknown time literals remain qualified, and no matching rows gives publication-scoped feedback. Floor grouping and missing/empty/source states remain based on the complete source. | Compare scoped API values with the browser; paired-hack, level-change, zero, unknown-time and filtered-empty renderer regressions derived from the [area encounter model](../models/area-encounters.md). |
| AC-10 | Minimal single-border panels retain native labelled controls and system-font tables/status; site, selection, time, zoom and legend remain available without overlapping controls, using local scrolling when short screens or enlarged text cannot fit the chrome. | Running browser typography, focus, contrast and hierarchy inspection at desktop, 320 px and enlarged text. |
| AC-11 | Whole map → Locate frames every selected ring without changing selection/time/detail or fetching; interior/loading/empty/failed selections disable Locate. | Running browser transition checks against the served location index and network log. |
| AC-12 | Hover/focus datatips identify a region and its available action; touch/Enter/Space still selects or reports no publication; new visual feedback has no autonomous animation and reduced motion disables animated framing. | Running browser pointer, keyboard, touch and reduced-motion inspection. |
| AC-13 | Closed browse controls show only site identity and an Areas button with active time; opening them reveals labelled area/time controls and publication versions without a repeated title. Detail shows the selected location and time once above its tables. Map chrome omits gesture prose and duplicate detail actions; its legend and publication/rate qualifiers remain concise and explicit. Map credits remain reachable in an info disclosure without overlapping controls. | Real-data desktop and 320 px screenshots; keyboard browse/detail/credit transitions and published, off-map, loading, empty and failed status inspection. |
| AC-14 | Each connected region has one outer ring across height changes, preserving concavities, holes and separate components; every shared border uses exactly identical projected coordinates. Regeneration preserves cell membership, groundY, source provenance and tile bytes. | Geometry boundary regressions; actual-artifact regeneration comparison; manifest checker; running browser selection of a previously split region. |
| AC-15 | Native tiles preserve exact rendered pixel values, including image-edge padding; close-ups through 400% retain sharp texture boundaries without tile seams. Whole-map and narrow views use reduced-resolution 256×256 tiles, never the full composite. | Native encoding boundary regression; generated manifest and image dimensions; running-browser close-up screenshots and tile requests at desktop and 320 px. |

The [area encounter model](../models/area-encounters.md#browser-state-graph)
and [map presentation architecture](../architecture/overworld-map.md) derive
the preserved state and layout obligations. The minimal-text change is
presentation-only: no new data, map assets, API, gameplay or performance claim.
