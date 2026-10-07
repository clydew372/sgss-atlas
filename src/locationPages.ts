import { compareHacks } from "./hacks";
import {
  ApiError,
  type AreaDetail,
  type DatasetIdentity,
  type LocationAreaSummary,
  type LocationIndex,
  type LocationIdentity,
  type LocationPageDetail,
  type LocationSectionDetail,
  type LocationSectionSummary,
  type LocationSummary,
} from "./api";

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

export interface ZoneGroup {
  readonly key: string;
  readonly entries: readonly { readonly dataset: DatasetIdentity; readonly detail: AreaDetail }[];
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

interface DatasetIndex {
  readonly dataset: DatasetIdentity;
  readonly index: LocationIndex;
}

function ordered<T extends { readonly dataset: DatasetIdentity }>(entries: readonly T[]): T[] {
  return [...entries].sort((left, right) =>
    compareHacks(left.dataset.game.hack, right.dataset.game.hack),
  );
}

function orderedDatasets(entries: readonly DatasetIdentity[]): DatasetIdentity[] {
  return [...entries].sort((left, right) => compareHacks(left.game.hack, right.game.hack));
}

export function pageIdentity(page: Pick<LocationSummary, "page_id" | "revision_id">): string {
  return JSON.stringify(["page", page.page_id, page.revision_id]);
}

export interface RegionTarget {
  readonly areaId: number;
  readonly label: string;
  readonly choiceKey: string | null;
}

export function buildRegionTargets(
  lists: readonly { readonly dataset: DatasetIdentity; readonly index: LocationIndex }[],
  choices: readonly LocationChoice[],
): readonly RegionTarget[] {
  const pageChoices = new Map(
    choices
      .filter(
        (choice): choice is Extract<LocationChoice, { readonly kind: "page" }> =>
          choice.kind === "page",
      )
      .map((choice) => [pageIdentity(choice.page), choice.key]),
  );
  const zoneChoices = new Map(
    choices
      .filter(
        (choice): choice is Extract<LocationChoice, { readonly kind: "zone" }> =>
          choice.kind === "zone",
      )
      .map((choice) => [zoneIdentity(choice.area), choice.key]),
  );
  const targets = new Map<number, RegionTarget>();
  for (const { index } of ordered(lists)) {
    const pagesById = new Map(index.pages.map((page) => [page.page_id, page]));
    for (const area of index.areas) {
      if (targets.has(area.id)) continue;
      let label = area.rom_name;
      let choiceKey: string | null = null;
      if (area.location_identity.status === "mapped") {
        const page = pagesById.get(area.location_identity.page_id);
        if (page) {
          const section = page.sections.find(
            (candidate) =>
              area.location_identity.status === "mapped" &&
              area.location_identity.section_ids.includes(candidate.section_id) &&
              candidate.area_ids.includes(area.id),
          );
          const lastHeading = section?.heading_path.at(-1);
          label =
            lastHeading !== undefined && lastHeading !== page.canonical_title
              ? `${page.canonical_title} — ${lastHeading}`
              : page.canonical_title;
          choiceKey = pageChoices.get(pageIdentity(page)) ?? null;
        }
      } else if (area.has_encounters) {
        choiceKey = zoneChoices.get(zoneIdentity(area)) ?? null;
      }
      targets.set(area.id, { areaId: area.id, label, choiceKey });
    }
  }
  return [...targets.values()].sort((left, right) => left.areaId - right.areaId);
}

export function zoneIdentity(
  area: Pick<LocationAreaSummary, "id" | "rom_name" | "region" | "rom_map" | "location_identity">,
): string {
  return JSON.stringify([
    "zone",
    area.id,
    area.rom_name,
    area.region,
    area.rom_map.matrix_member,
    area.rom_map.event_member,
    area.location_identity.status,
  ]);
}

function memberIdentity(area: AreaDetail["area"]): string {
  return JSON.stringify([
    area.id,
    area.rom_name,
    area.region,
    area.rom_map.matrix_member,
    area.rom_map.event_member,
  ]);
}

function sectionIdentity(page: LocationSummary, section: LocationSectionSummary): string {
  return JSON.stringify([page.page_id, page.revision_id, section.section_id, section.heading_path]);
}

function displayCompare(left: string, right: string): number {
  return left.localeCompare(right, undefined, { numeric: true, sensitivity: "base" });
}

/**
 * Resolve section zones only when the page and zone identities reciprocate
 * their membership.
 */
function resolveSectionMembers<T>(
  page: Pick<LocationSummary, "page_id">,
  section: Pick<LocationSectionSummary, "section_id" | "area_ids">,
  pageAreaIds: ReadonlySet<number>,
  areasById: ReadonlyMap<number, T>,
  identityOf: (area: T) => LocationIdentity,
): T[] {
  const members: T[] = [];
  for (const areaId of section.area_ids) {
    const area = areasById.get(areaId);
    const identity = area === undefined ? null : identityOf(area);
    if (
      area === undefined ||
      !pageAreaIds.has(areaId) ||
      !isMappedToPage(identity, page.page_id) ||
      !identity.section_ids.includes(section.section_id)
    ) {
      throw new ApiError(
        `Section ${section.section_id} references a missing or conflicting area ${areaId}`,
      );
    }
    members.push(area);
  }
  return members;
}

function firstUnreciprocatedSection(
  page: { readonly sections: readonly Pick<LocationSectionSummary, "section_id" | "area_ids">[] },
  areaId: number,
  sectionIds: readonly number[],
): number | undefined {
  return sectionIds.find(
    (sectionId) =>
      !page.sections.some(
        (section) => section.section_id === sectionId && section.area_ids.includes(areaId),
      ),
  );
}
export function samePageMetadata(
  left: Pick<LocationSummary, "canonical_title" | "permalink">,
  right: Pick<LocationSummary, "canonical_title" | "permalink">,
): boolean {
  return left.canonical_title === right.canonical_title && left.permalink === right.permalink;
}

function assertSamePageMetadata(previous: LocationSummary, next: LocationSummary): void {
  if (!samePageMetadata(previous, next)) {
    throw new ApiError(
      `Conflicting metadata for page ${next.page_id} revision ${next.revision_id}`,
    );
  }
}
type MappedIdentity = Extract<LocationIdentity, { readonly status: "mapped" }>;

function isMappedToPage(
  identity: LocationIdentity | null,
  pageId: number,
): identity is MappedIdentity {
  return identity !== null && identity.status === "mapped" && identity.page_id === pageId;
}

/** Find the mapped page after confirming its membership lists the zone back. */
function requireMappingPage(
  areaId: number,
  identity: MappedIdentity,
  pageById: ReadonlyMap<number, LocationSummary>,
): LocationSummary {
  const page = pageById.get(identity.page_id);
  if (!page || !page.area_ids.includes(areaId)) {
    throw new ApiError(`Mapped area ${areaId} references a missing page membership`);
  }
  if (firstUnreciprocatedSection(page, areaId, identity.section_ids) !== undefined) {
    throw new ApiError(`Mapped area ${areaId} references a missing section membership`);
  }
  return page;
}

/** Check duplicate-free page membership and reciprocal zone/section links. */
function assertPageMembership(
  page: LocationSummary,
  areaById: ReadonlyMap<number, LocationAreaSummary>,
): void {
  const listedAreaIds = new Set<number>();
  for (const areaId of page.area_ids) {
    if (listedAreaIds.has(areaId))
      throw new ApiError(`Duplicate area ${areaId} in page ${page.page_id}`);
    listedAreaIds.add(areaId);
    const area = areaById.get(areaId);
    if (!area || !isMappedToPage(area.location_identity, page.page_id)) {
      throw new ApiError(`Page ${page.page_id} references a missing or conflicting area ${areaId}`);
    }
  }
  for (const section of page.sections) {
    resolveSectionMembers(page, section, listedAreaIds, areaById, (area) => area.location_identity);
  }
}

/** Index exactly the page's member details, each mapped back to that page. */
function indexMemberDetails(
  pageId: number,
  pageIds: ReadonlySet<number>,
  areas: readonly AreaDetail[],
): Map<number, AreaDetail> {
  const detailsById = new Map<number, AreaDetail>();
  for (const areaDetail of areas) {
    const id = areaDetail.area.id;
    if (detailsById.has(id)) throw new ApiError(`Duplicate area detail ${id}`);
    if (!pageIds.has(id) || !isMappedToPage(areaDetail.area.location_identity, pageId)) {
      throw new ApiError(`Area detail ${id} conflicts with page membership`);
    }
    detailsById.set(id, areaDetail);
  }
  if (detailsById.size !== pageIds.size || [...pageIds].some((id) => !detailsById.has(id))) {
    throw new ApiError(`Page ${pageId} detail is missing a member area`);
  }
  return detailsById;
}

function groupChoices(lists: readonly DatasetIndex[]): LocationChoice[] {
  const pages = new Map<
    string,
    { page: LocationSummary; datasets: DatasetIdentity[]; eligible: boolean }
  >();
  const rawZones = new Map<string, { area: LocationAreaSummary; datasets: DatasetIdentity[] }>();

  for (const { dataset, index } of ordered(lists)) {
    const pageById = new Map<number, LocationSummary>();
    for (const page of index.pages) {
      const key = pageIdentity(page);
      const existing = pages.get(key);
      if (existing) {
        assertSamePageMetadata(existing.page, page);
        if (!existing.datasets.some((owner) => owner.id === dataset.id))
          existing.datasets.push(dataset);
      } else {
        pages.set(key, { page, datasets: [dataset], eligible: false });
      }
      const prior = pageById.get(page.page_id);
      if (prior && prior.revision_id !== page.revision_id) {
        throw new ApiError(`Multiple revisions for page ${page.page_id} in one dataset`);
      }
      pageById.set(page.page_id, page);
    }

    const areaById = new Map<number, LocationAreaSummary>();
    for (const area of index.areas) {
      if (areaById.has(area.id)) throw new ApiError(`Duplicate area ${area.id} in location index`);
      areaById.set(area.id, area);
    }
    for (const area of index.areas) {
      if (area.location_identity.status === "mapped") {
        const page = requireMappingPage(area.id, area.location_identity, pageById);
        if (area.has_encounters) {
          const item = pages.get(pageIdentity(page));
          if (item) item.eligible = true;
        }
      } else if (area.has_encounters) {
        const key = zoneIdentity(area);
        const existing = rawZones.get(key);
        if (existing) {
          if (!existing.datasets.some((owner) => owner.id === dataset.id))
            existing.datasets.push(dataset);
        } else {
          rawZones.set(key, { area, datasets: [dataset] });
        }
      }
    }
    for (const page of index.pages) assertPageMembership(page, areaById);
  }

  const choices: LocationChoice[] = [];
  for (const [key, value] of pages) {
    if (value.eligible)
      choices.push({ kind: "page", key, page: value.page, datasets: value.datasets });
  }
  for (const [rawKey, value] of rawZones) {
    choices.push({ kind: "zone", key: rawKey, area: value.area, datasets: value.datasets });
  }
  return choices.sort((left, right) => {
    const leftLabel = left.kind === "page" ? left.page.canonical_title : left.area.rom_name;
    const rightLabel = right.kind === "page" ? right.page.canonical_title : right.area.rom_name;
    return displayCompare(leftLabel, rightLabel) || left.key.localeCompare(right.key);
  });
}

export function buildLocationChoices(
  lists: readonly { readonly dataset: DatasetIdentity; readonly index: LocationIndex }[],
): readonly LocationChoice[] {
  return groupChoices(lists);
}

function groupZones(
  entries: readonly { readonly dataset: DatasetIdentity; readonly detail: AreaDetail }[],
): readonly ZoneGroup[] {
  const grouped = new Map<
    string,
    { entries: { dataset: DatasetIdentity; detail: AreaDetail }[]; variants: Map<string, string> }
  >();
  for (const { dataset, detail } of ordered(entries)) {
    const exactKey = memberIdentity(detail.area);
    let group = grouped.get(exactKey);
    if (!group) {
      group = { entries: [], variants: new Map() };
      grouped.set(exactKey, group);
    }
    const previous = group.variants.get(dataset.game.hack);
    if (previous && previous !== dataset.id)
      throw new ApiError(`Duplicate ${dataset.game.hack} member ${exactKey}`);
    group.variants.set(dataset.game.hack, dataset.id);
    group.entries.push({ dataset, detail });
  }
  return [...grouped.entries()]
    .map(([key, value]) => ({ key, entries: value.entries }))
    .sort((left, right) => {
      const leftId = left.entries[0]?.detail.area.id ?? 0;
      const rightId = right.entries[0]?.detail.area.id ?? 0;
      return leftId - rightId || left.key.localeCompare(right.key);
    });
}

function hasDisplayableTable(detail: AreaDetail): boolean {
  return detail.area.encounter_source.status !== "no_table" || detail.headbutt_encounters !== null;
}

export function groupLocationDetails(
  entries: readonly { readonly dataset: DatasetIdentity; readonly detail: LocationPageDetail }[],
): LocationPageGroups {
  const pages = new Map<
    string,
    {
      page: LocationSummary;
      owners: Map<string, DatasetIdentity>;
      pageAreas: { dataset: DatasetIdentity; detail: AreaDetail }[];
      sections: Map<
        string,
        {
          section: LocationSectionDetail;
          owners: Map<string, DatasetIdentity>;
          members: { dataset: DatasetIdentity; detail: AreaDetail }[];
        }
      >;
    }
  >();

  for (const { dataset, detail } of ordered(entries)) {
    const page = detail.page;
    const key = pageIdentity(page);
    let group = pages.get(key);
    if (!group) {
      group = { page, owners: new Map(), pageAreas: [], sections: new Map() };
      pages.set(key, group);
    } else {
      assertSamePageMetadata(group.page, page);
    }
    if (group.owners.has(dataset.game.hack))
      throw new ApiError(`Duplicate page detail for ${dataset.game.hack}`);
    group.owners.set(dataset.game.hack, dataset);

    const pageIds = new Set(page.area_ids);
    const detailsById = indexMemberDetails(page.page_id, pageIds, detail.areas);

    const seenSectionIds = new Set<number>();
    for (const section of page.sections) {
      if (seenSectionIds.has(section.section_id))
        throw new ApiError(`Duplicate section ${section.section_id}`);
      seenSectionIds.add(section.section_id);
      const sectionKey = sectionIdentity(page, section);
      let sectionGroup = group.sections.get(sectionKey);
      if (!sectionGroup) {
        sectionGroup = { section, owners: new Map(), members: [] };
        group.sections.set(sectionKey, sectionGroup);
      }
      sectionGroup.owners.set(dataset.id, dataset);
      for (const areaDetail of resolveSectionMembers(
        page,
        section,
        pageIds,
        detailsById,
        (member) => member.area.location_identity,
      )) {
        if (hasDisplayableTable(areaDetail)) {
          sectionGroup.members.push({ dataset, detail: areaDetail });
        }
      }
    }

    for (const [id, areaDetail] of detailsById) {
      const identity = areaDetail.area.location_identity;
      if (identity.status !== "mapped") throw new ApiError(`Area ${id} is not mapped to its page`);
      const missingSection = firstUnreciprocatedSection(page, id, identity.section_ids);
      if (missingSection !== undefined) {
        throw new ApiError(`Area ${id} references missing section ${missingSection}`);
      }
      if (identity.section_ids.length === 0 && hasDisplayableTable(areaDetail)) {
        group.pageAreas.push({ dataset, detail: areaDetail });
      }
    }
  }

  const pageLevel: ZoneGroup[] = [];
  const sections: SectionGroup[] = [];
  for (const group of pages.values()) {
    pageLevel.push(...groupZones(group.pageAreas));
    for (const [key, section] of group.sections) {
      sections.push({
        key,
        section: section.section,
        datasets: orderedDatasets([...section.owners.values()]),
        members: groupZones(section.members),
      });
    }
  }
  return { pageLevel, sections };
}
