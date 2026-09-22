---
name: ui-work
description: Design or change a screen, and verify it on the real surface in a browser. Use for any change to the map, the tables, the filters, or navigation.
---

# Interface work

Books → constraints + review checklist. This project → proof obligation: UI change verified on running surface, not source.

## Constraints

- **Signifiers, not documentation** — a control needing a label to explain it has failed. Pan, zoom, clickable areas, layer toggles, sortable headers MUST look actionable: cursor, shape, position, hover, selected state.
- **Feedback <1 s.** <100 ms feels live; 100 ms–1 s tolerated; >1 s show loading state + keep rest of UI alive, else user clicks again and trusts result less.
- **NEVER colour alone** — encounter categories, route types, visited state each carry a second cue: icon, pattern, text. ~1 man in 12 colourblind; accessibility graded.
- **Knowledge in the world** — active filter, current region, zoom level, symbol meaning stay visible. NEVER require recall from a previous screen; working memory holds 3–5 items.
- **Users satisfice** — scan + click first plausible thing. Make first guess correct; every wrong guess cheap to undo.
- **Navigation is the site** — persistent site identity, current section, page name matching what was clicked, obvious "you are here", way back. Map app has no physical layout to orient by.
- **3–5 clicks to anything**; every dead end offers a way out.

## Procedure

1. State user's task in one sentence + screen's job in another. Differ ⇒ screen doing too much.
2. Check data exists before designing around it: API answers what screen needs, in shape screen needs?
3. Design empty, loading, error states alongside happy path — they are where users lose trust.
4. Use real data volume: table working with 6 rows may not with 600.
5. Build, run, look. `bun run build && cargo run -p sgss-api`, then open surface in browser, exercise changed path.
6. Verify accessibility on real DOM: keyboard reachability every interactive element, focus visibility, labels on controls, heading order sensible without styling.

## Review checks

Flag: control with no visible affordance; state only in colour; unlabelled input; loading state leaving page blank; error message naming failure not recovery; destructive action with no confirmation; layout breaking at 320 px wide; table header not saying which column sorted or direction.

## Proof

Evidence: screenshot of running surface, or browser check of specific interaction. Passing test suite ≠ evidence screen usable.
