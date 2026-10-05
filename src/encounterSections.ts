import { type AreaDetail, type DatasetIdentity, type LocationSummary } from "./api";
import { type FloorTableGroup, groupFloorTables } from "./floorTables";
import { HACKS, hackName } from "./hacks";
import { type LocationPageGroups, type ZoneGroup } from "./locationPages";
import { tableFormatFor, type TableFormat } from "./tableFormats";

export interface EncounterSection {
  readonly label: string;
  readonly entries: readonly {
    readonly dataset: DatasetIdentity;
    readonly detail: AreaDetail;
  }[];
  readonly format: TableFormat;
  readonly heading?: string;
  readonly feedback?: readonly string[];
  /** Page tables separate normal and sound charts within each member. */
  readonly pageCategories?: boolean;
}

function encounterFeedback(detail: AreaDetail): string | null {
  const source = detail.area.encounter_source;
  if (source.status === "no_table") return null;
  if (source.status === "unresolved") return "Wild encounter source unresolved.";
  if (source.inspection.status === "unresolved") return "Encounter table inspection unresolved.";
  if (detail.encounters === null) return "No encounter data published for this table.";
  if (detail.encounters.slots.length === 0) return "Published encounter table is empty.";
  return null;
}

export function memberFeedback(
  group: ZoneGroup,
  label: string,
  datasets: readonly DatasetIdentity[],
): readonly string[] {
  return HACKS.flatMap((hack) => {
    const dataset = datasets.find((candidate) => candidate.game.hack === hack);
    const entry = group.entries.find((candidate) => candidate.dataset.game.hack === hack);
    const message =
      dataset === undefined
        ? "No published dataset is available."
        : entry === undefined
          ? "This zone is not published for this place in the selected dataset."
          : encounterFeedback(entry.detail);
    return message === null ? [] : [`${label} · ${hackName(hack)}: ${message}`];
  });
}

/** A floor table's format, with a floor-named walking label replaced by the displayed floor label. */
function floorDisplayFormat(floorTable: FloorTableGroup): TableFormat {
  return floorTable.floorLabel !== null &&
    floorTable.format.walking !== undefined &&
    /^B?\d+F(?:-B?\d+F)?$/.test(floorTable.format.walking.label)
    ? {
        ...floorTable.format,
        walking: { ...floorTable.format.walking, label: floorTable.floorLabel },
      }
    : floorTable.format;
}

/** Distinct zone ids of one member position across every source section of a floor table, in first-seen order. */
function memberAreaIds(sourceSections: FloorTableGroup["sections"], memberIndex: number): number[] {
  return [
    ...new Set(
      sourceSections.flatMap((sourceSection) =>
        (sourceSection.members[memberIndex]?.entries ?? []).map(({ detail }) => detail.area.id),
      ),
    ),
  ];
}

/** Assemble a page's table sections: page-level members first, then floor tables in page order. */
export function pageEncounterSections(
  groups: LocationPageGroups,
  page: LocationSummary,
  datasets: readonly DatasetIdentity[],
): readonly EncounterSection[] {
  const members = [...groups.pageLevel, ...groups.sections.flatMap((section) => section.members)];
  const multipleMembers = new Set(members.map(({ key }) => key)).size > 1;
  const memberLabel = (
    group: ZoneGroup,
    path?: readonly string[],
    areaIds?: readonly number[],
  ): string => {
    const ids = areaIds ?? [group.entries[0]?.detail.area.id];
    return [
      page.canonical_title,
      ...(path === undefined ? [] : [path.join(" → ")]),
      ...(multipleMembers ? [`${ids.length > 1 ? "Zones" : "Zone"} ${ids.join(", ")}`] : []),
    ].join(" · ");
  };
  const sections: EncounterSection[] = [];
  for (const group of groups.pageLevel) {
    const label = memberLabel(group);
    const feedback = memberFeedback(group, label, datasets);
    const hasEncounterFeedback = group.entries.some(
      ({ detail }) => encounterFeedback(detail) !== null,
    );
    const hasSlots = group.entries.some(
      ({ detail }) =>
        (detail.encounters?.slots.length ?? 0) > 0 ||
        (detail.headbutt_encounters?.groups.some(
          (headbuttGroup) => headbuttGroup.slots.length > 0,
        ) ??
          false),
    );
    if (!hasSlots && !hasEncounterFeedback) continue;
    sections.push({
      label,
      entries: group.entries,
      format: tableFormatFor(page),
      feedback,
      pageCategories: true,
    });
  }
  for (const floorTable of groupFloorTables(groups.sections, page)) {
    const { heading, floorLabel, sections: sourceSections, members: sectionMembers } = floorTable;
    const locationHeading = floorLabel ?? heading;
    const sourcePaths = sourceSections
      .map(({ section }) => section.heading_path.join(" → "))
      .join(" | ");
    const owners = sourceSections[0]?.datasets ?? [];
    const format = floorDisplayFormat(floorTable);
    const missingOwners = datasets
      .filter((dataset) => !owners.some((owner) => owner.id === dataset.id))
      .map(
        (dataset) =>
          `${locationHeading} · ${sourcePaths} · ${hackName(dataset.game.hack)}: This section is not published in the selected dataset.`,
      );
    // A section with no visible members has no encounter-table content to render.
    // In particular, do not replace filtered no-table rows with a placeholder row.
    sectionMembers.forEach((group, memberIndex) => {
      const areaIds = memberAreaIds(sourceSections, memberIndex);
      const label = memberLabel(group, [sourcePaths], areaIds);
      const memberMessages = memberFeedback(group, label, datasets);
      const feedback = [...(memberIndex === 0 ? missingOwners : []), ...memberMessages];
      const hasSlots = group.entries.some(
        ({ detail }) =>
          (detail.encounters?.slots.length ?? 0) > 0 ||
          (detail.headbutt_encounters?.groups.some(
            (headbuttGroup) => headbuttGroup.slots.length > 0,
          ) ??
            false),
      );
      const hasEncounterFeedback = group.entries.some(
        ({ detail }) => encounterFeedback(detail) !== null,
      );
      if (!hasSlots && !hasEncounterFeedback) return;
      sections.push({
        label,
        entries: group.entries,
        format,
        heading:
          sectionMembers.length > 1
            ? `${locationHeading} · Zones ${areaIds.join(", ")}`
            : locationHeading,
        feedback,
        pageCategories: true,
      });
    });
  }
  return sections;
}
