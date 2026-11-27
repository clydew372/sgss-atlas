# Testing

A test is worth keeping when it defends a contract that a plausible change
could break, and when it would fail if that contract broke. Test count and
coverage percentage never decide whether work is done.

## Principles

These rules come from *Code Complete* (ch. 22), Beizer's *Software Testing
Techniques* and J. B. Rainsberger's "Integrated Tests Are a Scam." The project
decisions that bind them are d01 to d04, d10 and d12 in
[Decisions](decisions.md).

* **Name the oracle first.** Before writing a check, decide what says the
  answer is right: a producer document, a table in
  [Requirements](requirements.md), a measured budget or the rendered page.
  Write the check before the fix, so the oracle isn't fitted to the code.
* **Choose inputs by partition and boundary.** Test each class of input once,
  plus the edges between classes. For example, the suite formats 0, 1 and
  9,999 basis points, rejects area id 65,536 and a non-numeric id, and
  decodes 39-, 40- and 41-character commits. Test bad data as deliberately as
  good data.
* **Test logic where it lives, in isolation.** Pure functions get direct unit
  tests with small builders such as `src/fixtures.test.ts`. Don't reach them
  through the whole stack.
* **Keep integrated tests few and deliberate.** A test that drives many layers
  at once needs a combinatorial number of cases to cover them, and it fails
  without saying which layer broke. Atlas has one: the PostgreSQL lifecycle
  test. It exists because the SQL statements *are* the logic, and only a real
  PostgreSQL can be their oracle.
* **Check both sides of every boundary.** The `sgss-data` fixtures are the
  contract between the producer and Atlas. The producer's tests show it
  writes them, and Atlas's importer tests show it accepts the valid one and
  rejects the invalid ones.
* **Curate the suite.** Delete a test together with the contract it defended,
  and don't write tests that only pin internal structure.

## Where the tests are

| Location | What it defends | How it runs |
| --- | --- | --- |
| `crates/domain/src/lib.rs` | Commit decoding and the `/api/version` payload (R-01). | `cargo test` |
| `crates/api/src/importer.rs` | Unattested and unsupported documents are rejected (R-02 AC-1). | `cargo test` |
| `crates/api/src/tests.rs` | Router wiring, JSON 400 and 404 answers, generic 503 and 500 answers, hack spellings. No database needed. | `cargo test` |
| `crates/api/src/tests.rs`, `location_lifecycle_and_presence` | Import replacement, presence states, identity switching and rollback against real PostgreSQL. | Needs `SGSS_TEST_DATABASE_URL`; see below |
| `src/*.test.ts`, `src/*.test.tsx` | Chart pairing, floor grouping, rate cells, location choices, request scope and error handling. | `bun test` |
| `scripts/bulbagarden-url.test.ts` | The sprite downloader accepts only Bulbagarden Archives HTTPS URLs. | `bun test` |
| `tools/overworld-map/tests/` | ROM-table parsing, region geometry, renderer byte conversion and tile encoding, all on fixtures. | `bun run check:map` |
| `scripts/check-overworld-assets.ts`, `download-bulbapedia-sprites.ts --check` | Committed assets match their manifests. | `bun run check:assets` |
| `.github/workflows/ci.yml`, smoke test | The built server starts, reaches PostgreSQL, reports the checked-out commit and serves the page. | CI only |

## Run the tests

`bun run check` runs everything except the database test, and the pre-commit
hook runs it before each commit. To run the database test, point it at a
database that you can throw away. The test creates a uniquely named schema,
works inside it and drops it when it ends.

```sh
createdb sgss_atlas_test
SGSS_TEST_DATABASE_URL="postgres:///sgss_atlas_test" \
  cargo test --workspace -- --include-ignored
```

CI runs it on every push against a PostgreSQL 18 service.

## Definition of done

A change is done when each of its acceptance criteria has a named check that
passes, with evidence.

| Kind of change | Evidence |
| --- | --- |
| Investigation | The question is answered with raw output, and the finding is written into the docs or discarded. No production code remains. |
| Bug fix | A reproduction fails before the fix and passes after it, in the same commit, and the message names the root cause. Keep it as a regression test only if the bug could plausibly recur. |
| Behavior change | Every acceptance criterion has a check that would fail if it broke, existing checks follow the new contract, and a touched hot path still meets its [budget](performance.md). |
| Refactor | Existing checks show that behavior is unchanged, and the commit says so. |
| Browser change | `bun run serve`, then exercise the page on desktop and at 320 px, by keyboard and pointer. No CI job sees the page. |
| Docs | `bun run check:web` passes its link check, and every changed command was run. |
| Release | CI is green at `HEAD`, and the owner accepts the remaining risk in the release commit or tag. |

No change leaves an unrecorded lint suppression, a stub, a placeholder or a
`TODO: implement` behind. [Lint policy](lint-policy.md) says how to record a
suppression.

## Defect classes

File each defect that escaped, including defects in tests, under one class in
the fixing commit's message, together with the check that should have caught
it. When a class keeps recurring, strengthen its checks on the next change.
The classes are a learning tool; they gate nothing.

| Class | Example |
| --- | --- |
| Requirements | A criterion is wrong, missing or untestable. |
| Functional | The wrong rate is served for an area. |
| Structural | A handler reimplements query logic. |
| Data | An off-by-one table offset or a shifted species index. |
| Implementation practice | An unrecorded lint suppression. |
| Integration | The producer emits 0 to 100 and the consumer expects basis points. |
| Architecture or environment | A query per row, or a migration that can't be reversed. |
| Test definition or execution | A test asserts the implementation, or a suite is silently skipped. |
