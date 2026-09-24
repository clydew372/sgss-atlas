//! Response-encoding benchmark.
//!
//! Run with `cargo bench -p sgss-bench --bench encode`. Writes one JSON receipt
//! to stdout; `scripts/bench-attest.ts` checks it against the committed
//! baseline. Exits non-zero when a measurement cannot be taken.
//!
//! Two metrics are reported per strategy:
//!
//! * `allocations` — how many allocations the strategy performs over a fixed
//!   number of calls. The gate rejects counts above the baseline.
//! * `median_ns` / `p95_ns` — wall-clock timing. Reported as evidence for the
//!   design decision; timing on an unpinned machine has a noise floor, so the
//!   gate only rejects a gross regression here.
//!
//! Every strategy is warmed before any of them is timed or counted. Measuring
//! the first strategy on a cold process charges it for page faults and
//! allocator growth that later strategies never pay, which is a measurement
//! artefact rather than a property of the strategy.

use std::alloc::System;
use std::hint::black_box;
use std::process::ExitCode;
use std::time::Instant;

use sgss_bench::{
    Area, encode_into_buffer, encode_per_record, encode_whole_string, synthetic_areas,
};
use stats_alloc::{INSTRUMENTED_SYSTEM, Region, StatsAlloc};

/// Counting global allocator for this benchmark binary only.
#[global_allocator]
static ALLOCATOR: &StatsAlloc<System> = &INSTRUMENTED_SYSTEM;

/// Synthetic payload size, chosen to keep fixed overhead from dominating.
const AREAS: usize = 256;

/// Timed iterations per strategy, after the shared warm-up pass.
const ITERATIONS: usize = 200;

/// Discarded warm-up iterations per strategy.
const WARMUP_ITERATIONS: usize = 50;

/// One strategy's timing distribution, in nanoseconds.
#[derive(Debug, Clone, Copy)]
struct Samples {
    /// Median elapsed time across the samples, in nanoseconds.
    median_ns: u128,
    /// 95th-percentile elapsed time across the samples, in nanoseconds.
    p95_ns: u128,
    /// Number of samples used to compute both percentiles.
    iterations: usize,
}

/// Select the zero-based index `floor(len * percent / 100)`, capped at the last item.
/// The input slice must already be sorted.
fn percentile(sorted: &[u128], percent: usize) -> Option<u128> {
    let last = sorted.len().checked_sub(1)?;
    let index = sorted
        .len()
        .saturating_mul(percent)
        .saturating_div(100)
        .min(last);
    sorted.get(index).copied()
}

/// Summarize elapsed-time samples as their median and 95th percentile.
fn summarize(mut samples: Vec<u128>) -> Option<Samples> {
    samples.sort_unstable();
    Some(Samples {
        median_ns: percentile(&samples, 50)?,
        p95_ns: percentile(&samples, 95)?,
        iterations: samples.len(),
    })
}

/// Measure one strategy over `ITERATIONS` calls and summarize its elapsed times.
fn measure(mut body: impl FnMut()) -> Option<Samples> {
    let mut samples = Vec::with_capacity(ITERATIONS);
    for _ in 0..ITERATIONS {
        let start = Instant::now();
        body();
        samples.push(start.elapsed().as_nanos());
    }

    summarize(samples)
}

/// Count allocations made by one strategy over `ITERATIONS` calls.
fn count_allocations(mut body: impl FnMut()) -> usize {
    let region = Region::new(&INSTRUMENTED_SYSTEM);
    for _ in 0..ITERATIONS {
        body();
    }
    region.change().allocations
}

/// Exercise every strategy so no strategy is measured on a cold process.
fn warm(areas: &[Area], buffer: &mut Vec<u8>) {
    for _ in 0..WARMUP_ITERATIONS {
        black_box(encode_whole_string(areas).is_ok());
        black_box(encode_into_buffer(buffer, areas).is_ok());
        black_box(encode_per_record(areas).is_ok());
    }
}

#[expect(
    clippy::print_stdout,
    clippy::print_stderr,
    reason = "a benchmark harness reports its receipt and its failures on the standard streams"
)]
fn main() -> ExitCode {
    let areas: Vec<Area> = synthetic_areas(AREAS);
    let mut buffer: Vec<u8> = Vec::new();
    warm(&areas, &mut buffer);

    let Some(whole) = measure(|| {
        black_box(encode_whole_string(black_box(&areas)).is_ok());
    }) else {
        eprintln!("failed to time whole-string encoding");
        return ExitCode::FAILURE;
    };
    let Some(buffered) = measure(|| {
        black_box(encode_into_buffer(&mut buffer, black_box(&areas)).is_ok());
    }) else {
        eprintln!("failed to time buffer encoding");
        return ExitCode::FAILURE;
    };
    let Some(per_record) = measure(|| {
        black_box(encode_per_record(black_box(&areas)).is_ok());
    }) else {
        eprintln!("failed to time per-record encoding");
        return ExitCode::FAILURE;
    };

    let whole_allocations = count_allocations(|| {
        black_box(encode_whole_string(black_box(&areas)).is_ok());
    });
    let buffered_allocations = count_allocations(|| {
        black_box(encode_into_buffer(&mut buffer, black_box(&areas)).is_ok());
    });
    let per_record_allocations = count_allocations(|| {
        black_box(encode_per_record(black_box(&areas)).is_ok());
    });

    let payload_bytes = buffer.len();
    let receipt = serde_json::json!({
        "benchmark": "encode",
        "areas": AREAS,
        "iterations": ITERATIONS,
        "payload_bytes": payload_bytes,
        "strategies": {
            "whole_string": {
                "allocations": whole_allocations,
                "median_ns": whole.median_ns,
                "p95_ns": whole.p95_ns,
                "iterations": whole.iterations,
            },
            "into_buffer": {
                "allocations": buffered_allocations,
                "median_ns": buffered.median_ns,
                "p95_ns": buffered.p95_ns,
                "iterations": buffered.iterations,
            },
            "per_record": {
                "allocations": per_record_allocations,
                "median_ns": per_record.median_ns,
                "p95_ns": per_record.p95_ns,
                "iterations": per_record.iterations,
            },
        }
    });

    println!("{receipt}");
    ExitCode::SUCCESS
}
