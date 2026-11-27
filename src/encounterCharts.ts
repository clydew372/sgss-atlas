import type { EncounterSlot, Hack, SlotSpecies } from "./api";
import { compareMethods, compareText, methodKey, type ChartMethod } from "./encounterMethods";
import { compareHacks } from "./hacks";
import type { DatasetAreaDetail } from "./locationPages";

export const SPLIT_TIMES = ["morning", "day", "night"] as const;
export type EncounterTimeView = (typeof SPLIT_TIMES)[number] | "compare";
type TimeFamily = "split" | "all";

export interface ChartSlot extends Omit<EncounterSlot, "method"> {
  readonly method: ChartMethod;
}

export interface LevelInterval {
  readonly min: number;
  readonly max: number;
}

export interface EncounterChartCell {
  readonly rateBp: number;
  readonly levels: readonly LevelInterval[];
}

export interface EncounterChartRow {
  readonly species: SlotSpecies;
  readonly cells: Readonly<Record<string, EncounterChartCell | null>>;
}

/** One method's slots in one time family: Morning/Day/Night, or all day. */
export interface EncounterChart {
  readonly method: ChartMethod;
  readonly timeFamily: TimeFamily;
  readonly times: readonly string[];
  readonly rows: readonly EncounterChartRow[];
}

export interface CombinedEncounterChartRow {
  readonly species: Pick<SlotSpecies, "id" | "form" | "name">;
  readonly cells: Readonly<Record<string, EncounterChartCell | null>>;
  readonly games: readonly Hack[];
}

export interface CombinedEncounterChart extends Omit<EncounterChart, "rows"> {
  readonly rows: readonly CombinedEncounterChartRow[];
}

export function sourceChartSlot(slot: EncounterSlot): ChartSlot {
  return { ...slot, method: { kind: "source", code: slot.method } };
}

/**
 * A member's source slots plus each Headbutt group as an all-day method. Group C
 * is the producer's special-tree table, so it alone carries the tree location.
 */
export function areaChartEntry({ dataset, detail }: DatasetAreaDetail): {
  readonly hack: Hack;
  readonly slots: readonly ChartSlot[];
} {
  const headbutt = detail.headbutt_encounters;
  const headbuttSlots =
    headbutt === null
      ? []
      : headbutt.groups.flatMap(({ group, slots }) => {
          const treeLocation = group === "c" ? headbutt.special_tree_location : null;
          const method: ChartMethod = { kind: "headbutt", group, treeLocation };
          return slots.map((slot) => ({
            ...slot,
            method,
            time_of_day: "all" as const,
            species: { ...slot.species, form: 0 },
          }));
        });
  return {
    hack: dataset.game.hack,
    slots: [...(detail.encounters?.slots ?? []).map(sourceChartSlot), ...headbuttSlots],
  };
}

/** The shared split-time rate, only when Morning, Day and Night are all present and equal. */
export function sharedTimeRate(
  row: Pick<CombinedEncounterChartRow, "cells">,
  chart: Pick<CombinedEncounterChart, "timeFamily">,
): number | null {
  const rate = row.cells["morning"]?.rateBp;
  return chart.timeFamily === "split" &&
    rate !== undefined &&
    row.cells["day"]?.rateBp === rate &&
    row.cells["night"]?.rateBp === rate
    ? rate
    : null;
}

export function formatLevels(levels: readonly LevelInterval[]): string {
  return levels.map(({ min, max }) => (min === max ? String(min) : `${min}–${max}`)).join(", ");
}

export function formatBasisPoints(rateBp: number): string {
  return `${Math.floor(rateBp / 100)}.${String(rateBp % 100).padStart(2, "0")}%`;
}

/** A chart's identity: method and time family. */
export function chartIdentity(chart: Pick<EncounterChart, "method" | "timeFamily">): string {
  return JSON.stringify([methodKey(chart.method), chart.timeFamily]);
}

/** Split-time charts precede the same method's all-day chart. */
function compareCharts(
  left: Pick<EncounterChart, "method" | "timeFamily">,
  right: Pick<EncounterChart, "method" | "timeFamily">,
): number {
  return (
    compareMethods(left.method, right.method) ||
    Number(left.timeFamily === "all") - Number(right.timeFamily === "all")
  );
}

/** Merge overlapping and adjacent level ranges; gaps stay separate. */
function levelUnion(slots: readonly ChartSlot[]): LevelInterval[] {
  const ordered = slots
    .map(({ min_level, max_level }) => ({ min: min_level, max: max_level }))
    .sort((left, right) => left.min - right.min || left.max - right.max);
  const merged: LevelInterval[] = [];
  for (const interval of ordered) {
    const previous = merged.at(-1);
    if (previous === undefined || interval.min > previous.max + 1) merged.push(interval);
    else
      merged[merged.length - 1] = { min: previous.min, max: Math.max(previous.max, interval.max) };
  }
  return merged;
}

function getOrCreate<K, V>(map: Map<K, V>, key: K, create: () => V): V {
  const existing = map.get(key);
  if (existing !== undefined) return existing;
  const created = create();
  map.set(key, created);
  return created;
}

/** Group one hack's slots into charts, summing same-cell shares and uniting their levels. */
export function buildEncounterCharts(slots: readonly ChartSlot[]): readonly EncounterChart[] {
  type SlotRow = { species: SlotSpecies; cells: Map<string, ChartSlot[]> };
  const charts = new Map<string, Omit<EncounterChart, "rows"> & { rows: Map<string, SlotRow> }>();
  for (const slot of slots) {
    const timeFamily: TimeFamily = slot.time_of_day === "all" ? "all" : "split";
    const times = timeFamily === "split" ? SPLIT_TIMES : ["all"];
    const shape = { method: slot.method, timeFamily, times };
    const chart = getOrCreate(charts, chartIdentity(shape), () => ({
      ...shape,
      rows: new Map<string, SlotRow>(),
    }));
    const speciesKey = `${slot.species.id}:${slot.species.form}`;
    const row = getOrCreate(chart.rows, speciesKey, () => ({
      species: slot.species,
      cells: new Map<string, ChartSlot[]>(),
    }));
    getOrCreate(row.cells, slot.time_of_day, () => []).push(slot);
  }
  return [...charts.values()].sort(compareCharts).map(({ rows, ...chart }) => ({
    ...chart,
    rows: [...rows.values()]
      .sort(
        (left, right) =>
          left.species.id - right.species.id || left.species.form - right.species.form,
      )
      .map(({ species, cells }) => ({
        species,
        cells: Object.fromEntries(
          chart.times.map((time) => {
            const cellSlots = cells.get(time);
            const cell =
              cellSlots === undefined
                ? null
                : {
                    rateBp: cellSlots.reduce((sum, { rate_bp }) => sum + rate_bp, 0),
                    levels: levelUnion(cellSlots),
                  };
            return [time, cell];
          }),
        ),
      })),
  }));
}

type RowFacts = Omit<CombinedEncounterChartRow, "games">;

/** Split a species row wherever its periods' levels differ, so each row has one Levels value. */
function displayRows(chart: EncounterChart): readonly RowFacts[] {
  return chart.rows.flatMap(({ species: { id, form, name }, cells }) => {
    const byLevels = new Map<string, Record<string, EncounterChartCell | null>>();
    for (const time of chart.times) {
      const cell = cells[time];
      if (cell == null) continue;
      const row = getOrCreate(byLevels, formatLevels(cell.levels), () =>
        Object.fromEntries(chart.times.map((key) => [key, null])),
      );
      row[time] = cell;
    }
    return [...byLevels.values()].map((rowCells) => ({
      species: { id, form, name },
      cells: rowCells,
    }));
  });
}

function rowIdentity(row: RowFacts, times: readonly string[]): string {
  const { id, form, name } = row.species;
  const cells = times.map((time) => {
    const cell = row.cells[time] ?? null;
    return cell === null ? null : [cell.rateBp, cell.levels.map(({ min, max }) => [min, max])];
  });
  return JSON.stringify([id, form, name, cells]);
}

/** Pair the hacks' charts: a row with identical facts in both hacks is shown once with both games. */
export function buildCombinedEncounterCharts(
  entries: readonly { readonly hack: Hack; readonly slots: readonly ChartSlot[] }[],
): readonly CombinedEncounterChart[] {
  type SharedRow = RowFacts & { games: Hack[] };
  const charts = new Map<string, Omit<EncounterChart, "rows"> & { rows: Map<string, SharedRow> }>();
  const entriesInHackOrder = [...entries].sort((left, right) =>
    compareHacks(left.hack, right.hack),
  );
  for (const { hack, slots } of entriesInHackOrder) {
    for (const { rows, ...chart } of buildEncounterCharts(slots)) {
      const combined = getOrCreate(charts, chartIdentity(chart), () => ({
        ...chart,
        rows: new Map<string, SharedRow>(),
      }));
      for (const row of displayRows({ ...chart, rows })) {
        const shared = getOrCreate(combined.rows, rowIdentity(row, chart.times), () => ({
          ...row,
          games: [],
        }));
        if (!shared.games.includes(hack)) shared.games.push(hack);
      }
    }
  }
  return [...charts.values()].sort(compareCharts).map(({ rows, ...chart }) => ({
    ...chart,
    rows: [...rows.values()].sort(
      (left, right) =>
        left.species.id - right.species.id ||
        left.species.form - right.species.form ||
        compareText(left.species.name, right.species.name) ||
        compareText(rowIdentity(left, chart.times), rowIdentity(right, chart.times)),
    ),
  }));
}
