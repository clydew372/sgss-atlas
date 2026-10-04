---
name: requirement-elicitation
description: Turn a vague ask into a requirement concept with an oracle, acceptance criteria, and a performance metric where one applies. Use when starting a feature, when a request arrives without acceptance criteria, or when correctness cannot be recognized.
---

# Eliciting a requirement

Requirement = concept in `docs/knowledge/requirements/`, not a chat sentence. Chat operational; concept authoritative.

## Procedure

1. **Request ≠ need.** "Add a filter" = request. Need = what user cannot do today. Need in one sentence; if impossible, keep asking.
2. **Name user + moment.** Which user class, doing what, what they do instead today. No user ⇒ preference, not requirement.
3. **Statement = observable behaviour.** Not "handle errors" but "when the ROM image is truncated, the command exits non-zero and reports the byte offset where parsing stopped".
4. **Oracle before anything else.** Per criterion, record how correctness will be recognized: expected value, invariant, allowed range, state transition, error behaviour, side effect, recovery result. Oracle computed from requirement + domain, NEVER observed from implementation.
5. **No oracle ⇒ stop.** Requirement untestable = requirement defect. Return to step 1; MUST NOT proceed to code.
6. **Performance metric only where it applies.** Requirement on path multiplied by user count or data size ⇒ name metric + threshold, add row to `docs/knowledge/architecture/performance-budget.md`. Otherwise say so explicitly — metric measuring nothing worse than no metric.
7. **State out of scope.** The adjacent feature deliberately not building, so next session does not quietly add it.
8. **Set `status: draft`.** Promotion to `stable` = human gate.

## Acceptance

One row per criterion: stable identifier, checkable statement, and check proving it. A check that says "review the code" is not a criterion.

## Where the artifact lives

`docs/knowledge/requirements/<id>-<slug>.md`, `type: Requirement`, with `## Oracle` and `## Acceptance` sections — both required by `scripts/okf-validate.ts`.

## Traceability

Link requirement → model deriving its obligations (`docs/knowledge/models/`), → decisions it depends on, → work item implementing it. Direction: requirement → model → obligations → tests. NEVER reverse.
