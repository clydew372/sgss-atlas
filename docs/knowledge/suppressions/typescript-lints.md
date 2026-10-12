---
type: Suppression Record
title: TypeScript Lint Suppressions
description: Every ESLint scope override and TypeScript compiler exception, with the reason it is justified.
tags: [suppression, typescript, lint]
status: draft
reason: One file-scoped rule override for CLI tooling, plus two rule configurations that are tightened rather than relaxed. No rule is disabled globally and no compiler flag is loosened.
generated: { by: oh-my-pi/openai-codex-gpt-6-luna, at: 2026-10-12T00:00:00Z }
---

# Rule overrides

| Override | Scope | Reason |
| --- | --- | --- |
| `no-console` off | `scripts/**/*.ts`, `vite.config.ts` | CLI tooling legitimately reports its verdict on the standard streams; the rule stays an error for application code under `src/`. |
| `restrict-template-expressions` allows numbers | Whole project | Template literals are used for numeric measurements and HTTP status codes; the rule stays an error for objects and booleans, which are the shapes that actually hide a bug. |
| `ban-ts-comment` requires a 20-character description for `@ts-expect-error` | Whole project | `@ts-ignore` is banned outright; an expectation without a reason is not reviewable. |

# Compiler settings

No compiler flag is relaxed. `strict`, `noUncheckedIndexedAccess`,
`exactOptionalPropertyTypes`, `noImplicitReturns`, `noImplicitOverride`,
`noFallthroughCasesInSwitch`, `noUnusedLocals`, `noUnusedParameters`,
`noPropertyAccessFromIndexSignature`, `allowUnreachableCode: false`,
`verbatimModuleSyntax`, and `erasableSyntaxOnly` are all enabled.

# Rules

* A new `@ts-expect-error` needs a description and a row here.
* Adding an ESLint `off` for a rule that guards correctness requires a recorded
  reason and a review.
* Pre-existing violations get a shrink-only baseline, never a lowered level.

# Baseline state

Zero violations with no baseline file. The strict configuration was set before
any application code existed, so no grandfather clause is needed.

# Testability

`bun run lint` runs ESLint with `--max-warnings 0` and `bun run typecheck` runs
`tsc -b --force`; both are in the gate. They enforce the configured TypeScript
rules, not correspondence between suppressions and this ledger. The
no-suppression rule provides edit-time guidance; reviewers compare changes with
this record.
