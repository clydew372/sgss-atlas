---
description: Every extracted datum names the ROM offset or source document it came from, or it is not finished.
globs: ["crates/extract/**/*.rs", "migrations/**/*.sql", "docs/knowledge/domain/**"]
---

# Data provenance

The product's value is the data, and its first quality attribute is that every
datum is traceable. A confidently wrong encounter rate is worse than a missing
one, because a player acts on it.

## Rules

- **Every extracted record carries its origin.** A record names the ROM table
  and offset, or the source document and section, it was read from. This travels
  with the row into the database, not only into a log line.
- **Every extraction stage is cross-checked.** The ROM is the primary source;
  the shipped hack documents are the oracle. A stage that produces a value no
  source document corroborates is reported as unverified rather than published.
- **No silent defaults.** A missing field is a named error or an explicit
  `unknown`, never a plausible-looking zero. Zero and "absent" are different
  facts and are stored differently.
- **No unverified merge.** Two sources that disagree are a defect to raise, not
  a conflict to resolve by preferring the newer one.
- **Counts are reported, not asserted.** The number of areas, slots, and items
  extracted is an attested computation once it exists; until then it is a
  receipt attached to the extraction run.

## Why the rule is a rule

The extraction pipeline parses a retail ROM whose table layouts are recovered
from a decompilation. An off-by-one in an offset produces output that is
internally consistent, plausible, and wrong — and nothing downstream can tell.
Provenance is the only mechanism that makes such a defect visible.

## Enforcement

At review by `.omp/agents/domain-reviewer.md`, which is triggered by any change
to extraction logic or encounter modelling and whose remit includes checking
every new extracted field against its named source. The published dataset's
provenance columns are asserted by the pipeline's own tests.
