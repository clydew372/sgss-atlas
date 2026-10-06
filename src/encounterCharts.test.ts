import { describe, expect, test } from "bun:test";
import type { CombinedEncounterChartRow } from "./encounterCharts";
import type { AreaDetail, EncounterSlot, Hack, SlotSpecies } from "./api";
import {
  areaChartSlots,
  buildCombinedEncounterCharts as buildCombinedChartProjection,
  buildEncounterCharts as buildChartProjection,
  formatBasisPoints,
  formatLevels,
  sharedTimeRate,
  sourceChartSlot,
} from "./encounterCharts";
import { methodKey } from "./encounterMethods";

const chartSlots = (slots: readonly EncounterSlot[]) => slots.map(sourceChartSlot);

function buildEncounterCharts(slots: readonly EncounterSlot[]) {
  return buildChartProjection(chartSlots(slots));
}

function buildCombinedEncounterCharts(
  entries: readonly { readonly hack: Hack; readonly slots: readonly EncounterSlot[] }[],
) {
  return buildCombinedChartProjection(
    entries.map(({ hack, slots }) => ({ hack, slots: chartSlots(slots) })),
  );
}

describe("combined encounter chart projection for synthetic inputs", () => {
  test("shares identical aggregated facts without summing rates across hacks", () => {
    const first = syntheticSlot({
      slot: 0,
      method: "grass",
      time_of_day: "morning",
      rate_bp: 2000,
      min_level: 2,
      max_level: 2,
    });
    const second = syntheticSlot({ ...first, slot: 1, rate_bp: 500, min_level: 4, max_level: 5 });
    const charts = buildCombinedEncounterCharts([
      {
        hack: "storm_silver",
        slots: [
          { ...first, rate_bp: 1500 },
          { ...second, rate_bp: 1000 },
        ],
      },
      { hack: "sacred_gold", slots: [first, second] },
    ]);
    expect(
      charts[0]?.rows.map((row) => ({
        games: row.games,
        rate: row.cells["morning"]?.rateBp,
        levels: formatLevels(row.cells["morning"]?.levels ?? []),
        night: row.cells["night"],
      })),
    ).toEqual([
      {
        games: ["sacred_gold", "storm_silver"],
        rate: 2500,
        levels: "2, 4–5",
        night: null,
      },
    ]);
  });

  test("keeps differing rates, levels, zero versus absence, and exclusive species hack-specific", () => {
    const make = (id: number, rate: number, level: number, time = "morning") =>
      syntheticSlot({
        slot: id,
        method: "grass",
        time_of_day: time,
        rate_bp: rate,
        min_level: level,
        max_level: level,
        species: syntheticSpecies(id),
      });
    const charts = buildCombinedEncounterCharts([
      {
        hack: "sacred_gold",
        slots: [
          make(2, 1000, 4),
          make(3, 1000, 4),
          make(4, 1000, 4),
          make(4, 0, 4, "night"),
          make(6, 1000, 4),
        ],
      },
      {
        hack: "storm_silver",
        slots: [make(2, 2000, 4), make(3, 1000, 5), make(4, 1000, 4), make(5, 1000, 4)],
      },
    ]);
    const rows = charts[0]?.rows ?? [];
    expect(
      rows.map((row) => [
        row.species.id,
        row.games,
        row.cells["morning"]?.rateBp,
        formatLevels(row.cells["morning"]?.levels ?? []),
        row.cells["night"]?.rateBp ?? null,
      ]),
    ).toEqual([
      [2, ["sacred_gold"], 1000, "4", null],
      [2, ["storm_silver"], 2000, "4", null],
      [3, ["sacred_gold"], 1000, "4", null],
      [3, ["storm_silver"], 1000, "5", null],
      [4, ["sacred_gold"], 1000, "4", 0],
      [4, ["storm_silver"], 1000, "4", null],
      [5, ["storm_silver"], 1000, "4", null],
      [6, ["sacred_gold"], 1000, "4", null],
    ]);
  });

  test("splits unequal time levels and retains exact families, unknown literals, and overlays", () => {
    const make = (time: string, rate: number, min: number, max = min, method = "grass") =>
      syntheticSlot({
        slot: 0,
        method,
        time_of_day: time,
        rate_bp: rate,
        min_level: min,
        max_level: max,
      });
    const slots = [
      make("morning", 10, 2),
      make("day", 20, 4),
      make("all", 30, 2),
      make("__proto__", 40, 8),
      make("night", 50, 6, 6, "surf_swarm"),
    ];
    const charts = buildCombinedEncounterCharts([
      { hack: "storm_silver", slots },
      { hack: "sacred_gold", slots },
    ]);
    expect(charts.map(({ method, timeFamily }) => `${methodKey(method)}/${timeFamily}`)).toEqual([
      "grass/split",
      "grass/all",
      "grass/other",
      "surf_swarm/split",
    ]);
    expect(
      charts[0]?.rows.map((row) => [
        row.games,
        row.cells["morning"]?.rateBp ?? null,
        row.cells["day"]?.rateBp ?? null,
        formatLevels((row.cells["morning"] ?? row.cells["day"])?.levels ?? []),
      ]),
    ).toEqual([
      [["sacred_gold", "storm_silver"], 10, null, "2"],
      [["sacred_gold", "storm_silver"], null, 20, "4"],
    ]);
    expect(charts[1]?.rows[0]?.cells["all"]?.rateBp).toBe(30);
    expect(charts[2]?.rows[0]?.cells["__proto__"]?.rateBp).toBe(40);
    expect(charts[3]?.rows[0]?.cells["night"]?.rateBp).toBe(50);
    expect(buildCombinedEncounterCharts([])).toEqual([]);
    expect(
      buildCombinedEncounterCharts([
        { hack: "sacred_gold", slots: [] },
        { hack: "storm_silver", slots },
      ]).flatMap((chart) => chart.rows.map((row) => row.games)),
    ).toEqual(Array.from({ length: 5 }, () => ["storm_silver"]));
  });

  test("preserves forms and names and keeps game order independent of shuffled inputs", () => {
    const make = (id: number, form: number, name: string) =>
      syntheticSlot({
        slot: id,
        method: "grass",
        time_of_day: "morning",
        rate_bp: 1,
        min_level: 1,
        max_level: 1,
        species: syntheticSpecies(id, form, name),
      });
    const common = [make(1, 0, "Alpha"), make(1, 1, "Alpha"), make(2, 0, "Alpha")];
    const gold = [...common, make(3, 0, "Before")];
    const silver = [...common, make(3, 0, "After")];
    const forward = buildCombinedEncounterCharts([
      { hack: "storm_silver", slots: silver },
      { hack: "sacred_gold", slots: gold },
    ]);
    const reverse = buildCombinedEncounterCharts([
      { hack: "sacred_gold", slots: [...gold].reverse() },
      { hack: "storm_silver", slots: [...silver].reverse() },
    ]);
    expect(forward).toEqual(reverse);
    expect(
      forward[0]?.rows.map((row) => [
        row.species.id,
        row.species.form,
        row.species.name,
        row.games,
      ]),
    ).toEqual([
      [1, 0, "Alpha", ["sacred_gold", "storm_silver"]],
      [1, 1, "Alpha", ["sacred_gold", "storm_silver"]],
      [2, 0, "Alpha", ["sacred_gold", "storm_silver"]],
      [3, 0, "After", ["storm_silver"]],
      [3, 0, "Before", ["sacred_gold"]],
    ]);
  });
});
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
      methodKey(candidate.method) === method &&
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
    expect(buildEncounterCharts(inputs).map((chart) => methodKey(chart.method))).toEqual([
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
    expect(charts.map(({ method }) => methodKey(method))).toEqual([
      "grass",
      "surf",
      "swarm",
      "surf_swarm",
      "night_fishing",
      "meridian_sound",
    ]);
    expect(
      charts.find(({ method }) => methodKey(method) === "meridian_sound")?.rows[0]?.cells["day"]
        ?.slots,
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
      charts
        .filter(({ method }) => methodKey(method) === "grass")
        .map(({ timeFamily }) => timeFamily),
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
    expect(
      firstProjection.map(({ method, timeFamily }) => `${methodKey(method)}/${timeFamily}`),
    ).toEqual(["grass/split", "a_method/all", "z_method/split"]);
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

  test("orders same-method unknown-time charts by their time literal", () => {
    const inputs = ["twilight", "dusk"].map((time_of_day, slot) =>
      syntheticSlot({
        slot,
        method: "grass",
        time_of_day,
        rate_bp: 100,
        min_level: 1,
        max_level: 1,
      }),
    );
    const expected = [["dusk"], ["twilight"]];
    expect(buildEncounterCharts(inputs).map(({ times }) => times)).toEqual(expected);
    expect(buildEncounterCharts([...inputs].reverse()).map(({ times }) => times)).toEqual(expected);
  });
});

describe("shared split-time rate query", () => {
  const cells = (
    rates: Partial<Record<"morning" | "day" | "night", number | null>>,
  ): CombinedEncounterChartRow["cells"] => {
    const result: Record<string, { rateBp: number; levels: never[] } | null> = {};
    for (const [time, rateBp] of Object.entries(rates)) {
      result[time] = rateBp === null ? null : { rateBp, levels: [] };
    }
    return result;
  };

  test("returns one rate only for three present, equal canonical split-time cells", () => {
    const cases: readonly [
      string,
      CombinedEncounterChartRow["cells"],
      "split" | "all" | "other",
      number | null,
    ][] = [
      ["equal published rates", cells({ morning: 1000, day: 1000, night: 1000 }), "split", 1000],
      ["equal explicit zeros", cells({ morning: 0, day: 0, night: 0 }), "split", 0],
      ["unequal rate", cells({ morning: 1000, day: 1001, night: 1000 }), "split", null],
      ["null Morning", cells({ morning: null, day: 1000, night: 1000 }), "split", null],
      ["omitted Morning", cells({ day: 1000, night: 1000 }), "split", null],
      ["null Day", cells({ morning: 1000, day: null, night: 1000 }), "split", null],
      ["null Night", cells({ morning: 1000, day: 1000, night: null }), "split", null],
      ["all-day family", cells({ morning: 1000, day: 1000, night: 1000 }), "all", null],
      ["other-time family", cells({ morning: 1000, day: 1000, night: 1000 }), "other", null],
    ];

    for (const [name, rowCells, timeFamily, expected] of cases) {
      expect(sharedTimeRate({ cells: rowCells }, { timeFamily }), name).toBe(expected);
    }
  });
});

describe("typed Headbutt chart identity", () => {
  test("preserves source/generated key collisions and their aggregated share", () => {
    const species = syntheticSpecies(190, 0, "Aipom");
    const detail: Pick<AreaDetail, "encounters" | "headbutt_encounters"> = {
      encounters: {
        provenance: [],
        slots: [
          syntheticSlot({
            slot: 0,
            method: "headbutt_group_a",
            time_of_day: "all",
            rate_bp: 1000,
            min_level: 10,
            max_level: 12,
            species,
          }),
        ],
      },
      headbutt_encounters: {
        normal_tree_count: 1,
        special_tree_count: 0,
        special_tree_location: null,
        provenance: [],
        groups: [
          {
            group: "a",
            slots: [
              {
                slot: 0,
                rate_bp: 5000,
                species,
                min_level: 10,
                max_level: 12,
              },
            ],
          },
        ],
      },
    };
    const charts = buildChartProjection(areaChartSlots(detail));
    const chart = charts[0];
    if (chart === undefined) throw new Error("Missing collision chart");

    expect(charts).toHaveLength(1);
    expect(methodKey(chart.method)).toBe("headbutt_group_a");
    expect(chart.rows[0]?.cells["all"]?.rateBp).toBe(6000);
    expect(formatBasisPoints(chart.rows[0]?.cells["all"]?.rateBp ?? -1)).toBe("60.00%");
  });
});
