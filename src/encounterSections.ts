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
  /** Split page charts into the source table's normal, swarm, and sound groups. */
  readonly pageCategories?: boolean;
}

export interface EncounterChartGroup {
  readonly label: string;
  readonly heading?: string;
  readonly sections: readonly EncounterSection[];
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

export function hasHeadbuttEncounterSlots(detail: AreaDetail): boolean {
  return detail.headbutt_encounters?.groups.some((group) => group.slots.length > 0) ?? false;
}

export function hasEncounterSlots(detail: AreaDetail): boolean {
  return (detail.encounters?.slots.length ?? 0) > 0 || hasHeadbuttEncounterSlots(detail);
}

function hasRenderableContent(group: ZoneGroup): boolean {
  return group.entries.some(
    ({ detail }) => hasEncounterSlots(detail) || encounterFeedback(detail) !== null,
  );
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

/** Collect a member position's distinct zone ids across a grouped floor table. */
function memberAreaIds(sourceSections: FloorTableGroup["sections"], memberIndex: number): number[] {
  return [
    ...new Set(
      sourceSections.flatMap((sourceSection) =>
        (sourceSection.members[memberIndex]?.entries ?? []).map(({ detail }) => detail.area.id),
      ),
    ),
  ];
}

/** Build page-level content first, then one chart group per floor table. */
export function pageEncounterSections(
  groups: LocationPageGroups,
  page: LocationSummary,
  datasets: readonly DatasetIdentity[],
): readonly EncounterChartGroup[] {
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
      ...(path === undefined
        ? []
        : [
            path
              .map((part) => (part === "Layout" ? null : part))
              .filter((part): part is string => part !== null)
              .join(" → "),
          ]),
      ...(multipleMembers ? [`${ids.length > 1 ? "Zones" : "Zone"} ${ids.join(", ")}`] : []),
    ].join(" · ");
  };
  const chartGroups: EncounterChartGroup[] = [];
  const pageSections: EncounterSection[] = [];
  for (const group of groups.pageLevel) {
    const label = memberLabel(group);
    const feedback = memberFeedback(group, label, datasets);
    if (!hasRenderableContent(group)) continue;
    pageSections.push({
      label,
      entries: group.entries,
      format: tableFormatFor(page),
      feedback,
      pageCategories: true,
    });
  }
  if (pageSections.length > 0) {
    chartGroups.push({ label: page.canonical_title, sections: pageSections });
  }
  const floorTables = groupFloorTables(groups.sections, page).filter(({ members }) =>
    members.some(hasRenderableContent),
  );
  for (const floorTable of floorTables) {
    const showLocationHeading = floorTables.length > 1;
    const floorSections: EncounterSection[] = [];
    const { heading, floorLabel, sections: sourceSections, members: sectionMembers } = floorTable;
    const locationHeading = floorLabel ?? heading;
    const displayPath = sourceSections
      .map(({ section }) => section.heading_path.filter((part) => part !== "Layout").join(" → "))
      .join(" | ");
    const owners = sourceSections[0]?.datasets ?? [];
    const format = floorDisplayFormat(floorTable);
    const missingOwners = datasets
      .filter((dataset) => !owners.some((owner) => owner.id === dataset.id))
      .map(
        (dataset) =>
          `${locationHeading} · ${displayPath} · ${hackName(dataset.game.hack)}: This section is not published in the selected dataset.`,
      );
    // A section with no visible members has no encounter-table content to render.
    // In particular, do not replace filtered no-table rows with a placeholder row.
    sectionMembers.forEach((group, memberIndex) => {
      const areaIds = memberAreaIds(sourceSections, memberIndex);
      const label = memberLabel(group, [displayPath], areaIds);
      const memberMessages = memberFeedback(group, label, datasets);
      const feedback = [...(memberIndex === 0 ? missingOwners : []), ...memberMessages];
      if (!hasRenderableContent(group)) return;
      floorSections.push({
        label,
        entries: group.entries,
        format,
        ...(sectionMembers.length > 1 ? { heading: `Zones ${areaIds.join(", ")}` } : {}),
        feedback,
        pageCategories: true,
      });
    });
    if (floorSections.length > 0) {
      chartGroups.push({
        label: `${page.canonical_title} · ${locationHeading}`,
        ...(showLocationHeading ? { heading: locationHeading } : {}),
        sections: floorSections,
      });
    }
  }
  return chartGroups;
}
