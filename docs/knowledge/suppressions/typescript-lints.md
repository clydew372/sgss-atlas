---
type: Suppression Record
title: TypeScript Lint Suppressions
description: Every ESLint scope override and TypeScript compiler exception, with the reason it is justified.
tags: [suppression, typescript, lint]
status: draft
reason: File-scoped CLI console relief, documented typed-lint options and compiler exclusions keep tooling practical without disabling a correctness rule family.
generated: { by: oh-my-pi/openai-codex-gpt-6.1-sol, at: 2026-10-12T00:00:00Z }
sources:
  - id: eslint
    resource: ../../../eslint.config.js
    title: ESLint overrides, underscore convention, and excluded generated/tool files
  - id: compiler
    resource: ../../../tsconfig.json
    title: Strict compiler options and library declaration-check exclusion
---

# Rule overrides

| Override | Scope | Reason |
| --- | --- | --- |
| `no-console` off | `scripts/**/*.ts`, `vite.config.ts` | CLI tooling legitimately reports its verdict on the standard streams; the rule stays an error for application code under `src/`. |
| `restrict-template-expressions` allows numbers | Whole project | Template literals are used for numeric measurements and HTTP status codes; the rule stays an error for objects and booleans, which are the shapes that actually hide a bug. |
| `ban-ts-comment` requires a 20-character description for `@ts-expect-error` | Whole project | `@ts-ignore` is banned outright; an expectation without a reason is not reviewable. |
| `no-unused-vars` ignores names beginning `_` | Whole project | An underscore marks an intentionally unused binding or parameter; unmarked unused application variables remain errors. |

ESLint excludes generated `dist/`, dependencies, Rust `target/`, declaration
files, and the map builder's `.venv/`. These are checker scopes, not proof that
excluded code conforms to the application rules.

# Compiler settings

Application checking is strict. `skipLibCheck: true` skips declaration-file
checking; it does not turn off checks on included application code. `allowJs`
permits the included ESLint configuration. The enabled application restrictions are:
`strict`, `noUncheckedIndexedAccess`,
`exactOptionalPropertyTypes`, `noImplicitReturns`, `noImplicitOverride`,
`noFallthroughCasesInSwitch`, `noUnusedLocals`, `noUnusedParameters`,
`noPropertyAccessFromIndexSignature`, `allowUnreachableCode: false`,
`verbatimModuleSyntax`, and `erasableSyntaxOnly`.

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
