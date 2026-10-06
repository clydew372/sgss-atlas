---
name: rom-data-extraction
description: Verify that data extracted from a ROM image is actually correct, using the shipped hack documents as an independent oracle. Use for any change to the extraction pipeline, the table layouts, or the encounter model.
---

# Extracting data from the ROM

Pipeline parses retail NDS image; table layouts recovered from a decompilation. Failure mode not a crash — output internally consistent, plausible, wrong. Off-by-one in an offset shifts every species index by one; nothing downstream detects it.

## Sources, ranked

|Source|Role|
|---|---|
|ROM image|Primary; the only source that is the game itself|
|`/mnt/data12/projects/pokemon-source/hgss/pokemon_gs`|Structural reference: table layouts, struct definitions, enum values|
|Shipped hack documents (`Pokemon Locations.pdf`, `Important Item Locations.pdf`, `Pokemon Changes.pdf`, `Evolution Changes.pdf`, `Special Event Guide.pdf`)|Independent oracle for the hack's changes|
|`/mnt/data12/projects/pokemon-source/platinum/main`, Nitro SDK under `platinum/zip`|Secondary reference for shared engine structures|

Decompilation: where to look only. Not the hack's values; source of the offsets that can be wrong.

## Procedure

1. **Locate the table from the decompilation**; write struct layout and field widths before any parsing code.
2. **Extract the shipped documents' data first** with `pdftotext -layout`; turn into machine-comparable form. Oracle must exist before the parser.
3. **Parse, then compare.** Every parsed encounter table vs the document's table for the same area. Disagreements: defects to raise, not conflicts to resolve by preferring one side.
4. **Check boundary of every table.** Count field, last record, one record past the end. Off-by-one errors live here and nowhere else.
5. **Check enum mappings at both ends.** Species index 0, highest index, any sentinel value. Sentinel read as a species → plausible wrong answer.
6. **Record provenance per datum.** Table, offset, source document section, carried with the row into the database.
7. **Report counts as a receipt.** Areas, slots, items extracted, and how many disagreed with the documents. Count with no disagreement count is not evidence.

## Known traps

- Encounter slots time-of-day dependent; table ignoring the split silently serves the morning set at night.
- Headbutt tables: separate zone-indexed archive, not a map-wide method. The shipped `Pokemon Locations` guide excludes Headbutt, so it is no oracle for them; the ROM is. Special-tree (Group C) locations come only from pinned Bulbapedia revisions owned by the producer — never invent or copy vanilla text in Atlas.
- Rod and surf encounters: separate tables from walking encounters.
- Swarm and sound-based encounters: overlays on an area, not a location.
- Hack relocates items; base-game location is a defect, not a fallback.

## Evidence

Comparison output — matched, mismatched, unmatched counts per document — is the artifact. Pipeline change reporting only "extraction succeeded" has not been verified.

## Enforcement

`.omp/rules/data-provenance.md` states the invariant; `.omp/agents/domain-reviewer.md` reviews every change to this pipeline against these sources.
