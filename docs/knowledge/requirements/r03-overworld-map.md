---
type: Requirement
title: R-03 Overworld Map
description: A pan-and-zoom Johto and Kanto map whose published outdoor regions select the existing location view, without marking interiors, items, or trainers.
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
---

# Requirement

The browser MUST provide one pan-and-zoom map of Johto and Kanto rendered from
the game map data per [d21](../decisions/d21-rendered-overworld-vs-bulbapedia-maps.md).
The generated artifact MUST contain regions only for non-placeholder zones on
matrix 0 whose map type is town or road; interiors, caves, gates, and
separate-matrix areas MUST NOT be regions. The map MUST NOT add item, trainer,
NPC, or entrance markers.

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
| AC-5 | Regions are keyboard-operable with visible focus, accessible names and pressed state. Encounter availability is distinguished by outline style and text as well as color, and a skip link bypasses the map. | Running browser keyboard and screen-reader-name inspection. |
| AC-6 | Users can pan, zoom, and reset to the whole map; it remains usable at 320 px width and on touch without hover. | Running browser at 320 px and desktop widths; touch activation without hover. |
