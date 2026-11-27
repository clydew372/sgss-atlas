# SGSS Atlas

Browser data viewer for the Pokémon Sacred Gold & Storm Silver ROM hacks (CSCE 3420 semester project). Backend: Rust + Axum + PostgreSQL. Frontend: TypeScript browser. ROM extraction and schema ownership live in the sibling `../sgss-data` producer; Atlas imports its attested datasets.

**Durable knowledge: `docs/knowledge/`. Read [`docs/knowledge/index.md`](docs/knowledge/index.md) before anything beyond a one-line edit.** Decisions there binding — cite, don't re-decide. `docs/knowledge/log.md`: running history.
## Reference-first work

Before any agent starts an assigned task or delegated slice — including
requirements, architecture, construction, testing, review, documentation, or
operations — classify its work areas using
[`docs/knowledge/audits/reference-audit.md`](docs/knowledge/audits/reference-audit.md)
and read the relevant chapter(s) from each matching source listed there. Use
the source's contents or digest to select chapters; a book-level summary alone
does not satisfy this requirement. For cross-cutting work, read chapters for
every applicable area. This applies to the main session and every subagent;
include this requirement in delegated task context. If a cited source or its
relevant chapter is inaccessible, stop before substantive work and report the
missing source. Name the source and chapter(s) read in the work summary.

## Layout

|Path|Contents|
|---|---|
|`crates/api`|Axum HTTP service, serves `dist/` in same container|
|`crates/domain`|Shared domain types|
|`../sgss-data`|ROM extraction, producer-owned schema and conformance attester|
|`src/`, `index.html`|Vite + React frontend|
|`scripts/`|OKF validator, area API measurement|
|`tools/overworld-map/`|Offline overworld map builder (only ROM reader in Atlas; see its README)|
|`public/overworld/`|Generated map tiles + checksum manifest|
|`migrations/`|SQLx migrations|
|`docs/knowledge/`|OKF knowledge bundle|

## Verification commands

See [Definition of Done](docs/knowledge/workflow/definition-of-done.md#verification-commands); run the full gate before every commit.

## Running it

```sh
createdb sgss_atlas                                     # once
export DATABASE_URL="postgres://$USER@localhost/sgss_atlas"
bun install && bun run build                            # build the frontend
cargo run -p sgss-api --bin sgss-api                     # http://127.0.0.1:8080
bun run dev                                             # or: vite on :5173, /api proxied
```

`SGSS_BIND` overrides the listen address; `SGSS_STATIC_DIR` the asset root.

## Conventions that differ from the default

- **Rates: integer basis points, never floats.** `1000` = 10.00%. Float arithmetic = lint error in Rust; keep it that way, don't convert at the edge.
- **Every extracted datum carries provenance.** A value that cannot name its ROM offset or source document is unfinished.
- **Rust follows the Pragmatic Rust Guidelines** (`~/projects/refs/rust-guidelines/src/guidelines/checklist/README.md`). Panic only for detected bugs (M-PANIC-ON-BUG); anything a client, dataset or database can cause returns `Result`.
- **One transaction per request.** Thread-safe interfaces transactional: valid state before + after every call.
- **New public API: record both entitlement factors** — bottleneck likelihood, blast radius. See [`docs/knowledge/architecture/interface-information-budget.md`](docs/knowledge/architecture/interface-information-budget.md).
- **Suppressions: individual + justified.** `#[expect]` with reason in Rust; row in `docs/knowledge/suppressions/` for any lint-table change.

## Human gates

Stop and ask before: destructive filesystem/DB operations; promoting a concept from `draft` to `stable`; accepting residual risk at a release; merging or deploying; any GitHub posting or repository creation. Agents propose, human approves.

## Commits

Follow `~/MEGA/prompts/claude/CONTRIBUTING.md`: ≤50-char imperative summary, body explaining why/how/effects, one logical change per commit. Commit only after the gate passes + human approval.

## Session hygiene

Start sessions with repo as working directory (`omp --cwd ~/projects/pokemon/sgss-atlas`). Project-scoped artifacts — `.omp/agents`, `.omp/skills`, `.omp/rules`, `.omp/config.yml`, this file — are discovered relative to the session's working directory; a session started one level up silently runs without them.

Long sessions drift. At each iteration boundary run `.omp/commands/sweep.md`; compare practice against `docs/knowledge/workflow/`; fix whichever is wrong.
