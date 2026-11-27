import { describe, expect, test } from "bun:test";
import type { AreaDetail, DatasetIdentity, EncounterSlot } from "./api";
import {
  areaChartEntry,
  buildCombinedEncounterCharts,
  type CombinedEncounterChart,
  formatBasisPoints,
  formatLevels,
  sharedTimeRate,
} from "./encounterCharts";
import { methodKey } from "./encounterMethods";
import { detail, headbutt, sg, slot, species, ss, zone } from "./fixtures.test";

const charts = (...entries: readonly [DatasetIdentity, AreaDetail][]) =>
  buildCombinedEncounterCharts(
    entries.map(([owner, member]) => areaChartEntry({ dataset: owner, detail: member })),
  );
const slots = (...entries: readonly [DatasetIdentity, readonly EncounterSlot[]][]) =>
  charts(
    ...entries.map(([owner, list]): [DatasetIdentity, AreaDetail] => [
      owner,
      detail(zone(1), list),
    ]),
  );
const families = (list: readonly CombinedEncounterChart[]) =>
  list.map(({ method, timeFamily }) => `${methodKey(method)}/${timeFamily}`);
/** Each row as species id, games, then each time's `rate@levels` or null. */
const rows = (chart: CombinedEncounterChart | undefined) =>
  (chart?.rows ?? []).map(({ species: { id }, games, cells }) => [
    id,
    games.join("+"),
    ...(chart?.times ?? []).map((time) => {
      const cell = cells[time];
      return cell == null ? null : `${cell.rateBp}@${formatLevels(cell.levels)}`;
    }),
  ]);

describe("one hack's encounter charts", () => {
  test("same-cell shares sum, levels unite across gaps, zero stays distinct from absent", () => {
    const at = (id: number, min_level: number, max_level = min_level) =>
      slot({ species: species(id), min_level, max_level });
    const [chart, ...rest] = slots([
      sg,
      [
        slot({ rate_bp: 500, min_level: 4, max_level: 5 }),
        slot({ rate_bp: 2000, min_level: 2, max_level: 2 }),
        at(26, 4, 5),
        at(26, 1, 3),
        at(27, 1),
        at(27, 3),
        at(27, 4),
        slot({ time_of_day: "night", rate_bp: 0, species: species(28) }),
      ],
    ]);
    expect(rest).toEqual([]);
    expect(chart?.times).toEqual(["morning", "day", "night"]);
    expect(rows(chart)).toEqual([
      [25, "sacred_gold", "2500@2, 4–5", null, null],
      [26, "sacred_gold", "2000@1–5", null, null],
      [27, "sacred_gold", "3000@1, 3–4", null, null],
      [28, "sacred_gold", null, null, "0@5"],
    ]);
    expect([0, 1, 2500, 9999].map(formatBasisPoints)).toEqual([
      "0.00%",
      "0.01%",
      "25.00%",
      "99.99%",
    ]);
  });

  test("methods follow the table order, unknown codes after it in code-point order", () => {
    const methods = [
      "toString",
      "pastoral_sound",
      "meridian_sound",
      "meridian_sound",
      "night_fishing",
      "surf_swarm",
      "swarm",
      "super_rod",
      "good_rod",
      "old_rod",
      "surf",
      "rock_smash",
      "building",
      "cave",
      "grass",
      "__proto__",
      "constructor",
    ];
    const list = charts([
      sg,
      detail(
        zone(1),
        [
          slot({ time_of_day: "all" }),
          ...methods.map((method, index) => slot({ slot: index, method })),
        ],
        headbutt("The hill trees.", ["c", "Heracross"], ["b", "Pineco"], ["a", "Aipom"]),
      ),
    ]);
    expect(families(list)).toEqual([
      "grass/split",
      "grass/all",
      "cave/split",
      "building/split",
      "rock_smash/split",
      "headbutt_group_a/all",
      "headbutt_group_b/all",
      '["headbutt_group_c","The hill trees."]/all',
      "surf/split",
      "old_rod/split",
      "good_rod/split",
      "super_rod/split",
      "swarm/split",
      "surf_swarm/split",
      "night_fishing/split",
      "meridian_sound/split",
      "pastoral_sound/split",
      "__proto__/split",
      "constructor/split",
      "toString/split",
    ]);
    expect(rows(list[15])).toEqual([[25, "sacred_gold", "2000@5", null, null]]);
  });
});

describe("charts paired across hacks", () => {
  test("identical facts share one row; rates are never summed across hacks", () => {
    const pair = [
      slot({ rate_bp: 2000, min_level: 2, max_level: 2 }),
      slot({ rate_bp: 500, min_level: 4 }),
    ];
    expect(rows(slots([ss, pair], [sg, pair])[0])).toEqual([
      [25, "sacred_gold+storm_silver", "2500@2, 4–5", null, null],
    ]);
  });

  test("a differing rate, level, zero or species keeps each hack's row separate", () => {
    const make = (
      id: number,
      rate_bp: number,
      min_level: number,
      time_of_day: EncounterSlot["time_of_day"] = "morning",
    ) => slot({ species: species(id), rate_bp, min_level, max_level: min_level, time_of_day });
    const [chart] = slots(
      [
        sg,
        [
          make(2, 1000, 4),
          make(3, 1000, 4),
          make(4, 1000, 4),
          make(4, 0, 4, "night"),
          make(6, 1000, 4),
        ],
      ],
      [ss, [make(2, 2000, 4), make(3, 1000, 5), make(4, 1000, 4), make(5, 1000, 4)]],
    );
    expect(rows(chart)).toEqual([
      [2, "sacred_gold", "1000@4", null, null],
      [2, "storm_silver", "2000@4", null, null],
      [3, "sacred_gold", "1000@4", null, null],
      [3, "storm_silver", "1000@5", null, null],
      [4, "sacred_gold", "1000@4", null, "0@4"],
      [4, "storm_silver", "1000@4", null, null],
      [5, "storm_silver", "1000@4", null, null],
      [6, "sacred_gold", "1000@4", null, null],
    ]);
  });

  test("a species row splits where its periods' levels differ", () => {
    const list = [
      slot({ min_level: 2, max_level: 2 }),
      slot({ time_of_day: "day", rate_bp: 2000, min_level: 4 }),
    ];
    const paired = slots([sg, list], [ss, list]);
    expect(rows(paired[0])).toEqual([
      [25, "sacred_gold+storm_silver", "1000@2", null, null],
      [25, "sacred_gold+storm_silver", null, "2000@4–5", null],
    ]);
    expect(slots([sg, list.toReversed()], [ss, list.toReversed()])).toEqual(paired);
    expect(rows(slots([sg, []], [ss, list])[0]).map(([, games]) => games)).toEqual([
      "storm_silver",
      "storm_silver",
    ]);
    expect(charts()).toEqual([]);
  });

  test("forms and names stay distinct and input order never changes the result", () => {
    const named = (id: number, form: number, name: string) =>
      slot({ species: species(id, form, name) });
    const common = [named(1, 0, "Alpha"), named(1, 1, "Alpha"), named(2, 0, "Alpha")];
    const gold = [...common, named(3, 0, "Before")];
    const silver = [...common, named(3, 0, "After")];
    const forward = slots([ss, silver], [sg, gold]);
    expect(slots([sg, gold.toReversed()], [ss, silver.toReversed()])).toEqual(forward);
    expect(
      forward[0]?.rows.map(({ species: { id, form, name }, games }) => [
        id,
        form,
        name,
        games.join("+"),
      ]),
    ).toEqual([
      [1, 0, "Alpha", "sacred_gold+storm_silver"],
      [1, 1, "Alpha", "sacred_gold+storm_silver"],
      [2, 0, "Alpha", "sacred_gold+storm_silver"],
      [3, 0, "After", "storm_silver"],
      [3, 0, "Before", "sacred_gold"],
    ]);
  });
});

test("a shared split-time rate needs Morning, Day and Night present and equal", () => {
  const share = (rates: readonly (number | null)[], timeFamily: "split" | "all" = "split") =>
    sharedTimeRate(
      {
        cells: Object.fromEntries(
          ["morning", "day", "night"].map((time, index) => {
            const rateBp = rates[index];
            return [time, rateBp == null ? null : { rateBp, levels: [] }];
          }),
        ),
      },
      { timeFamily },
    );
  expect(share([1000, 1000, 1000])).toBe(1000);
  expect(share([0, 0, 0])).toBe(0);
  expect(share([1000, 1000, 1000], "all")).toBeNull();
  for (const rates of [
    [1000, 1001, 1000],
    [null, 1000, 1000],
    [1000, null, 1000],
    [1000, 1000, null],
  ]) {
    expect(share(rates)).toBeNull();
  }
});
