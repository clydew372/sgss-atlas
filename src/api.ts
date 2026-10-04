/**
 * Typed access to SGSS Atlas HTTP resources. Responses are checked at the
 * boundary so an incompatible server response becomes a visible UI failure.
 */

/** A supported hack identity. */
export type Hack = "sacred_gold" | "storm_silver";

/** A published area region. */
export type Region = "johto" | "kanto" | "postgame";

/** One producer field group's source record. */
export interface FieldOrigin {
  readonly field: string;
  readonly origin: unknown;
}

/** One imported producer/game identity, scoped by its database id. */
export interface DatasetIdentity {
  readonly id: string;
  readonly schema_version: string;
  readonly producer: {
    readonly name: string;
    readonly version: string;
  };
  readonly game: {
    readonly hack: Hack;
    readonly hack_version: string;
    readonly rom_title: string;
    readonly game_code: string;
  };
}

/** Area choice shown for one selected dataset. */
export interface AreaSummary {
  readonly id: number;
  readonly rom_name: string;
  readonly region: Region;
}

export type LocationCoverage =
  | { readonly status: "verified" }
  | { readonly status: "unresolved"; readonly reason: string }
  | { readonly status: "not_applicable"; readonly reason: string };

export type GuideScope =
  | { readonly status: "in_scope" }
  | { readonly status: "out_of_scope"; readonly reason: string }
  | { readonly status: "unresolved"; readonly reason: string };

export type LocationIdentity =
  | { readonly status: "mapped"; readonly page_id: number; readonly section_ids: readonly number[] }
  | { readonly status: "unresolved" | "not_applicable"; readonly reason: string };

export type EncounterSource =
  | { readonly status: "no_table"; readonly member: 255 }
  | {
      readonly status: "table";
      readonly member: number;
      readonly inspection:
        | { readonly status: "complete" }
        | { readonly status: "unresolved"; readonly reason: string };
    }
  | { readonly status: "unresolved"; readonly reason: string };

export interface RomMapResources {
  readonly matrix_member: number;
  readonly event_member: number;
}

/** List-only encounter presence used to filter navigable area choices. */
export interface AreaListSummary extends AreaSummary {
  readonly has_encounters: boolean;
}

export interface LocationSectionSummary {
  readonly section_id: number;
  readonly heading_path: readonly string[];
  readonly coverage: LocationCoverage;
  readonly guide_scope: GuideScope;
  readonly area_ids: readonly number[];
}

export interface LocationSummary {
  readonly page_id: number;
  readonly revision_id: string;
  readonly canonical_title: string;
  readonly permalink: string;
  readonly role: "location_article" | "non_location" | "editorial";
  readonly coverage: LocationCoverage;
  readonly area_ids: readonly number[];
  readonly sections: readonly LocationSectionSummary[];
}

export interface LocationAreaSummary extends AreaSummary {
  readonly rom_map: RomMapResources;
  readonly location_identity: LocationIdentity;
  readonly encounter_source: EncounterSource;
  readonly has_encounters: boolean;
}

export interface LocationIndex {
  readonly pages: readonly LocationSummary[];
  readonly areas: readonly LocationAreaSummary[];
}

export interface LocationSectionDetail extends LocationSectionSummary {
  readonly provenance: readonly FieldOrigin[];
}

export interface LocationPageDetail {
  readonly page: LocationSummary & {
    readonly namespace: number;
    readonly source_kind: "media_wiki_revision_json" | "raw_html";
    readonly source_path: string;
    readonly source_sha256: string;
    readonly readable_path: string;
    readonly readable_sha256: string;
    readonly provenance: readonly FieldOrigin[];
    readonly sections: readonly LocationSectionDetail[];
  };
  readonly areas: readonly AreaDetail[];
}
/** Species/form facts attached to one encounter slot. */
export interface SlotSpecies {
  readonly id: number;
  readonly form: number;
  readonly name: string;
  readonly provenance: readonly FieldOrigin[];
}

/** An exact published encounter slot. */
export interface EncounterSlot {
  readonly slot: number;
  readonly method: string;
  readonly time_of_day: string;
  readonly rate_bp: number;
  readonly species: SlotSpecies;
  readonly min_level: number;
  readonly max_level: number;
}

/** Published encounter data; null means no table was published. */
export interface EncounterTable {
  readonly provenance: readonly FieldOrigin[];
  readonly slots: readonly EncounterSlot[];
}

/** A full area view, including the exact ROM and canonical evidence states. */
export interface AreaDetail {
  readonly area: AreaSummary & {
    readonly rom_map: RomMapResources;
    readonly location_identity: LocationIdentity;
    readonly encounter_source: EncounterSource;
    readonly provenance: readonly FieldOrigin[];
  };
  readonly encounters: EncounterTable | null;
}

/** Failure raised when an API response cannot be consumed. */
export class ApiError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = "ApiError";
  }
}

function readObject(value: unknown, label: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new ApiError(`${label} is not an object`);
  }
  return value as Record<string, unknown>;
}

function readString(value: unknown, label: string): string {
  if (typeof value !== "string") {
    throw new ApiError(`${label} is not a string`);
  }
  return value;
}

function readInteger(value: unknown, label: string, minimum: number, maximum: number): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < minimum || value > maximum) {
    throw new ApiError(`${label} is outside its integer range`);
  }
  return value;
}

function readArray(value: unknown, label: string): readonly unknown[] {
  if (!Array.isArray(value)) {
    throw new ApiError(`${label} is not an array`);
  }
  return value;
}

function readHack(value: unknown, label: string): Hack {
  const hack = readString(value, label);
  if (hack !== "sacred_gold" && hack !== "storm_silver") {
    throw new ApiError(`${label} is not a supported hack`);
  }
  return hack;
}

function readRegion(value: unknown, label: string): Region {
  const region = readString(value, label);
  if (region !== "johto" && region !== "kanto" && region !== "postgame") {
    throw new ApiError(`${label} is not a supported region`);
  }
  return region;
}

function readOrigins(value: unknown, label: string): readonly FieldOrigin[] {
  return readArray(value, label).map((entry, index) => {
    const source = readObject(entry, `${label}[${String(index)}]`);
    if (!("origin" in source)) {
      throw new ApiError(`${label}[${String(index)}].origin is missing`);
    }
    return {
      field: readString(source["field"], `${label}[${String(index)}].field`),
      origin: source["origin"],
    };
  });
}

function decodeReasonStatus<T extends string>(
  value: unknown,
  label: string,
  statuses: readonly T[],
): { readonly status: T; readonly reason?: string } {
  const tagged = readObject(value, label);
  const status = readString(tagged["status"], `${label}.status`);
  if (!statuses.includes(status as T)) {
    throw new ApiError(`${label}.status is not supported`);
  }
  if (status === "verified" || status === "in_scope") {
    return { status: status as T };
  }
  return { status: status as T, reason: readString(tagged["reason"], `${label}.reason`) };
}

function decodeCoverage(value: unknown, label: string): LocationCoverage {
  const tagged = decodeReasonStatus(value, label, [
    "verified",
    "unresolved",
    "not_applicable",
  ] as const);
  if (tagged.status === "verified") return { status: "verified" };
  return { status: tagged.status, reason: tagged.reason ?? "" };
}

function decodeGuideScope(value: unknown, label: string): GuideScope {
  const tagged = decodeReasonStatus(value, label, [
    "in_scope",
    "out_of_scope",
    "unresolved",
  ] as const);
  if (tagged.status === "in_scope") return { status: "in_scope" };
  return { status: tagged.status, reason: tagged.reason ?? "" };
}

function decodeUniqueIds(
  value: unknown,
  label: string,
  minimum: number,
  maximum: number,
): readonly number[] {
  const ids = readArray(value, label).map((item, index) =>
    readInteger(item, `${label}[${String(index)}]`, minimum, maximum),
  );
  if (new Set(ids).size !== ids.length) {
    throw new ApiError(`${label} contains duplicate IDs`);
  }
  return ids;
}

function decodeLocationIdentity(value: unknown, label: string): LocationIdentity {
  const identity = readObject(value, label);
  const status = readString(identity["status"], `${label}.status`);
  if (status === "mapped") {
    return {
      status,
      page_id: readInteger(identity["page_id"], `${label}.page_id`, 1, 4_294_967_295),
      section_ids: decodeUniqueIds(
        identity["section_ids"],
        `${label}.section_ids`,
        1,
        4_294_967_295,
      ),
    };
  }
  if (status === "unresolved" || status === "not_applicable") {
    return { status, reason: readString(identity["reason"], `${label}.reason`) };
  }
  throw new ApiError(`${label}.status is not supported`);
}

function decodeEncounterSource(value: unknown, label: string): EncounterSource {
  const source = readObject(value, label);
  const status = readString(source["status"], `${label}.status`);
  if (status === "no_table") {
    readInteger(source["member"], `${label}.member`, 255, 255);
    return { status, member: 255 };
  }
  if (status === "unresolved") {
    return { status, reason: readString(source["reason"], `${label}.reason`) };
  }
  if (status === "table") {
    const inspection = readObject(source["inspection"], `${label}.inspection`);
    const inspectionStatus = readString(inspection["status"], `${label}.inspection.status`);
    const decodedInspection =
      inspectionStatus === "complete"
        ? { status: "complete" as const }
        : inspectionStatus === "unresolved"
          ? {
              status: "unresolved" as const,
              reason: readString(inspection["reason"], `${label}.inspection.reason`),
            }
          : null;
    if (decodedInspection === null) {
      throw new ApiError(`${label}.inspection.status is not supported`);
    }
    return {
      status,
      member: readInteger(source["member"], `${label}.member`, 0, 254),
      inspection: decodedInspection,
    };
  }
  throw new ApiError(`${label}.status is not supported`);
}

function decodeRomMap(value: unknown, label: string): RomMapResources {
  const map = readObject(value, label);
  return {
    matrix_member: readInteger(map["matrix_member"], `${label}.matrix_member`, 0, 65_535),
    event_member: readInteger(map["event_member"], `${label}.event_member`, 0, 65_535),
  };
}

function decodeSectionSummary(value: unknown, label: string): LocationSectionSummary {
  const section = readObject(value, label);
  const heading = readArray(section["heading_path"], `${label}.heading_path`).map((part, index) =>
    readString(part, `${label}.heading_path[${String(index)}]`),
  );
  return {
    section_id: readInteger(section["section_id"], `${label}.section_id`, 1, 4_294_967_295),
    heading_path: heading,
    coverage: decodeCoverage(section["coverage"], `${label}.coverage`),
    guide_scope: decodeGuideScope(section["guide_scope"], `${label}.guide_scope`),
    area_ids: decodeUniqueIds(section["area_ids"], `${label}.area_ids`, 0, 65_535),
  };
}

function decodeLocationSummary(value: unknown, label: string): LocationSummary {
  const page = readObject(value, label);
  const revision = readString(page["revision_id"], `${label}.revision_id`);
  if (
    !/^(0|[1-9][0-9]{0,19})$/.test(revision) ||
    (revision.length === 20 && revision > "18446744073709551615")
  ) {
    throw new ApiError(`${label}.revision_id is not a canonical decimal u64`);
  }
  const role = readString(page["role"], `${label}.role`);
  if (role !== "location_article" && role !== "non_location" && role !== "editorial") {
    throw new ApiError(`${label}.role is not supported`);
  }
  const sections = readArray(page["sections"], `${label}.sections`).map((section, index) =>
    decodeSectionSummary(section, `${label}.sections[${String(index)}]`),
  );
  if (new Set(sections.map(({ section_id }) => section_id)).size !== sections.length) {
    throw new ApiError(`${label}.sections contains duplicate IDs`);
  }
  return {
    page_id: readInteger(page["page_id"], `${label}.page_id`, 1, 4_294_967_295),
    revision_id: revision,
    canonical_title: readString(page["canonical_title"], `${label}.canonical_title`),
    permalink: readBulbapediaPermalink(page["permalink"], `${label}.permalink`),
    role,
    coverage: decodeCoverage(page["coverage"], `${label}.coverage`),
    area_ids: decodeUniqueIds(page["area_ids"], `${label}.area_ids`, 0, 65_535),
    sections,
  };
}

function readBulbapediaPermalink(value: unknown, label: string): string {
  const permalink = readString(value, label);
  let url: URL;
  try {
    url = new URL(permalink);
  } catch {
    throw new ApiError(`${label} is not a valid URL`);
  }
  if (
    url.protocol !== "https:" ||
    url.hostname !== "bulbapedia.bulbagarden.net" ||
    url.username !== "" ||
    url.password !== ""
  ) {
    throw new ApiError(`${label} is not an HTTPS Bulbapedia permalink`);
  }
  return permalink;
}

function decodeLocationAreaSummary(value: unknown, label: string): LocationAreaSummary {
  const area = readObject(value, label);
  if (typeof area["has_encounters"] !== "boolean") {
    throw new ApiError(`${label}.has_encounters is not a boolean`);
  }
  return {
    ...decodeAreaSummary(area, label),
    rom_map: decodeRomMap(area["rom_map"], `${label}.rom_map`),
    location_identity: decodeLocationIdentity(
      area["location_identity"],
      `${label}.location_identity`,
    ),
    encounter_source: decodeEncounterSource(area["encounter_source"], `${label}.encounter_source`),
    has_encounters: area["has_encounters"],
  };
}

async function fetchJson(path: string): Promise<unknown> {
  const response = await fetch(path, { headers: { accept: "application/json" } });
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new ApiError(`${path} returned invalid JSON (HTTP ${String(response.status)})`);
  }
  if (!response.ok) {
    const errorBody = readObject(body, `${path} error`);
    const message =
      typeof errorBody["error"] === "string"
        ? errorBody["error"]
        : `${path} answered ${String(response.status)}`;
    throw new ApiError(message);
  }
  return body;
}

function decodeDataset(value: unknown): DatasetIdentity {
  const dataset = readObject(value, "dataset");
  const producer = readObject(dataset["producer"], "dataset.producer");
  const game = readObject(dataset["game"], "dataset.game");
  return {
    id: readString(dataset["id"], "dataset.id"),
    schema_version: readString(dataset["schema_version"], "dataset.schema_version"),
    producer: {
      name: readString(producer["name"], "dataset.producer.name"),
      version: readString(producer["version"], "dataset.producer.version"),
    },
    game: {
      hack: readHack(game["hack"], "dataset.game.hack"),
      hack_version: readString(game["hack_version"], "dataset.game.hack_version"),
      rom_title: readString(game["rom_title"], "dataset.game.rom_title"),
      game_code: readString(game["game_code"], "dataset.game.game_code"),
    },
  };
}

function decodeAreaSummary(value: unknown, label: string): AreaSummary {
  const area = readObject(value, label);
  return {
    id: readInteger(area["id"], `${label}.id`, 0, 65_535),
    rom_name: readString(area["rom_name"], `${label}.rom_name`),
    region: readRegion(area["region"], `${label}.region`),
  };
}

function decodeAreaListSummary(value: unknown, label: string): AreaListSummary {
  const area = readObject(value, label);
  const hasEncounters = area["has_encounters"];
  if (typeof hasEncounters !== "boolean") {
    throw new ApiError(`${label}.has_encounters is not a boolean`);
  }
  return {
    ...decodeAreaSummary(area, label),
    has_encounters: hasEncounters,
  };
}

function decodeSlot(value: unknown, label: string): EncounterSlot {
  const slot = readObject(value, label);
  const species = readObject(slot["species"], `${label}.species`);
  return {
    slot: readInteger(slot["slot"], `${label}.slot`, 0, 255),
    method: readString(slot["method"], `${label}.method`),
    time_of_day: readString(slot["time_of_day"], `${label}.time_of_day`),
    rate_bp: readInteger(slot["rate_bp"], `${label}.rate_bp`, 0, 10_000),
    species: {
      id: readInteger(species["id"], `${label}.species.id`, 1, 493),
      form: readInteger(species["form"], `${label}.species.form`, 0, 31),
      name: readString(species["name"], `${label}.species.name`),
      provenance: readOrigins(species["provenance"], `${label}.species.provenance`),
    },
    min_level: readInteger(slot["min_level"], `${label}.min_level`, 1, 100),
    max_level: readInteger(slot["max_level"], `${label}.max_level`, 1, 100),
  };
}

/** Read the sole published producer/game identity for each hack. */
export async function fetchDatasets(): Promise<readonly DatasetIdentity[]> {
  const body = readObject(
    await fetchJson("/api/datasets?published=true"),
    "published dataset list",
  );
  const datasets = readArray(body["datasets"], "published dataset list.datasets").map(
    decodeDataset,
  );
  const seenHacks: Record<Hack, boolean> = {
    sacred_gold: false,
    storm_silver: false,
  };
  for (const dataset of datasets) {
    if (seenHacks[dataset.game.hack]) {
      throw new ApiError(
        `Multiple published datasets were returned for ${dataset.game.hack.replaceAll("_", " ")}.`,
      );
    }
    seenHacks[dataset.game.hack] = true;
  }
  return datasets;
}

/** Read all published areas for one dataset and hack, without region filtering. */
export async function fetchAreas(
  datasetId: string,
  hack: Hack,
): Promise<readonly AreaListSummary[]> {
  const query = new URLSearchParams({
    dataset_id: datasetId,
    hack,
    fields: "encounter_presence",
  });
  const body = readObject(await fetchJson(`/api/areas?${query.toString()}`), "area list");
  return readArray(body["areas"], "area list.areas").map((area) =>
    decodeAreaListSummary(area, "area"),
  );
}

/** Decode one exact-zone response, shared by standalone and page-member reads. */
export function decodeAreaDetail(value: unknown, label: string): AreaDetail {
  const body = readObject(value, label);
  const area = readObject(body["area"], `${label}.area`);
  const encountersValue = body["encounters"];
  let encounters: EncounterTable | null = null;
  if (encountersValue !== null) {
    const table = readObject(encountersValue, `${label}.encounters`);
    encounters = {
      provenance: readOrigins(table["provenance"], `${label}.encounters.provenance`),
      slots: readArray(table["slots"], `${label}.encounters.slots`).map((slot, index) =>
        decodeSlot(slot, `${label}.encounters.slots[${String(index)}]`),
      ),
    };
  }
  return {
    area: {
      ...decodeAreaSummary(area, `${label}.area`),
      rom_map: decodeRomMap(area["rom_map"], `${label}.area.rom_map`),
      location_identity: decodeLocationIdentity(
        area["location_identity"],
        `${label}.area.location_identity`,
      ),
      encounter_source: decodeEncounterSource(
        area["encounter_source"],
        `${label}.area.encounter_source`,
      ),
      provenance: readOrigins(area["provenance"], `${label}.area.provenance`),
    },
    encounters,
  };
}

/** Read a v9 location index, retaining each database identity separately. */
export async function fetchLocations(datasetId: string, hack: Hack): Promise<LocationIndex> {
  const query = new URLSearchParams({ dataset_id: datasetId, hack });
  const body = readObject(await fetchJson(`/api/locations?${query.toString()}`), "location index");
  const pages = readArray(body["pages"], "location index.pages").map((page, index) =>
    decodeLocationSummary(page, `location index.pages[${String(index)}]`),
  );
  const areas = readArray(body["areas"], "location index.areas").map((area, index) =>
    decodeLocationAreaSummary(area, `location index.areas[${String(index)}]`),
  );
  if (new Set(pages.map(({ page_id }) => page_id)).size !== pages.length) {
    throw new ApiError("location index.pages contains duplicate IDs");
  }
  if (new Set(areas.map(({ id }) => id)).size !== areas.length) {
    throw new ApiError("location index.areas contains duplicate IDs");
  }
  return { pages, areas };
}

/** Read one complete canonical page and every member-zone encounter table. */
export async function fetchLocation(
  pageId: number,
  revisionId: string,
  datasetId: string,
  hack: Hack,
): Promise<LocationPageDetail> {
  readInteger(pageId, "page_id", 1, 4_294_967_295);
  const revision = readString(revisionId, "revision_id");
  if (
    !/^(0|[1-9][0-9]{0,19})$/.test(revision) ||
    (revision.length === 20 && revision > "18446744073709551615")
  ) {
    throw new ApiError("revision_id is not a canonical decimal u64");
  }
  const query = new URLSearchParams({
    dataset_id: datasetId,
    hack,
    revision_id: revision,
    fields: "slots",
  });
  const body = readObject(
    await fetchJson(`/api/locations/${String(pageId)}?${query.toString()}`),
    "location detail",
  );
  const pageValue = readObject(body["page"], "location detail.page");
  const summary = decodeLocationSummary(pageValue, "location detail.page");
  if (summary.page_id !== pageId || summary.revision_id !== revision) {
    throw new ApiError("location detail returned a different page revision");
  }
  const sections = readArray(pageValue["sections"], "location detail.page.sections").map(
    (section, index) => {
      const label = `location detail.page.sections[${String(index)}]`;
      return {
        ...decodeSectionSummary(section, label),
        provenance: readOrigins(readObject(section, label)["provenance"], `${label}.provenance`),
      };
    },
  );
  const namespace = readInteger(
    pageValue["namespace"],
    "location detail.page.namespace",
    0,
    65_535,
  );
  const sourceKind = readString(pageValue["source_kind"], "location detail.page.source_kind");
  if (sourceKind !== "media_wiki_revision_json" && sourceKind !== "raw_html") {
    throw new ApiError("location detail.page.source_kind is not supported");
  }
  const areas = readArray(body["areas"], "location detail.areas").map((area, index) =>
    decodeAreaDetail(area, `location detail.areas[${String(index)}]`),
  );
  const memberIds = areas.map(({ area }) => area.id);
  if (new Set(memberIds).size !== memberIds.length) {
    throw new ApiError("location detail.areas contains duplicate IDs");
  }
  if (
    memberIds.length !== summary.area_ids.length ||
    summary.area_ids.some((areaId) => !memberIds.includes(areaId))
  ) {
    throw new ApiError("location detail.areas does not match page membership");
  }
  return {
    page: {
      ...summary,
      namespace,
      source_kind: sourceKind,
      source_path: readString(pageValue["source_path"], "location detail.page.source_path"),
      source_sha256: readString(pageValue["source_sha256"], "location detail.page.source_sha256"),
      readable_path: readString(pageValue["readable_path"], "location detail.page.readable_path"),
      readable_sha256: readString(
        pageValue["readable_sha256"],
        "location detail.page.readable_sha256",
      ),
      provenance: readOrigins(pageValue["provenance"], "location detail.page.provenance"),
      sections,
    },
    areas,
  };
}

/** Read one area's slots and the provenance needed to inspect them. */
export async function fetchArea(
  areaId: number,
  datasetId: string,
  hack: Hack,
): Promise<AreaDetail> {
  const query = new URLSearchParams({ dataset_id: datasetId, hack, fields: "slots" });
  return decodeAreaDetail(
    await fetchJson(`/api/areas/${String(areaId)}?${query.toString()}`),
    "area detail",
  );
}
