import type { AreaDetail, EncounterSlot, Hack, SlotSpecies } from "./api";
import type { DatasetAreaDetail } from "./locationPages";
import {
  headbuttChartMethod,
  methodCode,
  methodKey,
  methodRank,
  sourceChartMethod,
  type ChartMethod,
  type HeadbuttTreeRegion,
} from "./encounterMethods";
import { compareHacks } from "./hacks";
export const SPLIT_TIMES = ["morning", "day", "night"] as const;
export type EncounterTimeView = (typeof SPLIT_TIMES)[number] | "compare";

export interface ChartSlot extends Omit<EncounterSlot, "method"> {
  readonly method: ChartMethod;
}

export function sourceChartSlot(slot: EncounterSlot): ChartSlot {
  return { ...slot, method: sourceChartMethod(slot.method) };
}

/**
 * Add each Headbutt group's slots as a separate all-day chart method. Group C is the
 * producer's special-tree table, so it alone carries the area's special-tree location.
 */
export function areaChartSlots(
  detail: Pick<AreaDetail, "encounters" | "headbutt_encounters">,
  treeRegion: HeadbuttTreeRegion | null = null,
): readonly ChartSlot[] {
  const headbutt = detail.headbutt_encounters;
  return [
    ...(detail.encounters?.slots ?? []).map(sourceChartSlot),
    ...(headbutt?.groups.flatMap((group) => {
      const method = headbuttChartMethod(
        group.group,
        group.group === "c" ? headbutt.special_tree_location : null,
        treeRegion,
      );
      return group.slots.map((slot) => ({
        slot: slot.slot,
        method,
        time_of_day: "all",
        rate_bp: slot.rate_bp,
        species: { ...slot.species, form: 0 },
        min_level: slot.min_level,
        max_level: slot.max_level,
      }));
    }) ?? []),
  ];
}

export function areaChartEntry({ dataset, detail }: DatasetAreaDetail): {
  readonly hack: Hack;
  readonly slots: readonly ChartSlot[];
} {
  return {
    hack: dataset.game.hack,
    slots: areaChartSlots(
      detail,
      detail.area.region === "johto" || detail.area.region === "kanto" ? detail.area.region : null,
    ),
  };
}

export interface CombinedEncounterChart extends Omit<EncounterChart, "rows"> {
  readonly rows: readonly CombinedEncounterChartRow[];
}

export interface CombinedEncounterChartRow {
  readonly species: Pick<SlotSpecies, "id" | "form" | "name">;
  readonly cells: Readonly<Record<string, Pick<EncounterChartCell, "rateBp" | "levels"> | null>>;
  readonly games: readonly Hack[];
}

/** Return the shared split-time rate only when Morning, Day, and Night agree. */
export function sharedTimeRate(
  row: Pick<CombinedEncounterChartRow, "cells">,
  chart: Pick<CombinedEncounterChart, "timeFamily">,
): number | null {
  const [morning, day, night] = SPLIT_TIMES;
  const morningCell = row.cells[morning];
  return chart.timeFamily === "split" &&
    morningCell != null &&
    row.cells[day]?.rateBp === morningCell.rateBp &&
    row.cells[night]?.rateBp === morningCell.rateBp
    ? morningCell.rateBp
    : null;
}

interface CombinedEntry {
  readonly games: Hack[];
  readonly row: Omit<CombinedEncounterChartRow, "games">;
}

function sameLevels(left: readonly LevelInterval[], right: readonly LevelInterval[]): boolean {
  return (
    left.length === right.length &&
    left.every((level, index) => level.min === right[index]?.min && level.max === right[index].max)
  );
}

function displayRows(chart: EncounterChart): readonly Omit<CombinedEncounterChartRow, "games">[] {
  const rows: Omit<CombinedEncounterChartRow, "games">[] = [];
  for (const row of chart.rows) {
    const groups: {
      levels: readonly LevelInterval[];
      cells: Record<string, Pick<EncounterChartCell, "rateBp" | "levels"> | null>;
    }[] = [];
    for (const time of chart.times) {
      const cell = row.cells[time] ?? null;
      if (cell === null) continue;
      let group = groups.find((candidate) => sameLevels(candidate.levels, cell.levels));
      if (group === undefined) {
        group = {
          levels: cell.levels,
          cells: Object.fromEntries(chart.times.map((key) => [key, null])),
        };
        groups.push(group);
      }
      group.cells[time] = { rateBp: cell.rateBp, levels: cell.levels };
    }
    const { id, form, name } = row.species;
    for (const group of groups) rows.push({ species: { id, form, name }, cells: group.cells });
  }
  return rows;
}

function displayIdentity(
  row: Omit<CombinedEncounterChartRow, "games">,
  times: readonly string[],
): string {
  return JSON.stringify([
    row.species.id,
    row.species.form,
    row.species.name,
    times.map((time) => {
      const cell = row.cells[time] ?? null;
      return cell === null ? null : [cell.rateBp, cell.levels.map(({ min, max }) => [min, max])];
    }),
  ]);
}

export function buildCombinedEncounterCharts(
  entries: readonly { readonly hack: Hack; readonly slots: readonly ChartSlot[] }[],
): readonly CombinedEncounterChart[] {
  const charts = new Map<
    string,
    {
      method: ChartMethod;
      timeFamily: EncounterChart["timeFamily"];
      times: readonly string[];
      rows: Map<string, CombinedEntry>;
    }
  >();
  const orderedEntries = [...entries].sort((a, b) => compareHacks(a.hack, b.hack));
  for (const entry of orderedEntries) {
    for (const chart of buildEncounterCharts(entry.slots)) {
      const key = chartIdentity(chart);
      let combined = charts.get(key);
      if (combined === undefined) {
        combined = {
          method: chart.method,
          timeFamily: chart.timeFamily,
          times: chart.times,
          rows: new Map(),
        };
        charts.set(key, combined);
      }
      for (const row of displayRows(chart)) {
        const identity = displayIdentity(row, chart.times);
        const match = combined.rows.get(identity);
        if (match === undefined) {
          combined.rows.set(identity, { games: [entry.hack], row });
        } else if (!match.games.includes(entry.hack)) {
          match.games.push(entry.hack);
        }
      }
    }
  }
  return [...charts.values()].sort(compareCharts).map((chart) => ({
    method: chart.method,
    timeFamily: chart.timeFamily,
    times: chart.times,
    rows: [...chart.rows.values()]
      .map(({ row, games }) => ({
        ...row,
        games,
      }))
      .sort(
        (left, right) =>
          left.species.id - right.species.id ||
          left.species.form - right.species.form ||
          compareText(left.species.name, right.species.name) ||
          compareText(displayIdentity(left, chart.times), displayIdentity(right, chart.times)),
      ),
  }));
}

export interface LevelInterval {
  readonly min: number;
  readonly max: number;
}

export interface EncounterChartCell {
  readonly rateBp: number;
  readonly levels: readonly LevelInterval[];
  readonly slots: readonly ChartSlot[];
}

export interface EncounterChartRow {
  readonly species: SlotSpecies;
  readonly cells: Readonly<Record<string, EncounterChartCell | null>>;
}

export interface EncounterChart {
  readonly method: ChartMethod;
  readonly timeFamily: "split" | "all" | "other";
  readonly times: readonly string[];
  readonly rows: readonly EncounterChartRow[];
}

interface MutableCell {
  rateBp: number;
  slots: ChartSlot[];
}

interface MutableRow {
  species: SlotSpecies;
  cells: Map<string, MutableCell>;
}

interface MutableChart {
  method: ChartMethod;
  timeFamily: EncounterChart["timeFamily"];
  times: string[];
  rows: Map<string, MutableRow>;
}

function familyFor(time: string): EncounterChart["timeFamily"] {
  if ((SPLIT_TIMES as readonly string[]).includes(time)) return "split";
  if (time === "all") return "all";
  return "other";
}

function chartKey(
  method: ChartMethod,
  timeFamily: EncounterChart["timeFamily"],
  time: string,
): string {
  return JSON.stringify([methodKey(method), timeFamily, timeFamily === "other" ? time : ""]);
}

/** The source time literal identifying an `other`-family chart; empty for split and all-day charts. */
export function otherTimeLiteral(chart: Pick<EncounterChart, "timeFamily" | "times">): string {
  return chart.timeFamily === "other" ? (chart.times[0] ?? "") : "";
}

/** One chart's identity: method, time family, and its `other`-family time literal. */
export function chartIdentity(
  chart: Pick<EncounterChart, "method" | "timeFamily" | "times">,
): string {
  return chartKey(chart.method, chart.timeFamily, otherTimeLiteral(chart));
}

function speciesKey(species: SlotSpecies): string {
  return `${species.id}:${species.form}`;
}

function compareText(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function compareSlots(left: ChartSlot, right: ChartSlot): number {
  return (
    compareText(left.time_of_day, right.time_of_day) ||
    left.slot - right.slot ||
    left.min_level - right.min_level ||
    left.max_level - right.max_level
  );
}

function compareMethods(left: ChartMethod, right: ChartMethod): number {
  const leftRank = methodRank(left);
  const rightRank = methodRank(right);
  return (
    leftRank - rightRank ||
    compareText(methodCode(left), methodCode(right)) ||
    compareText(methodKey(left), methodKey(right))
  );
}
function levelUnion(slots: readonly ChartSlot[]): LevelInterval[] {
  const ordered = slots
    .map(({ min_level, max_level }) => ({ min: min_level, max: max_level }))
    .sort((left, right) => left.min - right.min || left.max - right.max);
  const merged: LevelInterval[] = [];
  for (const interval of ordered) {
    const previous = merged[merged.length - 1];
    if (previous === undefined || interval.min > previous.max + 1) {
      merged.push(interval);
    } else {
      merged[merged.length - 1] = { min: previous.min, max: Math.max(previous.max, interval.max) };
    }
  }
  return merged;
}

function compareCharts(
  left: Pick<EncounterChart, "method" | "timeFamily" | "times">,
  right: Pick<EncounterChart, "method" | "timeFamily" | "times">,
): number {
  const familyRank: Readonly<Record<EncounterChart["timeFamily"], number>> = {
    split: 0,
    all: 1,
    other: 2,
  };
  return (
    compareMethods(left.method, right.method) ||
    familyRank[left.timeFamily] - familyRank[right.timeFamily] ||
    compareText(otherTimeLiteral(left), otherTimeLiteral(right))
  );
}

export function formatLevels(levels: readonly LevelInterval[]): string {
  return levels.map(({ min, max }) => (min === max ? String(min) : `${min}–${max}`)).join(", ");
}

export function formatBasisPoints(rateBp: number): string {
  const whole = Math.floor(rateBp / 100);
  const fraction = String(rateBp % 100).padStart(2, "0");
  return `${whole}.${fraction}%`;
}

export function buildEncounterCharts(slots: readonly ChartSlot[]): readonly EncounterChart[] {
  const chartsByKey = new Map<string, MutableChart>();
  for (const slot of slots) {
    const timeFamily = familyFor(slot.time_of_day);
    const key = chartKey(slot.method, timeFamily, slot.time_of_day);
    let chart = chartsByKey.get(key);
    if (chart === undefined) {
      chart = {
        method: slot.method,
        timeFamily,
        times: timeFamily === "split" ? [...SPLIT_TIMES] : [slot.time_of_day],
        rows: new Map(),
      };
      chartsByKey.set(key, chart);
    }
    const speciesId = speciesKey(slot.species);
    let row = chart.rows.get(speciesId);
    if (row === undefined) {
      row = { species: slot.species, cells: new Map() };
      chart.rows.set(speciesId, row);
    }
    let cell = row.cells.get(slot.time_of_day);
    if (cell === undefined) {
      cell = { rateBp: 0, slots: [] };
      row.cells.set(slot.time_of_day, cell);
    }
    cell.rateBp += slot.rate_bp;
    cell.slots.push(slot);
  }

  return [...chartsByKey.values()].sort(compareCharts).map((chart) => ({
    method: chart.method,
    timeFamily: chart.timeFamily,
    times: chart.times,
    rows: [...chart.rows.values()]
      .sort(
        (left, right) =>
          left.species.id - right.species.id || left.species.form - right.species.form,
      )
      .map((row) => {
        const cells: Record<string, EncounterChartCell | null> = Object.create(null) as Record<
          string,
          EncounterChartCell | null
        >;
        for (const time of chart.times) {
          const mutableCell = row.cells.get(time);
          cells[time] =
            mutableCell === undefined
              ? null
              : {
                  rateBp: mutableCell.rateBp,
                  levels: levelUnion(mutableCell.slots),
                  slots: [...mutableCell.slots].sort(compareSlots),
                };
        }
        return { species: row.species, cells };
      }),
  }));
}
