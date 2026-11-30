# Performance

A hot path is code whose cost multiplies with users or data. Each one has a
metric, a threshold and recorded evidence. Everything else is written for
clarity first.

## Budgets

| Component | Metric | Threshold | Last measurement |
| --- | --- | --- | --- |
| Area detail | p95 end-to-end HTTP time, JSON parse included | ≤ 150 ms, checked by `bun run bench:areas` | 0.45 ms; schema-v11 Sacred Gold zone 176, release container; 2026-11-30 |
| Location page detail | p95 end-to-end HTTP time, JSON parse included | 150 ms target; no repeatable check yet | 42.20 ms; cave page 295251, revision 4554313, 212,896 bytes; one-off |
| Map rebuild | Wall time from both ROMs to the manifest, on an i5-13600K with an RTX 4070 | ≤ 60 s | 20.40 s on 2026-10-12 (render 6.6 s, tiles 11.2 s) |
| Tile delivery | Tile size, and the pyramid level a view requests | 256 × 256 tiles; whole-map views use reduced levels | Whole map at 1440 × 900: 12 tiles at zoom 3; at 320 px: zoom 1; at 400%: zoom 7 |

Every measurement came from a local PostgreSQL on one workstation, with
sequential requests. Area detail was last measured on the release container
image; the others on a development build. Concurrent load and deployed latency
haven't been measured. Re-measure area detail after 2027-02-28, or sooner if
its query changes.

## Measure area detail

The benchmark needs a running server with an imported dataset, so it isn't
part of `bun run check`.

1. Start the server against a disposable database that holds an attested
   dataset.
2. Set `SGSS_DATASET_ID`, `SGSS_HACK` and `SGSS_AREA_ID`. Optionally set
   `SGSS_API_URL` (default `http://127.0.0.1:8080`), `SGSS_BENCH_WARMUPS`
   (default 10) and `SGSS_BENCH_SAMPLES` (default 200, at least 20).
3. Run `bun run bench:areas`.

The script rejects error answers and areas with no slots, warms up, times
sequential requests through JSON parsing, prints a receipt with the
nearest-rank p95 and exits non-zero above 150 ms.

## Rules

* State the metric and threshold before the work. User-facing latency is
  measured at p95.
* Prefer running hot code less often over making it faster. That's why each
  route is one statement and the map is rendered offline.
* A prediction isn't a measurement. Name the tier of every number: micro
  benchmark, profile or end-to-end.
* Treat a difference under about 10% as a wash, and decide on other grounds.
* Performance never beats correctness, memory safety or thread safety.

A synthetic Rust benchmark once gated commits on allocation counts in
response encoding. Handlers now forward PostgreSQL's JSON without encoding
it, so the benchmark measured code that no request ran, and decision d23
retired it.
