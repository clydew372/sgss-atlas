---
name: gate
description: Run the full verification gate and report the result of each step.
---

# Gate

Run whole gate, not only steps expected to pass; report each step's outcome.

```sh
.githooks/pre-commit
```

The hook invokes [scripts/verify.sh](../../scripts/verify.sh), also invoked
by CI. That script owns the sequence: Rust format/lint/tests, the TypeScript
and OKF gate (including Bun tests), encoding attestation, and Python map-builder
format/lint/types/dead-code/tests. Read the executable rather than maintaining
a second step list here. A clean CI checkout still lacks the sibling producer;
see [local prerequisites](../../docs/knowledge/workflow/local-development.md#prerequisites).

## Reporting

Each step: pass | fail. On failure: quote first diagnostic verbatim; name file and line. NEVER fix red gate by lowering tool level, adding unrecorded suppression, or re-baselining a measurement — see `.omp/rules/no-suppression-without-record.md`.

Red gate = information, not obstacle. Genuinely wrong lint ⇒ change lint config with recorded reason, in its own commit.
