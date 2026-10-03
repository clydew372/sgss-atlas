import { describe, expect, test } from "bun:test";
import type { EncounterSlot, SlotSpecies } from "./api";
import { buildEncounterCharts, formatBasisPoints, formatLevels } from "./encounterCharts";

const syntheticSpecies = (id: number, form = 0, name = `Species ${id}`): SlotSpecies => ({
  id,
  form,
  name,
  provenance: [{ field: "synthetic test source", origin: "synthetic fixture" }],
});

const syntheticSlot = (
  overrides: Partial<EncounterSlot> &
    Pick<EncounterSlot, "slot" | "method" | "time_of_day" | "rate_bp" | "min_level" | "max_level">,
): EncounterSlot => ({
  slot: overrides.slot,
  method: overrides.method,
  time_of_day: overrides.time_of_day,
  rate_bp: overrides.rate_bp,
  species: overrides.species ?? syntheticSpecies(16),
  min_level: overrides.min_level,
  max_level: overrides.max_level,
});

function chartFor(
  slots: readonly EncounterSlot[],
  method: string,
  timeFamily: "split" | "all" | "other",
  time?: string,
) {
  const chart = buildEncounterCharts(slots).find(
    (candidate) =>
      candidate.method === method &&
      candidate.timeFamily === timeFamily &&
      (time === undefined || candidate.times.includes(time)),
  );
  if (chart === undefined)
    throw new Error(`Missing synthetic chart ${method}/${timeFamily}/${time ?? ""}`);
  return chart;
}

describe("encounter chart projection for synthetic inputs", () => {
  test("keeps prototype-named unfamiliar methods after known encounter methods", () => {
    const inputs = ["constructor", "grass", "toString", "__proto__"].map((method, slot) =>
      syntheticSlot({
        slot,
        method,
        time_of_day: "all",
        rate_bp: 2500,
        min_level: 5,
        max_level: 5,
      }),
    );
    expect(buildEncounterCharts(inputs).map((chart) => chart.method)).toEqual([
      "grass",
      "__proto__",
      "constructor",
      "toString",
    ]);
  });

  test("aggregates same-cell shares and retains distinct gapped levels", () => {
    const species = syntheticSpecies(16);
    const inputs = [
      syntheticSlot({
        slot: 2,
        method: "grass",
        time_of_day: "morning",
        rate_bp: 500,
        min_level: 4,
        max_level: 5,
        species,
      }),
      syntheticSlot({
        slot: 1,
        method: "grass",
        time_of_day: "morning",
        rate_bp: 2000,
        min_level: 2,
        max_level: 2,
        species,
      }),
      syntheticSlot({
        slot: 4,
        method: "grass",
        time_of_day: "day",
        rate_bp: 1000,
        min_level: 3,
        max_level: 3,
        species,
      }),
    ];
    const charts = buildEncounterCharts(inputs);

    const row = chartFor(inputs, "grass", "split").rows[0];
    expect(row).toBeDefined();
    expect(row?.cells["morning"]?.rateBp).toBe(2500);
    expect(formatBasisPoints(row?.cells["morning"]?.rateBp ?? -1)).toBe("25.00%");
    expect(formatLevels(row?.cells["morning"]?.levels ?? [])).toBe("2, 4–5");
    expect(row?.cells["morning"]?.slots.map((slot) => slot.slot)).toEqual([1, 2]);
    expect(row?.cells["day"]?.rateBp).toBe(1000);
    expect(formatLevels(row?.cells["day"]?.levels ?? [])).toBe("3");
    expect(row?.cells["night"]).toBeNull();
    expect(charts[0]?.times).toEqual(["morning", "day", "night"]);
  });

  test("keeps an explicit zero-rate slot distinct from a missing cell", () => {
    const result = buildEncounterCharts([
      syntheticSlot({
        slot: 0,
        method: "surf",
        time_of_day: "night",
        rate_bp: 0,
        min_level: 1,
        max_level: 1,
      }),
    ]);
    const row = chartFor(
      [
        syntheticSlot({
          slot: 0,
          method: "surf",
          time_of_day: "night",
          rate_bp: 0,
          min_level: 1,
          max_level: 1,
        }),
      ],
      "surf",
      "split",
    ).rows[0];
    expect(row?.cells["night"]?.rateBp).toBe(0);
    expect(formatBasisPoints(row?.cells["night"]?.rateBp ?? -1)).toBe("0.00%");
    expect(row?.cells["morning"]).toBeNull();
    expect(result).toHaveLength(1);
  });

  test("preserves partial radio shares and separates exact methods", () => {
    const species = syntheticSpecies(25);
    const sources = [
      syntheticSlot({
        slot: 0,
        method: "meridian_sound",
        time_of_day: "day",
        rate_bp: 1000,
        min_level: 12,
        max_level: 12,
        species,
      }),
      syntheticSlot({
        slot: 1,
        method: "meridian_sound",
        time_of_day: "day",
        rate_bp: 1000,
        min_level: 12,
        max_level: 12,
        species,
      }),
      ...["grass", "surf", "swarm", "surf_swarm", "night_fishing"].map((method, slot) =>
        syntheticSlot({
          slot,
          method,
          time_of_day: "day",
          rate_bp: 1000,
          min_level: 12,
          max_level: 12,
          species,
        }),
      ),
    ];
    const charts = buildEncounterCharts(sources);
    expect(chartFor(sources, "meridian_sound", "split").rows[0]?.cells["day"]?.rateBp).toBe(2000);
    expect(charts.map(({ method }) => method)).toEqual([
      "grass",
      "surf",
      "swarm",
      "surf_swarm",
      "night_fishing",
      "meridian_sound",
    ]);
    expect(
      charts.find(({ method }) => method === "meridian_sound")?.rows[0]?.cells["day"]?.slots,
    ).toHaveLength(2);
  });

  test("separates all-day cells, same-name IDs, forms, and unknown time families", () => {
    const inputs = [
      syntheticSlot({
        slot: 1,
        method: "grass",
        time_of_day: "all",
        rate_bp: 8000,
        min_level: 1,
        max_level: 2,
        species: syntheticSpecies(1, 0, "Same"),
      }),
      syntheticSlot({
        slot: 0,
        method: "grass",
        time_of_day: "morning",
        rate_bp: 500,
        min_level: 3,
        max_level: 3,
        species: syntheticSpecies(1, 0, "Same"),
      }),
      syntheticSlot({
        slot: 2,
        method: "grass",
        time_of_day: "morning",
        rate_bp: 600,
        min_level: 4,
        max_level: 4,
        species: syntheticSpecies(2, 0, "Same"),
      }),
      syntheticSlot({
        slot: 3,
        method: "grass",
        time_of_day: "morning",
        rate_bp: 700,
        min_level: 5,
        max_level: 5,
        species: syntheticSpecies(1, 1, "Same"),
      }),
      syntheticSlot({
        slot: 4,
        method: "grass",
        time_of_day: "dusk",
        rate_bp: 900,
        min_level: 6,
        max_level: 6,
        species: syntheticSpecies(3),
      }),
      syntheticSlot({
        slot: 5,
        method: "mystery_method",
        time_of_day: "twilight",
        rate_bp: 1,
        min_level: 1,
        max_level: 1,
        species: syntheticSpecies(4),
      }),
    ];
    const charts = buildEncounterCharts(inputs);
    expect(
      charts.filter(({ method }) => method === "grass").map(({ timeFamily }) => timeFamily),
    ).toEqual(["split", "all", "other"]);
    expect(chartFor(inputs, "grass", "all").rows[0]?.cells["all"]?.rateBp).toBe(8000);
    expect(chartFor(inputs, "grass", "split").rows).toHaveLength(3);
    expect(chartFor(inputs, "grass", "other", "dusk").rows[0]?.species.id).toBe(3);
    expect(chartFor(inputs, "mystery_method", "other", "twilight").rows[0]?.species.id).toBe(4);
    expect(formatBasisPoints(1)).toBe("0.01%");
    expect(formatBasisPoints(9999)).toBe("99.99%");
    expect(
      formatLevels([
        { min: 1, max: 1 },
        { min: 100, max: 100 },
      ]),
    ).toBe("1, 100");
  });

  test("sorts charts, cells, and slots deterministically without mutating input", () => {
    const unsorted = [
      syntheticSlot({
        slot: 3,
        method: "z_method",
        time_of_day: "night",
        rate_bp: 10,
        min_level: 4,
        max_level: 4,
        species: syntheticSpecies(10),
      }),
      syntheticSlot({
        slot: 2,
        method: "grass",
        time_of_day: "night",
        rate_bp: 20,
        min_level: 4,
        max_level: 5,
        species: syntheticSpecies(2),
      }),
      syntheticSlot({
        slot: 1,
        method: "grass",
        time_of_day: "morning",
        rate_bp: 30,
        min_level: 2,
        max_level: 2,
        species: syntheticSpecies(2),
      }),
      syntheticSlot({
        slot: 0,
        method: "a_method",
        time_of_day: "all",
        rate_bp: 40,
        min_level: 1,
        max_level: 1,
        species: syntheticSpecies(1),
      }),
    ];
    const untouchedOrder = [...unsorted];
    const firstProjection = buildEncounterCharts(unsorted);
    const secondProjection = buildEncounterCharts([...unsorted].reverse());
    expect(firstProjection).toEqual(secondProjection);
    expect(unsorted).toEqual(untouchedOrder);
    expect(firstProjection.map(({ method, timeFamily }) => `${method}/${timeFamily}`)).toEqual([
      "grass/split",
      "a_method/all",
      "z_method/split",
    ]);
    expect(chartFor(unsorted, "grass", "split").rows[0]?.cells["night"]?.slots[0]?.slot).toBe(2);
    expect(buildEncounterCharts([])).toEqual([]);
    expect(
      formatLevels(
        chartFor(
          [
            syntheticSlot({
              slot: 0,
              method: "grass",
              time_of_day: "morning",
              rate_bp: 1,
              min_level: 1,
              max_level: 3,
            }),
            syntheticSlot({
              slot: 1,
              method: "grass",
              time_of_day: "morning",
              rate_bp: 1,
              min_level: 4,
              max_level: 5,
            }),
          ],
          "grass",
          "split",
        ).rows[0]?.cells["morning"]?.levels ?? [],
      ),
    ).toBe("1–5");
  });
});
