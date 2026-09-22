---
name: gate
description: Run the full verification gate and report the result of each step.
---

# Gate

Run whole gate, not only steps expected to pass; report each step's outcome.

```sh
.githooks/pre-commit
```

Script = same sequence as `.github/workflows/ci.yml`:

1. `cargo fmt --all -- --check`
2. `cargo clippy --workspace --all-targets --all-features -- -D warnings`
3. `cargo test --workspace`
4. `bun run format:check`
5. `bun run lint`
6. `bun run typecheck`
7. `bun run validate:okf`
8. `bun run attest:bench`

## Reporting

Each step: pass | fail. On failure: quote first diagnostic verbatim; name file and line. NEVER fix red gate by lowering tool level, adding unrecorded suppression, or re-baselining a measurement — see `.omp/rules/no-suppression-without-record.md`.

Red gate = information, not obstacle. Genuinely wrong lint ⇒ change lint config with recorded reason, in its own commit.
