---
name: debt-sweep
description: The periodic refactoring sweep and drift audit. Use at an iteration boundary, before a release, or when the smell list has grown enough to slow the next change.
---

# Debt sweep

Refactoring: a step in the construction loop, not a phase. Three triggers: opportunistic (mid-change, when shape obstructs the next step); comprehension (reading the code cost real effort); this scheduled sweep.

## Two hats, strictly separate

Refactor: changes structure, observable behaviour unchanged, proven by existing checks. Feature: changes behaviour, proven by new or changed checks. NEVER both in one commit. Commit labelled "refactor" that changes a response shape = mislabelled feature — hides a behaviour change from review.

## Procedure

1. Run gate first: sweep starts from green → later red attributable to sweep.
2. List smells with locations — file, symbol, smell; not a feeling. Useful: duplicated knowledge; function needing a comment to be understood; growing parameter list; conditional chain wanting a table; type checked at runtime because not distinct enough; module knowing too much about another.
3. Convert every recurring smell into a mechanism: smell returning after last sweep → rule (`.omp/rules/`) with `condition` or `astCondition` to interrupt at the edit, or lint setting, or validator check. Unenforced intention recurs.
4. Smallest steps keeping gate green; commit each.
5. Run gate after each step, not once at end.
6. Delete now-dead: superseded code, unused aliases, stale re-exports, comments describing a gone shape, any sweep artifact not meant permanent.
7. Re-run attested computations if sweep touched a measured path; re-baseline only with recorded reason.

## Drift audit

At same boundary, compare practice against record:

|Question|Where the answer lives|
|---|---|
|`AGENTS.md` still describes actual build?|`AGENTS.md`|
|Any artifact fired no trigger this iteration?|`docs/knowledge/workflow/artifact-map.md`|
|Recorded decisions still the ones followed?|`docs/knowledge/decisions/`|
|Performance budget still the real one?|`docs/knowledge/architecture/performance-budget.md`|
|Suppressions still justified?|`docs/knowledge/suppressions/`|

Fix whichever is wrong — practice or record. A record no longer matching practice is worse than no record, because trusted.

## Output

`log.md` entry naming what was swept, what converted to a mechanism, what deleted. Then re-run `omp compress` on any prompt-shaped artifact that changed; re-check its line budget.
