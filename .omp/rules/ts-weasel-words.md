---
description: Bans weasel-word identifiers in TypeScript, mirroring the Rust clippy.toml disallowed-names list.
globs: ["src/**/*.ts", "src/**/*.tsx", "scripts/**/*.ts"]
condition:
  - "(?m)^\\s*(?:export\\s+)?(?:const|let|var|function|class|interface|type|enum)\\s+(?:data|info|temp|tmp|manager|helper|util|utils|thing|stuff)\\b"
  - "(?m)^\\s*(?:export\\s+)?(?:const|let|var|function|class|interface|type|enum)\\s+(?:Data|Info|Temp|Tmp|Manager|Helper|Util|Utils|Thing|Stuff)\\b"
  - "(?m)\\b(?:data|info|temp|tmp|manager|helper|util|utils|thing|stuff)\\s*:\\s*[A-Za-z_$]"
scope: ["tool:edit(*.ts)", "tool:write(*.ts)", "tool:edit(*.tsx)", "tool:write(*.tsx)"]
---

# Weasel-word names

Rust enforces this through `clippy.toml`'s `disallowed-names`. TypeScript has no
equivalent lint, so the rule engine carries it.

A name that could describe anything describes nothing. It forces every reader to
read the body to find out what the value is, which is exactly the cost a name is
supposed to remove.

## Banned

`data`, `info`, `temp`, `tmp`, `manager`, `helper`, `util`, `utils`, `thing`,
`stuff`, in any casing, for any declaration.

## Use instead

Name the thing by what it holds or does, in the vocabulary of the domain:

| Instead of | Write |
| --- | --- |
| `data` | `areas`, `encounters`, `readiness` |
| `info` | `version`, `slotDetail` |
| `manager` | `connectionPool`, `queryPlan` |
| `helper` / `util` | the operation: `encodeInto`, `narrowResponse` |
| `temp` | the intermediate: `encoded`, `pendingSlots` |

## Exceptions

A third-party API's field name is not ours to rename; narrow it at the boundary
into a properly named local. A test fixture may use a domain word as its name.

## Enforcement

The `condition` above interrupts the edit. Review catches the cases a regex
misses, and `.omp/rules/rust-strong-types.md` states the same standard for Rust.
