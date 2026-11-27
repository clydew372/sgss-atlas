---
description: Strong-type requirements for Rust domain code — newtypes over primitives, no redundant visibility paths, no weasel-word names.
globs: ["crates/**/*.rs"]
---

# Strong types

## Newtypes over primitives

Every domain quantity that shares a primitive representation gets its own type,
and that type guards its own invariant. `SpeciesId`, `AreaId`, `RateBasisPoints`,
and `SlotIndex` are not interchangeable `u16`s; a function that takes a
`SpeciesId` cannot be called with an `AreaId` by accident.

Encounter rates are basis points in a newtype whose constructor rejects values
above 10,000. This is why the project can ban float arithmetic outright: the
quantity has an exact integer representation and the type enforces the range.

## One path to each item

A public item is reachable through exactly one path (M-SINGLE-ITEM-PATH). Do
not re-export an item under a second name to save a caller an import.

## Names

A name that could describe anything describes nothing. `data`, `info`, `temp`,
`manager`, `helper`, and `util` are banned identifiers in Rust
(`clippy::disallowed_names`) and in TypeScript (`.omp/rules/ts-weasel-words.md`).

Prefer the shortest name that stays unambiguous in its module, and let the
module name carry the context. `encounter::Rate`, not
`encounter::EncounterRateValue`.

## Enforcement

`clippy.toml`'s `disallowed-names` enforces the naming ban. Single item paths
and newtype discipline are enforced at review by
`.omp/agents/domain-reviewer.md`, which asks of every new primitive parameter
whether the wrong unit could be passed without a compile error.
