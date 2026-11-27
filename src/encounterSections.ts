import type { AreaDetail, DatasetIdentity, LocationSummary } from "./api";
import { displayHeadingPath, groupFloorTables, type FloorTableGroup } from "./floorTables";
import { HACKS, hackName } from "./hacks";
import type { DatasetAreaDetail, LocationPageGroups, ZoneGroup } from "./locationPages";

/** One member's rows inside a table, with its feedback and an optional row-group heading. */
export interface EncounterSection {
  readonly label: string;
  readonly entries: readonly DatasetAreaDetail[];
  readonly heading?: string;
  readonly feedback: readonly string[];
}

/** One rendered table: the page-level members, or one floor table. */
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
    const entry = group.entries.find((candidate) => candidate.dataset.game.hack === hack);
    const message = !datasets.some((dataset) => dataset.game.hack === hack)
      ? "No published dataset is available."
      : entry === undefined
        ? "This zone is not published for this place in the selected dataset."
        : encounterFeedback(entry.detail);
    return message === null ? [] : [`${label} · ${hackName(hack)}: ${message}`];
  });
}

/** Distinct zone ids of the given members, which a merged floor table represents together. */
function areaIds(members: readonly (ZoneGroup | undefined)[]): readonly number[] {
  const entries = members.flatMap((member) => member?.entries ?? []);
  return [...new Set(entries.map(({ detail }) => detail.area.id))];
}

/** Page-level content first, then one table per floor table. */
export function pageEncounterSections(
  groups: LocationPageGroups,
  page: LocationSummary,
  datasets: readonly DatasetIdentity[],
): readonly EncounterChartGroup[] {
  const members = [...groups.pageLevel, ...groups.sections.flatMap((section) => section.members)];
  const multipleMembers = new Set(members.map(({ key }) => key)).size > 1;
  const memberLabel = (path: string | null, ids: readonly number[]): string =>
    [
      page.canonical_title,
      ...(path === null ? [] : [path]),
      ...(multipleMembers ? [`${ids.length > 1 ? "Zones" : "Zone"} ${ids.join(", ")}`] : []),
    ].join(" · ");

  const pageLevel = groups.pageLevel.filter(hasRenderableContent).map((group) => {
    const label = memberLabel(null, areaIds([group]));
    return { label, entries: group.entries, feedback: memberFeedback(group, label, datasets) };
  });

  const floorGroup = (table: FloorTableGroup, showHeading: boolean): EncounterChartGroup => {
    const location = table.floorLabel ?? table.heading;
    const path = table.sections
      .map(({ section }) => displayHeadingPath(section.heading_path))
      .join(" | ");
    const owners = table.sections[0]?.datasets ?? [];
    const missingOwners = datasets
      .filter((dataset) => !owners.some((owner) => owner.id === dataset.id))
      .map(
        (dataset) =>
          `${location} · ${path} · ${hackName(dataset.game.hack)}: This section is not published in the selected dataset.`,
      );
    const sections = table.members.flatMap((group, index) => {
      if (!hasRenderableContent(group)) return [];
      const ids = areaIds(table.sections.map((section) => section.members[index]));
      const label = memberLabel(path, ids);
      const feedback = [
        ...(index === 0 ? missingOwners : []),
        ...memberFeedback(group, label, datasets),
      ];
      const heading = table.members.length > 1 ? { heading: `Zones ${ids.join(", ")}` } : {};
      return [{ label, entries: group.entries, feedback, ...heading }];
    });
    return {
      label: `${page.canonical_title} · ${location}`,
      ...(showHeading ? { heading: location } : {}),
      sections,
    };
  };

  const floorTables = groupFloorTables(groups.sections).filter(({ members: tableMembers }) =>
    tableMembers.some(hasRenderableContent),
  );
  return [
    ...(pageLevel.length > 0 ? [{ label: page.canonical_title, sections: pageLevel }] : []),
    ...floorTables.map((table) => floorGroup(table, floorTables.length > 1)),
  ];
}
