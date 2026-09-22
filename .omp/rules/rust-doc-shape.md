---
description: Documentation states the end state, never the design journey.
globs: ["crates/**/*.rs"]
condition:
  - "(?i)///.*\\b(we (?:chose|decided|picked)|previously (?:used|was)|used to (?:be|do)|was changed (?:to|from)|design journey|in this (?:change|refactor|iteration)|after (?:some|much) (?:thought|debate))"
  - "(?i)//!.*\\b(originally|formerly|we (?:chose|decided)|design journey)"
scope: ["tool:edit(*.rs)", "tool:write(*.rs)"]
---

# Document the end state

Crate, module, and item documentation describes what the code is and how to use
it. It never narrates how the code came to be that way.

A reader arriving in six months needs to know the contract, the invariants, and
the failure modes. They do not need the debate that produced them, and that
narrative goes stale the moment the code changes again — leaving a comment that
is confidently wrong.

## Instead of

```rust
//! Originally we used a HashMap here, but we decided a sorted Vec was faster.
```

## Write

```rust
//! Encounters are stored in a `Vec` sorted by `SlotIndex`, because every caller
//! iterates the whole set in order and no caller looks one up by key.
```

The second version states a fact that stays true and explains the choice through
its consequence. If the reasoning genuinely matters, it belongs in
`docs/knowledge/decisions/` with a date and an owner, not in a doc comment.

## What is still required

Every public item has a doc comment (`missing_docs` is denied), and every
private item too (`missing_docs_in_private_items` is denied). The first sentence
of a module doc states what the module is for; the rest covers the technical
aspects a caller needs, including when the module does not apply.
