const thresholdMilliseconds = 150;
const sampleCount = Number(process.env["SGSS_BENCH_SAMPLES"] ?? "200");
const warmupCount = Number(process.env["SGSS_BENCH_WARMUPS"] ?? "10");
const baseUrl = (process.env["SGSS_API_URL"] ?? "http://127.0.0.1:8080").replace(/\/$/, "");
const datasetId = process.env["SGSS_DATASET_ID"];
const hack = process.env["SGSS_HACK"];
const areaId = process.env["SGSS_AREA_ID"];

if (!Number.isSafeInteger(sampleCount) || sampleCount < 20) {
  throw new Error("SGSS_BENCH_SAMPLES must be an integer of at least 20");
}
if (!Number.isSafeInteger(warmupCount) || warmupCount < 1) {
  throw new Error("SGSS_BENCH_WARMUPS must be a positive integer");
}
if (datasetId === undefined || datasetId.length === 0) {
  throw new Error("SGSS_DATASET_ID is required");
}
if (hack !== "sacred_gold" && hack !== "storm_silver") {
  throw new Error("SGSS_HACK must be sacred_gold or storm_silver");
}
if (areaId === undefined || !/^\d+$/.test(areaId)) {
  throw new Error("SGSS_AREA_ID must be a published numeric area id");
}

const query = new URLSearchParams({ dataset_id: datasetId, hack, fields: "slots" });
const endpoint = `${baseUrl}/api/areas/${areaId}?${query.toString()}`;

const measureRequest = async (): Promise<number> => {
  const started = performance.now();
  const response = await fetch(endpoint, { headers: { accept: "application/json" } });
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new Error(`area detail returned invalid JSON (HTTP ${String(response.status)})`);
  }
  const elapsed = performance.now() - started;
  if (!response.ok) {
    throw new Error(
      `area detail answered HTTP ${String(response.status)}: ${JSON.stringify(body)}`,
    );
  }
  if (typeof body !== "object" || body === null || !("area" in body) || !("encounters" in body)) {
    throw new Error("area detail response did not contain area and encounter data");
  }
  const encounters = body["encounters"];
  if (
    typeof encounters !== "object" ||
    encounters === null ||
    !("slots" in encounters) ||
    !Array.isArray(encounters["slots"]) ||
    encounters["slots"].length === 0
  ) {
    throw new Error("area benchmark requires an encounter table with published slots");
  }
  return elapsed;
};

for (let warmup = 0; warmup < warmupCount; warmup += 1) {
  await measureRequest();
}

const latencies: number[] = [];
for (let sample = 0; sample < sampleCount; sample += 1) {
  latencies.push(await measureRequest());
}
latencies.sort((left, right) => left - right);
const percentileIndex = Math.ceil(0.95 * sampleCount) - 1;
const p95 = latencies[percentileIndex];
if (p95 === undefined) {
  throw new Error("no latency sample was recorded");
}

const meetsBudget = p95 <= thresholdMilliseconds;
console.log(
  JSON.stringify(
    {
      metric: "area_detail_http_p95_ms",
      tier: "local end-to-end HTTP with JSON parsing",
      endpoint,
      warmups: warmupCount,
      samples: sampleCount,
      percentile: "nearest-rank p95",
      p95_ms: Number(p95.toFixed(2)),
      threshold_ms: thresholdMilliseconds,
      meets_budget: meetsBudget,
    },
    null,
    2,
  ),
);
if (!meetsBudget) {
  process.exitCode = 1;
}
