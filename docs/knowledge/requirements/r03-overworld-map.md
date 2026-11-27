---
type: Requirement
title: R-03 Overworld Map
description: A coordinated Johto and Kanto map and selected-area encounter browser with explicit time filtering and all-times comparison, without marking interiors, items, or trainers.
status: draft
generated: { by: oh-my-pi/anthropic-claude-opus-5-5, at: 2026-11-27T00:00:00Z }
sources:
  - { id: map, resource: ../../../src/overworld/OverworldMap.tsx }
  - { id: targets, resource: ../../../src/locationPages.ts }
  - { id: renderer, resource: ../../../src/pageCharts.tsx }
  - { id: user-requests, resource: "scope: map and UI requests in the 2026-10-07 and 2026-10-12 Atlas sessions; no durable artifact" }
  - { id: pkmnmap4, resource: "scope: local reference checkout /home/clydew372/projects/refs/pkmnmap4/public/main.js" }
---

# Requirement

**Regions.** One pan-and-zoom map of Johto and Kanto, rendered from game map
data ([d21, d22](../workflow/decisions.md)). Regions are exactly the
non-placeholder matrix-0 zones whose map type is town or road; interiors, caves,
gates and other matrices are not regions. No item, trainer, NPC or entrance
markers. A region takes its label and target from the served location index and
is drawn only once that index is ready and has the area.

**Selection.** Activating a region with an Area choice selects that same choice;
one without a choice says no wild encounters are published and leaves the
selection alone. Choosing an Area marks and frames its regions, or says the
place is not on the overworld map.

**Layout.** The map is the largest region, under one header holding site
identity, Area, the time choices and an Encounters toggle. The encounter panel
is a column beside the map on wide screens and a row below it on narrow ones;
it scrolls locally, and closing it returns its space without resetting
selection, time view or map position. No horizontal page overflow at 320 px.

**Time view.** Morning, Day, Night and All times are always-visible peers,
initially Day, surviving area changes and retries. A period shows only its
published split-time rows with their exact levels, shares and hack labels; a
time change never fetches or moves the map. Floor grouping uses the complete
source first; filtering then precedes hack-row pairing, so hacks equal for Day
may share a row even if Night differs.

| Source slot | Selected period | All times |
| --- | --- | --- |
| Matches the period | Exact share, levels, hack label | Full three-period row |
| Only another period | Excluded, never a fabricated zero | Its period's cell |
| Published zero | Kept as 0% | Kept as 0% |
| Time `all`, including Headbutt | Kept, labelled All day | Kept |
| No matching rows | Publication-scoped "no matching rows" | Full source |

The schema admits only `morning`, `day`, `night` and `all`. The view is a
presentation filter: it never recolors tiles, changes eligibility, pools rates
or implies in-game unavailability.

**Chrome.** Plain single-border controls; retro type only on site identity.
Leaflet zoom buttons beside a **Whole map** reset and Leaflet attribution; no
legends, zoom readouts or gesture prose. Datatips name the region and whether it
opens encounters. Motion is interaction-triggered and honors reduced motion.

**Outlines.** The selected region uses pkmnmap4's white 2 px dotted outline
(`dashArray: "3"`), no fill; unselected regions have no outline, even on hover.
Keyboard focus looks different from selection. Each connected area is one outer
shape across height changes, keeping holes and separate parts, and neighbours
share identical edges.

**Raster.** Close-ups keep the renderer's exact native pixels; distant views use
reduced 256×256 pyramid tiles, never a full composite.

# Oracle

The build's region cells (`tools/overworld-map/build/regions.json`) and the
manifest's exclusions are checked against the source ROM; `bun run scripts/check-overworld-assets.ts` checks committed files
against the manifest. Browser behavior is observed on the running app against
the served location index; unit tests supplement but do not replace that.

# Acceptance

| ID | Obligation | Evidence |
| --- | --- | --- |
| AC-1 | Regions are exactly the eligible zones; each exclusion is reported with its reason. | Builder report; area ids in `regions.json`; manifest `excludedZones`. |
| AC-2 | No seams or baked-in sprites; committed files match the manifest. | Overview inspection; asset checker. |
| AC-3 | Region activation matches the Area selector, or reports no publication without changing selection. | Running browser; `src/locationPages.test.ts`. |
| AC-4 | Area choice frames its regions or reports it is off the map. | Running browser. |
| AC-5 | Regions are keyboard-operable with focus, names and pressed state; selection is not color-only; a skip link bypasses the map. | Keyboard, pointer and accessible-name inspection. |
| AC-6 | Pan, zoom and Whole map work at 320 px and on touch. | Running browser, desktop and 320 px. |
| AC-7 | Layout and panel behavior as above, without remounting the map. | Desktop and 320 px; panel toggle, Escape. |
| AC-8 | Time choices start at Day, persist across area changes and retries, and trigger no requests. | Day → Morning → Night → new area → All times; network log. |
| AC-9 | Selected-period rows follow the time table above. | Scoped API versus browser; renderer regressions. |
| AC-10 | Chrome rules hold at desktop, 320 px and enlarged text. | Running browser. |
| AC-11 | Whole map changes only the viewport. | Transition checks and network log. |
| AC-12 | Datatips and touch/Enter/Space activation work; no autonomous animation. | Pointer, keyboard, touch, reduced motion. |
| AC-13 | Header and detail content as above, with no duplicate status text. | Desktop and 320 px screenshots. |
| AC-14 | One ring per connected region; neighbours' shared borders trace the same projected line; cell membership, `groundY`, provenance and tiles unchanged. | Geometry regressions; regeneration diff. |
| AC-15 | Native tiles are pixel-exact; close-ups to 400% stay sharp; distant views use reduced tiles. | Encoding regression; tile requests. |
