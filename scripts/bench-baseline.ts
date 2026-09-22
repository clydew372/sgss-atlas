/**
 * Regenerate the committed benchmark baseline.
 *
 * Run only when the measurement environment changes on purpose (new hardware,
 * toolchain bump) or when a regression is accepted. The diff is the review
 * artefact: an unexplained baseline bump is how a real regression gets
 * laundered into the gate.
 *
 * Usage: `bun run scripts/bench-baseline.ts`
 */

import { writeFileSync } from "node:fs";

import { bestMedians } from "./bench-measure";

/** Path to the committed baseline, relative to the repository root. */
const BASELINE_PATH = "scripts/baseline/bench-encode.json";

/** Threshold, in percent, before a measurement counts as a regression. */
const THRESHOLD_PERCENT = 25;

/** Measurement note recorded alongside the numbers. */
const NOTES =
  "Machine-local baseline; regenerate with scripts/bench-baseline.ts. " +
  "Threshold absorbs the observed noise floor: whole_string produced one 43us " +
  "outlier run against a 32us typical median on the same machine.";

const { receipt, best, allocations } = bestMedians();

const baseline = {
  benchmark: receipt.benchmark,
  areas: receipt.areas,
  iterations: receipt.iterations,
  payload_bytes: receipt.payload_bytes,
  metric: "median_ns",
  statistic: "minimum median over 3 runs; maximum allocation count over 3 runs",
  threshold_percent: THRESHOLD_PERCENT,
  baseline_median_ns: best,
  baseline_allocations: allocations,
  notes: NOTES,
};

writeFileSync(BASELINE_PATH, `${JSON.stringify(baseline, null, 2)}\n`);
console.log(`wrote ${BASELINE_PATH}`);
console.log(JSON.stringify({ median_ns: best, allocations }, null, 2));
