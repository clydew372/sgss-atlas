---
name: sweep
description: Run the debt sweep and drift audit at an iteration boundary.
---

# Sweep

Run `.omp/skills/debt-sweep/SKILL.md`. In short:

1. Gate first ⇒ later red attributable to sweep.
2. Smells: list with file + symbol. No general feelings.
3. Recurring smell → mechanism: rule with `condition` or `astCondition`, lint setting, or validator check. Unenforced intention recurs.
4. Smallest steps keeping gate green; commit each separately from feature work.
5. Delete now-dead artifacts, incl. non-permanent ones from this sweep.
6. Drift audit (each yes/no): `AGENTS.md` still describes how project is built; any artifact fired no trigger this iteration; recorded decisions still followed; performance budget still real; suppressions still justified.
7. Fix whichever is wrong — practice or record.
8. Write `log.md` entry → `omp compress` every prompt-shaped artifact changed → re-check its line budget.
