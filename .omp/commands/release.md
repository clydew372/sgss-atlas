---
name: release
description: Walk the release checklist, verify the artifact, and record residual risk for the human to accept.
---

# Release

Run `.omp/skills/release/SKILL.md`. In short:

1. CI green at HEAD, not merely locally.
2. No concept the release depends on is `draft`. `draft` → `stable` is a human gate: propose the promotion, do not perform it.
3. `bun run validate:okf` passes; `log.md` names every work item since last release; index lists every concept.
4. Every measured row of `docs/knowledge/architecture/performance-budget.md` holds, or its waiver and reason recorded.
5. Deployment environment ≠ dev machine → rerun full gate from clean checkout.
6. Deploy or build the submission artifact, then verify deployed surface: open it, exercise primary workflow, confirm version endpoint reports released commit.
7. Record residual risk — known wrong, missing, or untested, and what would expose it.
8. Present residual risk for human acceptance. Merging, deploying, GitHub posting: human actions; agent does not perform them.
9. After approval, write `log.md` entry: released commit, decisions landed, accepted risk. Then delete artifacts this release made obsolete.
