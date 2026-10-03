import type { EncounterSlot, SlotSpecies } from "./api";

export interface LevelInterval {
  readonly min: number;
  readonly max: number;
}

export interface EncounterChartCell {
  readonly rateBp: number;
  readonly levels: readonly LevelInterval[];
  readonly slots: readonly EncounterSlot[];
}

export interface EncounterChartRow {
  readonly species: SlotSpecies;
  readonly cells: Readonly<Record<string, EncounterChartCell | null>>;
}

export interface EncounterChart {
  readonly method: string;
  readonly timeFamily: "split" | "all" | "other";
  readonly times: readonly string[];
  readonly rows: readonly EncounterChartRow[];
}

const SPLIT_TIMES = ["morning", "day", "night"] as const;
const METHOD_ORDER = [
  "grass",
  "cave",
  "building",
  "surf",
  "rock_smash",
  "old_rod",
  "good_rod",
  "super_rod",
  "swarm",
  "surf_swarm",
  "night_fishing",
  "meridian_sound",
  "pastoral_sound",
] as const;
const METHOD_RANK: Readonly<Record<string, number>> = Object.fromEntries(
  METHOD_ORDER.map((method, rank) => [method, rank]),
);

interface MutableCell {
  rateBp: number;
  slots: EncounterSlot[];
}

interface MutableRow {
  species: SlotSpecies;
  cells: Map<string, MutableCell>;
}

interface MutableChart {
  method: string;
  timeFamily: EncounterChart["timeFamily"];
  times: string[];
  rows: Map<string, MutableRow>;
}

function familyFor(time: string): EncounterChart["timeFamily"] {
  if ((SPLIT_TIMES as readonly string[]).includes(time)) return "split";
  if (time === "all") return "all";
  return "other";
}

function chartKey(method: string, timeFamily: EncounterChart["timeFamily"], time: string): string {
  return JSON.stringify([method, timeFamily, timeFamily === "other" ? time : ""]);
}

function speciesKey(species: SlotSpecies): string {
  return `${species.id}:${species.form}`;
}

function compareText(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function compareSlots(left: EncounterSlot, right: EncounterSlot): number {
  return (
    compareText(left.time_of_day, right.time_of_day) ||
    left.slot - right.slot ||
    left.min_level - right.min_level ||
    left.max_level - right.max_level
  );
}

function compareMethods(left: string, right: string): number {
  const leftRank = METHOD_RANK[left] ?? Number.MAX_SAFE_INTEGER;
  const rightRank = METHOD_RANK[right] ?? Number.MAX_SAFE_INTEGER;
  return leftRank - rightRank || compareText(left, right);
}

function compareCharts(left: MutableChart, right: MutableChart): number {
  const familyRank: Readonly<Record<EncounterChart["timeFamily"], number>> = {
    split: 0,
    all: 1,
    other: 2,
  };
  return (
    compareMethods(left.method, right.method) ||
    familyRank[left.timeFamily] - familyRank[right.timeFamily] ||
    compareText(left.times[0] ?? "", right.times[0] ?? "")
  );
}

function levelUnion(slots: readonly EncounterSlot[]): LevelInterval[] {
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

export function formatLevels(levels: readonly LevelInterval[]): string {
  return levels.map(({ min, max }) => (min === max ? String(min) : `${min}–${max}`)).join(", ");
}

export function formatBasisPoints(rateBp: number): string {
  const whole = Math.floor(rateBp / 100);
  const fraction = String(rateBp % 100).padStart(2, "0");
  return `${whole}.${fraction}%`;
}

export function buildEncounterCharts(slots: readonly EncounterSlot[]): readonly EncounterChart[] {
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
        const cells: Record<string, EncounterChartCell | null> = {};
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
