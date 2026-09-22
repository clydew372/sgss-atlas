---
name: release
description: Cut a submission or a deployment — green gate at HEAD, no draft dependency, residual risk accepted in writing by the human. Use for a course submission, a demo build, or a public deploy.
---

# Release

Release ends when the human explicitly accepts residual exposure — not when test count looks adequate.

## Preconditions

1. **CI green at HEAD.** Not local green — green on the released commit. Run `.githooks/pre-commit`; confirm the CI job agrees.
2. **No draft concept the release depends on.** Anything the release relies on is `stable` → carries a `verified` entry: human sign-off or a `process:` actor backed by a deterministic check.
3. **Bundle current.** `bun run validate:okf` passes; `log.md` names every work item since the last release; index lists every concept.
4. **Performance budget holds** for every measured row, or the waiver and its reason are recorded.
5. **Demo path works end to end on the release artifact** — not dev machine cached state.

## Procedure

1. **Freeze.** Note commit, toolchain versions, machine.
2. **Re-run full gate** from a clean checkout if the deployment differs from the dev environment.
3. **Run release command** `.omp/commands/release.md` — walks the checklist, writes the log entry.
4. **Verify deployed surface.** Web deploy: open URL, exercise primary workflow, confirm version endpoint reports the released commit.
5. **Record residual risk.** Write down what is known wrong, missing, or untested, and what would expose it. This is the artifact the human approves.

## Human gate

Human accepts residual risk and approves the release. Agents propose; never self-approve. Merging, deploying, any GitHub posting = human actions.

## Course deliverables

Submission has extra surfaces beyond the running app: report, demo video, contribution statement. Each is a work item with its own definition of done. Report claims MUST match recorded evidence — a report claim the bundle does not support is a defect in the report.

## After

Write the `log.md` entry: released commit, decisions that landed, residual risk accepted. Then delete any artifact this release made obsolete.
