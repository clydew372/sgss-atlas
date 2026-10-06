import type { LocationSummary } from "./api";
import { areaChartSlots, buildCombinedEncounterCharts } from "./encounterCharts";
import { type SectionGroup, type ZoneGroup } from "./locationPages";
import { tableFormatFor, type TableFormat } from "./tableFormats";

export interface FloorTableGroup {
  readonly key: string;
  readonly heading: string;
  readonly floorLabel: string | null;
  /** All source sections represented by this display group. */
  readonly sections: readonly SectionGroup[];
  /** Representative members only; source areas remain in `sections`. */
  readonly members: readonly ZoneGroup[];
  readonly format: TableFormat;
}

interface Floor {
  readonly label: string;
  /** Negative positions represent basement floors. */
  readonly position: number;
}

/** An exact source floor leaf, e.g. `1F`, `12F`. */
const ABOVE_GROUND_FLOOR = /^(\d+)F$/;
/** An exact source basement leaf, e.g. `B1F`. */
const BASEMENT_FLOOR = /^B(\d+)F$/;
/** A section leaf that starts with a floor, e.g. `1F before rival battle`. */
const LEADING_FLOOR = /^((?:B\d+|\d+)F)\b/i;
/** A Bulbapedia walking label naming one floor or a hyphenated floor range, e.g. `B1F`, `2F-10F`. */
const SOURCE_FLOOR_WALKING_LABEL = /^B?\d+F(?:-B?\d+F)?$/;

function floorFor(section: SectionGroup): Floor | null {
  const label = section.section.heading_path.at(-1);
  if (label === undefined) return null;
  const aboveGround = ABOVE_GROUND_FLOOR.exec(label);
  if (aboveGround !== null) {
    return { label, position: Number(aboveGround[1]) };
  }
  const basement = BASEMENT_FLOOR.exec(label);
  if (basement !== null) {
    return { label, position: 1 - Number(basement[1]) };
  }
  return null;
}

function memberSignature(member: ZoneGroup): unknown {
  const entries = [...member.entries].sort((left, right) =>
    left.dataset.game.hack.localeCompare(right.dataset.game.hack),
  );
  const charts = buildCombinedEncounterCharts(
    entries.map(({ dataset, detail }) => ({
      hack: dataset.game.hack,
      slots: areaChartSlots(
        detail,
        detail.area.region === "johto" || detail.area.region === "kanto"
          ? detail.area.region
          : null,
      ),
    })),
  );
  return {
    datasets: entries.map(({ dataset }) => dataset),
    statuses: entries.map(({ detail }) => ({
      locationIdentity: detail.area.location_identity.status,
      encounterSource: {
        status: detail.area.encounter_source.status,
        inspection:
          detail.area.encounter_source.status === "table"
            ? detail.area.encounter_source.inspection.status
            : null,
      },
      hasEncounterTable: detail.encounters !== null,
    })),
    charts,
  };
}

function sectionSignature(section: SectionGroup, format: TableFormat): string | null {
  if (section.section.coverage.status !== "verified") {
    return null;
  }
  if (section.members.length === 0) return null;

  const memberSignatures: unknown[] = [];
  for (const member of section.members) {
    if (member.entries.length === 0) return null;
    for (const { detail } of member.entries) {
      if (
        detail.area.encounter_source.status !== "table" ||
        detail.area.encounter_source.inspection.status !== "complete" ||
        detail.area.location_identity.status !== "mapped" ||
        detail.encounters === null ||
        detail.encounters.slots.length === 0
      ) {
        return null;
      }
    }
    memberSignatures.push(memberSignature(member));
  }

  return JSON.stringify({
    coverage: section.section.coverage,
    guideScope: section.section.guide_scope,
    datasets: section.datasets,
    members: memberSignatures,
    format,
  });
}

function headingFor(floors: readonly Floor[]): string {
  const first = floors[0];
  const last = floors.at(-1);
  return first === undefined || last === undefined || first.label === last.label
    ? (first?.label ?? "")
    : `${first.label}–${last.label}`;
}

/** A section heading path as shown to users, without Bulbapedia's non-informative `Layout` wrapper. */
export function displayHeadingPath(headingPath: readonly string[]): string {
  return headingPath.filter((part) => part !== "Layout").join(" → ");
}

function displayHeading(section: SectionGroup, floor: Floor | null): string {
  if (floor !== null) return floor.label;
  const leaf = section.section.heading_path.at(-1);
  if (leaf === undefined) return "";
  const qualifiedFloor = LEADING_FLOOR.exec(leaf);
  return qualifiedFloor?.[1] ?? displayHeadingPath(section.section.heading_path);
}

function floorTable(
  section: SectionGroup,
  floor: Floor | null,
  format: TableFormat,
  sections: readonly SectionGroup[] = [section],
): FloorTableGroup {
  const floorLabel =
    floor === null
      ? null
      : sections.length === 1
        ? floor.label
        : headingFor(
            sections
              .map((source) => floorFor(source))
              .filter((value): value is Floor => value !== null),
          );
  return {
    key:
      sections.length === 1
        ? section.key
        : `floor-range:${sections.map(({ key }) => key).join("|")}`,
    heading: sections.length === 1 ? displayHeading(section, floor) : (floorLabel ?? ""),
    floorLabel,
    sections,
    members: section.members,
    format,
  };
}

/** Show a grouped floor table's own floor label where its source walking label names a floor or floor range. */
export function floorDisplayFormat(floorTable: FloorTableGroup): TableFormat {
  return floorTable.floorLabel !== null &&
    floorTable.format.walking !== undefined &&
    SOURCE_FLOOR_WALKING_LABEL.test(floorTable.format.walking.label)
    ? {
        ...floorTable.format,
        walking: { ...floorTable.format.walking, label: floorTable.floorLabel },
      }
    : floorTable.format;
}

/** Merge adjacent numeric floors only when their displayed tables are identical. */
export function groupFloorTables(
  sections: readonly SectionGroup[],
  page: Pick<LocationSummary, "page_id" | "revision_id">,
): readonly FloorTableGroup[] {
  const result: FloorTableGroup[] = [];
  let pending: {
    section: SectionGroup;
    floor: Floor;
    format: TableFormat;
    signature: string | null;
  }[] = [];

  const flush = (): void => {
    if (pending.length === 0) return;
    const first = pending[0];
    if (first === undefined) return;
    const sourceSections = pending.map(({ section }) => section);
    result.push(floorTable(first.section, first.floor, first.format, sourceSections));
    pending = [];
  };

  for (const section of sections) {
    const floor = floorFor(section);
    const format = tableFormatFor(page, section.section.heading_path);
    if (floor === null) {
      flush();
      result.push(floorTable(section, null, format));
      continue;
    }
    const nextSignature = sectionSignature(section, format);
    const previous = pending.at(-1);
    const canAppend =
      nextSignature !== null &&
      previous !== undefined &&
      previous.signature === nextSignature &&
      previous.floor.position + 1 === floor.position;
    if (!canAppend) flush();
    pending.push({ section, floor, format, signature: nextSignature });
  }
  flush();
  return result;
}
