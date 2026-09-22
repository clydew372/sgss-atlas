/**
 * Attester for the response-encoding benchmark.
 *
 * Two checks per strategy, in order of strength:
 *
 * 1. `allocations` — exact. Allocation counts are deterministic and
 *    machine-independent, so the gate enforces them directly. A strategy may
 *    not allocate more than its baseline; allocating less is an improvement
 *    and passes.
 * 2. `median_ns` — within the baseline's threshold. Wall-clock timing on an
 *    unpinned machine has a noise floor, so this only rejects a gross
 *    regression. Regressions below the threshold are indistinguishable from
 *    machine state and are left to review.
 *
 * Deterministic, no model involved. Exit code 0 means attested, 1 means a
 * measurement regressed or could not be read.
 */

import { readFileSync } from "node:fs";

import { ShapeError, bestMedians } from "./bench-measure";

/** Path to the committed baseline, relative to the repository root. */
const BASELINE_PATH = "scripts/baseline/bench-encode.json";

/** The committed baseline. */
interface Baseline {
  readonly benchmark: string;
  readonly threshold_percent: number;
  readonly baseline_allocations: Readonly<Record<string, number>>;
  readonly baseline_median_ns: Readonly<Record<string, number>>;
}

/** Read a record of string keys to finite numbers. */
function numberRecord(source: unknown, key: string): Record<string, number> {
  const record = (source as Record<string, unknown>)[key];
  if (typeof record !== "object" || record === null) {
    throw new ShapeError(`baseline has no ${key} object`);
  }

  const numbers: Record<string, number> = {};
  for (const [name, value] of Object.entries(record)) {
    if (typeof value !== "number" || !Number.isFinite(value)) {
      throw new ShapeError(`baseline ${key}.${name} is not a finite number`);
    }
    numbers[name] = value;
  }
  return numbers;
}

/** Narrow an unknown value into a baseline. */
function asBaseline(source: unknown): Baseline {
  const record = source as Record<string, unknown>;
  const threshold = record["threshold_percent"];
  const benchmark = record["benchmark"];

  if (typeof threshold !== "number" || typeof benchmark !== "string") {
    throw new ShapeError("baseline is missing benchmark or threshold_percent");
  }

  return {
    benchmark,
    threshold_percent: threshold,
    baseline_allocations: numberRecord(source, "baseline_allocations"),
    baseline_median_ns: numberRecord(source, "baseline_median_ns"),
  };
}

/** Compare measurements against the baseline and report. */
function main(): number {
  const baseline = asBaseline(JSON.parse(readFileSync(BASELINE_PATH, "utf8")) as unknown);
  const { best, allocations } = bestMedians();
  const failures: string[] = [];

  for (const [name, baselineMedian] of Object.entries(baseline.baseline_median_ns)) {
    const measured = best[name];
    if (measured === undefined) {
      failures.push(`${name}: not timed`);
      continue;
    }

    const allowed = baselineMedian * (1 + baseline.threshold_percent / 100);
    const ratio = measured / baselineMedian;
    const verdict = measured > allowed ? "REGRESSED" : "ok";
    console.log(
      `${name.padEnd(14)} time   baseline ${String(baselineMedian).padStart(7)} ns  ` +
        `measured ${String(measured).padStart(7)} ns  ratio ${ratio.toFixed(3)}  ${verdict}`,
    );

    if (measured > allowed) {
      failures.push(
        `${name}: ${String(measured)} ns exceeds ${String(Math.round(allowed))} ns ` +
          `(${String(baseline.threshold_percent)}% over baseline)`,
      );
    }
  }

  for (const [name, baselineAllocations] of Object.entries(baseline.baseline_allocations)) {
    const measured = allocations[name];
    if (measured === undefined) {
      failures.push(`${name}: allocations not measured`);
      continue;
    }

    const verdict = measured > baselineAllocations ? "REGRESSED" : "ok";
    console.log(
      `${name.padEnd(14)} allocs baseline ${String(baselineAllocations).padStart(7)}     ` +
        `measured ${String(measured).padStart(7)}     ${verdict}`,
    );

    if (measured > baselineAllocations) {
      failures.push(
        `${name}: ${String(measured)} allocations exceeds baseline ${String(baselineAllocations)}`,
      );
    }
  }

  if (failures.length > 0) {
    console.error(`\nattestation FAILED for ${baseline.benchmark}`);
    for (const failure of failures) {
      console.error(`  ${failure}`);
    }
    return 1;
  }

  console.log(`\nattestation PASSED for ${baseline.benchmark}`);
  return 0;
}

process.exitCode = main();
