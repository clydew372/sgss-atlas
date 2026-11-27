---
type: Defect Taxonomy
title: Defect Taxonomy
description: The trimmed classification every escaped defect is filed under, used to weight the next change's obligations.
tags: [workflow, defects, testing]
status: draft
generated: { by: oh-my-pi/deepseek-v4.1-flash, at: 2026-09-22T00:00:00Z }
---

# Classes

Eight classes, trimmed from the reference taxonomy to the ones this project can
actually produce. Every escaped defect is filed under exactly one, including
defects found in the tests themselves.

| Class | What it means here | Typical symptom |
| --- | --- | --- |
| Requirements | The criterion was wrong, missing, or untestable | Built the wrong filter; an oracle that could not be written |
| Functional | The code does not do what the criterion says | Wrong encounter rate served for an area |
| Structural | The code is right but shaped so the next change breaks it | A handler that re-implements query logic |
| Data | Extracted or stored values are wrong, stale, or mistyped | Off-by-one table offset; a species index shifted by one |
| Implementation practice | The defect was avoidable by a rule already in force | An unrecorded suppression; a lint bypass |
| Integration / interfaces | Two correct sides disagree | Producer emits 0–100, consumer expects basis points |
| Architecture / environment | The design or the deployment made the defect possible | Query per row; a migration that cannot be rolled back |
| Test definition / execution | The test itself was wrong or never ran | A test asserting the implementation; a suite silently skipped |

# Use

The classification weights the next change's obligations rather than gating
anything. A cluster of Data defects raises the boundary and lifecycle
obligations for the next extraction change; a cluster of Integration defects
raises the cross-interface obligations.

# Recording

A defect that escapes a gate is recorded in the fixing commit's message with its
class and the obligation that should have caught it. Historical distributions
are allocation guidance, never an imported baseline.
