/**
 * Shared measurement plumbing for the response-encoding benchmark.
 *
 * Used by `bench-attest.ts` (read-only comparison) and `bench-baseline.ts`
 * (baseline regeneration). Kept separate so the attester itself never writes
 * the baseline it checks against.
 */

/** Timed runs; the minimum median across runs is compared. */
export const RUNS = 3;

/** One strategy's timing distribution as reported by the harness. */
export interface StrategyTiming {
  readonly allocations: number;
  readonly median_ns: number;
  readonly p95_ns: number;
  readonly iterations: number;
}

/** The harness receipt. */
export interface Receipt {
  readonly benchmark: string;
  readonly areas: number;
  readonly iterations: number;
  readonly payload_bytes: number;
  readonly strategies: Readonly<Record<string, StrategyTiming>>;
}

/** Failure raised when a value does not have the expected shape. */
export class ShapeError extends Error {}

/** Read a number field, rejecting anything else. */
function numberField(source: unknown, key: string): number {
  if (typeof source !== "object" || source === null) {
    throw new ShapeError(`expected an object where ${key} lives`);
  }
  const value = (source as Record<string, unknown>)[key];
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new ShapeError(`field ${key} is not a finite number`);
  }
  return value;
}

/** Read a string field, rejecting anything else. */
function stringField(source: unknown, key: string): string {
  if (typeof source !== "object" || source === null) {
    throw new ShapeError(`expected an object where ${key} lives`);
  }
  const value = (source as Record<string, unknown>)[key];
  if (typeof value !== "string") {
    throw new ShapeError(`field ${key} is not a string`);
  }
  return value;
}

/** Narrow an unknown value into a benchmark receipt. */
export function asReceipt(source: unknown): Receipt {
  const strategiesSource = (source as Record<string, unknown>)["strategies"];
  if (typeof strategiesSource !== "object" || strategiesSource === null) {
    throw new ShapeError("receipt has no strategies object");
  }

  const strategies: Record<string, StrategyTiming> = {};
  for (const [name, timing] of Object.entries(strategiesSource)) {
    strategies[name] = {
      allocations: numberField(timing, "allocations"),
      median_ns: numberField(timing, "median_ns"),
      p95_ns: numberField(timing, "p95_ns"),
      iterations: numberField(timing, "iterations"),
    };
  }

  return {
    benchmark: stringField(source, "benchmark"),
    areas: numberField(source, "areas"),
    iterations: numberField(source, "iterations"),
    payload_bytes: numberField(source, "payload_bytes"),
    strategies,
  };
}

/** Run the benchmark once and return its receipt. */
export function runBenchmark(): Receipt {
  const result = Bun.spawnSync(["cargo", "bench", "-q", "-p", "sgss-bench", "--bench", "encode"], {
    stdout: "pipe",
    stderr: "inherit",
  });

  if (!result.success) {
    throw new ShapeError(`cargo bench exited ${String(result.exitCode)}`);
  }

  const lines = result.stdout
    .toString()
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.startsWith("{"));

  const last = lines.at(-1);
  if (last === undefined) {
    throw new ShapeError("cargo bench printed no JSON receipt");
  }

  return asReceipt(JSON.parse(last) as unknown);
}

/** Run the benchmark `RUNS` times and keep the best median per strategy. */
export function bestMedians(): {
  readonly receipt: Receipt;
  readonly best: Record<string, number>;
  readonly allocations: Record<string, number>;
} {
  const best: Record<string, number> = {};
  const allocations: Record<string, number> = {};
  let latest: Receipt | undefined;

  for (let run = 0; run < RUNS; run += 1) {
    const receipt = runBenchmark();
    latest = receipt;
    for (const [name, timing] of Object.entries(receipt.strategies)) {
      const previous = best[name];
      best[name] = previous === undefined ? timing.median_ns : Math.min(previous, timing.median_ns);

      const previousAllocations = allocations[name];
      allocations[name] =
        previousAllocations === undefined
          ? timing.allocations
          : Math.max(previousAllocations, timing.allocations);
    }
  }

  if (latest === undefined) {
    throw new ShapeError("no benchmark run completed");
  }

  return { receipt: latest, best, allocations };
}
