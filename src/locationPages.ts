import { compareHacks } from "./hacks";
import type {
  AreaDetail,
  DatasetIdentity,
  LocationAreaSummary,
  LocationIndex,
  LocationPageDetail,
  LocationSectionSummary,
  LocationSummary,
  ZoneSummary,
} from "./api";

/**
 * One Area-selector entry: a canonical page revision, or a raw zone the
 * producer could not map to a page. Membership reciprocity between pages,
 * sections and zones is guaranteed by the producer's attester, so grouping
 * here trusts it.
 */
export type LocationChoice =
  | {
      readonly kind: "page";
      readonly key: string;
      readonly page: LocationSummary;
      readonly datasets: readonly DatasetIdentity[];
    }
  | {
      readonly kind: "zone";
      readonly key: string;
      readonly area: LocationAreaSummary;
      readonly datasets: readonly DatasetIdentity[];
    };

export interface DatasetAreaDetail {
  readonly dataset: DatasetIdentity;
  readonly detail: AreaDetail;
}

/** One zone's details from each hack that publishes it, in hack order. */
export interface ZoneGroup {
  readonly key: string;
  readonly entries: readonly DatasetAreaDetail[];
}

export interface SectionGroup {
  readonly key: string;
  readonly section: LocationSectionSummary;
  readonly datasets: readonly DatasetIdentity[];
  readonly members: readonly ZoneGroup[];
}

export interface LocationPageGroups {
  readonly pageLevel: readonly ZoneGroup[];
  readonly sections: readonly SectionGroup[];
}

export interface DatasetIndex {
  readonly dataset: DatasetIdentity;
  readonly index: LocationIndex;
}

export interface RegionTarget {
  readonly areaId: number;
  readonly label: string;
  readonly choiceKey: string | null;
}

function inHackOrder<T extends { readonly dataset: DatasetIdentity }>(entries: readonly T[]): T[] {
  return [...entries].sort((left, right) =>
    compareHacks(left.dataset.game.hack, right.dataset.game.hack),
  );
}

function pageIdentity(page: Pick<LocationSummary, "page_id" | "revision_id">): string {
  return JSON.stringify(["page", page.page_id, page.revision_id]);
}

/** Raw zones pair across hacks only when their ROM identity agrees. */
function zoneIdentity(area: LocationAreaSummary): string {
  const { id, rom_name, region, rom_map, location_identity } = area;
  return JSON.stringify([
    "zone",
    id,
    rom_name,
    region,
    rom_map.matrix_member,
    rom_map.event_member,
    location_identity.status,
  ]);
}

function memberIdentity({ id, rom_name, region, rom_map }: ZoneSummary): string {
  return JSON.stringify([id, rom_name, region, rom_map.matrix_member, rom_map.event_member]);
}

function addOwner(owners: DatasetIdentity[], dataset: DatasetIdentity): void {
  if (!owners.some((owner) => owner.id === dataset.id)) owners.push(dataset);
}

/** Eligible page revisions and slot-bearing raw zones, sorted by label. */
export function buildLocationChoices(indexes: readonly DatasetIndex[]): readonly LocationChoice[] {
  const pages = new Map<
    string,
    { page: LocationSummary; datasets: DatasetIdentity[]; eligible: boolean }
  >();
  const zones = new Map<string, { area: LocationAreaSummary; datasets: DatasetIdentity[] }>();
  for (const { dataset, index } of inHackOrder(indexes)) {
    const pageById = new Map(index.pages.map((page) => [page.page_id, page]));
    for (const page of index.pages) {
      const entry = pages.get(pageIdentity(page));
      if (entry) addOwner(entry.datasets, dataset);
      else pages.set(pageIdentity(page), { page, datasets: [dataset], eligible: false });
    }
    for (const area of index.areas) {
      if (!area.has_encounters) continue;
      if (area.location_identity.status === "mapped") {
        const page = pageById.get(area.location_identity.page_id);
        const entry = page && pages.get(pageIdentity(page));
        if (entry) entry.eligible = true;
        continue;
      }
      const entry = zones.get(zoneIdentity(area));
      if (entry) addOwner(entry.datasets, dataset);
      else zones.set(zoneIdentity(area), { area, datasets: [dataset] });
    }
  }
  const choices: LocationChoice[] = [
    ...[...pages]
      .filter(([, entry]) => entry.eligible)
      .map(([key, { page, datasets }]) => ({ kind: "page" as const, key, page, datasets })),
    ...[...zones].map(([key, { area, datasets }]) => ({
      kind: "zone" as const,
      key,
      area,
      datasets,
    })),
  ];
  const label = (choice: LocationChoice): string =>
    choice.kind === "page" ? choice.page.canonical_title : choice.area.rom_name;
  return choices.sort(
    (left, right) =>
      label(left).localeCompare(label(right), undefined, { numeric: true, sensitivity: "base" }) ||
      left.key.localeCompare(right.key),
  );
}

/** Label and selector key for each indexed area, first hack's label winning. */
export function buildRegionTargets(
  indexes: readonly DatasetIndex[],
  choices: readonly LocationChoice[],
): readonly RegionTarget[] {
  const choiceKeys = new Map(
    choices.map((choice) => [
      choice.kind === "page" ? pageIdentity(choice.page) : zoneIdentity(choice.area),
      choice.key,
    ]),
  );
  const targets = new Map<number, RegionTarget>();
  for (const { index } of inHackOrder(indexes)) {
    const pageById = new Map(index.pages.map((page) => [page.page_id, page]));
    for (const area of index.areas) {
      if (targets.has(area.id)) continue;
      const identity = area.location_identity;
      const page = identity.status === "mapped" ? pageById.get(identity.page_id) : undefined;
      let label = area.rom_name;
      let choiceKey: string | null = null;
      if (identity.status === "mapped" && page) {
        const heading = page.sections
          .find(
            (section) =>
              identity.section_ids.includes(section.section_id) &&
              section.area_ids.includes(area.id),
          )
          ?.heading_path.at(-1);
        label =
          heading === undefined || heading === page.canonical_title
            ? page.canonical_title
            : `${page.canonical_title} — ${heading}`;
        choiceKey = choiceKeys.get(pageIdentity(page)) ?? null;
      } else if (identity.status !== "mapped" && area.has_encounters) {
        choiceKey = choiceKeys.get(zoneIdentity(area)) ?? null;
      }
      targets.set(area.id, { areaId: area.id, label, choiceKey });
    }
  }
  return [...targets.values()].sort((left, right) => left.areaId - right.areaId);
}

/** An explicit no-table member with no Headbutt family has nothing to show. */
function hasDisplayableTable(detail: AreaDetail): boolean {
  return detail.area.encounter_source.status !== "no_table" || detail.headbutt_encounters !== null;
}

/** Pair the same zone across hacks, ordered by area id. */
function groupZones(entries: readonly DatasetAreaDetail[]): readonly ZoneGroup[] {
  const groups = new Map<string, DatasetAreaDetail[]>();
  for (const entry of entries) {
    const key = memberIdentity(entry.detail.area);
    groups.set(key, [...(groups.get(key) ?? []), entry]);
  }
  return [...groups]
    .map(([key, members]) => ({ key, entries: members }))
    .sort(
      (left, right) =>
        (left.entries[0]?.detail.area.id ?? 0) - (right.entries[0]?.detail.area.id ?? 0) ||
        left.key.localeCompare(right.key),
    );
}

/** Split each hack's page detail into page-level zones and per-section members. */
export function groupLocationDetails(
  entries: readonly { readonly dataset: DatasetIdentity; readonly detail: LocationPageDetail }[],
): LocationPageGroups {
  const pageLevel: DatasetAreaDetail[] = [];
  const sections = new Map<
    string,
    { section: LocationSectionSummary; datasets: DatasetIdentity[]; members: DatasetAreaDetail[] }
  >();
  for (const { dataset, detail } of inHackOrder(entries)) {
    const { page } = detail;
    const memberById = new Map(detail.areas.map((member) => [member.area.id, member]));
    for (const section of page.sections) {
      const key = JSON.stringify([
        page.page_id,
        page.revision_id,
        section.section_id,
        section.heading_path,
      ]);
      const group = sections.get(key) ?? { section, datasets: [], members: [] };
      sections.set(key, group);
      group.datasets.push(dataset);
      for (const areaId of section.area_ids) {
        const member = memberById.get(areaId);
        if (member && hasDisplayableTable(member)) group.members.push({ dataset, detail: member });
      }
    }
    for (const member of detail.areas) {
      const identity = member.area.location_identity;
      if (identity.status === "mapped" && identity.section_ids.length === 0) {
        if (hasDisplayableTable(member)) pageLevel.push({ dataset, detail: member });
      }
    }
  }
  return {
    pageLevel: groupZones(pageLevel),
    sections: [...sections].map(([key, group]) => ({
      key,
      section: group.section,
      datasets: group.datasets,
      members: groupZones(group.members),
    })),
  };
}
