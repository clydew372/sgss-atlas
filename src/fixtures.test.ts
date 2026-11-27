/** Builders for API-shaped test data; each default is the most ordinary published value. */
import type {
  AreaDetail,
  DatasetIdentity,
  EncounterSlot,
  Hack,
  HeadbuttGroup,
  LocationAreaSummary,
  LocationSectionSummary,
  LocationSummary,
  SlotSpecies,
} from "./api";
import type { SectionGroup, ZoneGroup } from "./locationPages";

export const dataset = (hack: Hack, id: string = hack): DatasetIdentity => ({
  id,
  game: { hack, hack_version: "1" },
});
export const sg = dataset("sacred_gold");
export const ss = dataset("storm_silver");

export const species = (id: number, form = 0, name = `Species ${id}`): SlotSpecies => ({
  id,
  form,
  name,
});

export const slot = (overrides: Partial<EncounterSlot> = {}): EncounterSlot => ({
  slot: 0,
  method: "grass",
  time_of_day: "morning",
  rate_bp: 1000,
  species: species(25, 0, "Pikachu"),
  min_level: 5,
  max_level: 5,
  ...overrides,
});

/** A mapped page-level zone of page 10 with a complete, slot-bearing table. */
export const zone = (
  id: number,
  overrides: Partial<LocationAreaSummary> = {},
): LocationAreaSummary => ({
  id,
  rom_name: `Route ${id}`,
  region: "johto",
  rom_map: { matrix_member: 1, event_member: 2 },
  location_identity: { status: "mapped", page_id: 10, section_ids: [] },
  encounter_source: { status: "table", inspection: { status: "complete" } },
  has_encounters: true,
  ...overrides,
});

export const detail = (
  area: LocationAreaSummary,
  slots: readonly EncounterSlot[] | null = [slot()],
  headbutt: AreaDetail["headbutt_encounters"] = null,
): AreaDetail => ({
  area,
  encounters: slots === null ? null : { slots },
  headbutt_encounters: headbutt,
});

/** Headbutt encounters with one slot per listed group; Group C trees at `location`. */
export const headbutt = (
  location: string | null,
  ...groups: readonly [HeadbuttGroup["group"], string, number?][]
): NonNullable<AreaDetail["headbutt_encounters"]> => ({
  special_tree_location: location,
  groups: groups.map(([group, name, rate_bp = 5000], index) => ({
    group,
    slots: [
      { slot: index, rate_bp, species: { id: 190 + index, name }, min_level: 10, max_level: 12 },
    ],
  })),
});

export const page = (overrides: Partial<LocationSummary> = {}): LocationSummary => ({
  page_id: 10,
  revision_id: "18446744073709551615",
  canonical_title: "Route 2",
  permalink: "https://bulbapedia.bulbagarden.net/wiki/Route_2",
  area_ids: [],
  sections: [],
  ...overrides,
});

export const section = (
  id: number,
  path: readonly string[],
  areaIds: readonly number[] = [],
): LocationSectionSummary => ({
  section_id: id,
  heading_path: path,
  coverage: { status: "verified" },
  guide_scope: { status: "in_scope" },
  area_ids: areaIds,
});

export const zoneGroup = (
  key: string,
  ...details: readonly (readonly [DatasetIdentity, AreaDetail])[]
): ZoneGroup => ({
  key,
  entries: details.map(([owner, areaDetail]) => ({ dataset: owner, detail: areaDetail })),
});

/** A verified section whose members are one zone group per detail, all from `sg`. */
export const sectionGroup = (
  path: readonly string[],
  ...details: readonly AreaDetail[]
): SectionGroup => ({
  key: `section-${path.join("/")}`,
  section: section(
    details[0]?.area.id ?? 0,
    path,
    details.map(({ area }) => area.id),
  ),
  datasets: [sg],
  members: details.map((member) => zoneGroup(`zone-${member.area.id}`, [sg, member])),
});
