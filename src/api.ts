/**
 * Typed access to SGSS Atlas HTTP resources. Responses are checked at the
 * boundary so an incompatible server response becomes a visible UI failure.
 */

/** Identity of the service that answered. */
export interface ServiceVersion {
  readonly version: string;
  readonly commit: string;
}

/** Result of the readiness probe. */
export interface Readiness {
  readonly status: string;
  readonly database: string;
}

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
  readonly name: string;
  readonly region: Region;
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

/** Area detail and the producer provenance retained for inspection. */
export interface AreaDetail {
  readonly area: AreaSummary & { readonly provenance: readonly FieldOrigin[] };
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
    name: readString(area["name"], `${label}.name`),
    region: readRegion(area["region"], `${label}.region`),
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

/** Read all imported producer/game identities for hack and dataset selection. */
export async function fetchDatasets(): Promise<readonly DatasetIdentity[]> {
  const body = readObject(await fetchJson("/api/datasets"), "dataset list");
  return readArray(body["datasets"], "dataset list.datasets").map(decodeDataset);
}

/** Read areas for one dataset and hack, with an optional database region filter. */
export async function fetchAreas(
  datasetId: string,
  hack: Hack,
  region: Region | "",
): Promise<readonly AreaSummary[]> {
  const query = new URLSearchParams({ dataset_id: datasetId, hack });
  if (region !== "") {
    query.set("region", region);
  }
  const body = readObject(await fetchJson(`/api/areas?${query.toString()}`), "area list");
  return readArray(body["areas"], "area list.areas").map((area) => decodeAreaSummary(area, "area"));
}

/** Read one area's published slots and the provenance needed to inspect them. */
export async function fetchArea(
  areaId: number,
  datasetId: string,
  hack: Hack,
): Promise<AreaDetail> {
  const query = new URLSearchParams({ dataset_id: datasetId, hack, fields: "slots" });
  const body = readObject(
    await fetchJson(`/api/areas/${String(areaId)}?${query.toString()}`),
    "area detail",
  );
  const area = readObject(body["area"], "area detail.area");
  const encountersValue = body["encounters"];
  let encounters: EncounterTable | null = null;
  if (encountersValue !== null) {
    const table = readObject(encountersValue, "area detail.encounters");
    encounters = {
      provenance: readOrigins(table["provenance"], "area detail.encounters.provenance"),
      slots: readArray(table["slots"], "area detail.encounters.slots").map((slot, index) =>
        decodeSlot(slot, `area detail.encounters.slots[${String(index)}]`),
      ),
    };
  }
  return {
    area: {
      ...decodeAreaSummary(area, "area detail.area"),
      provenance: readOrigins(area["provenance"], "area detail.area.provenance"),
    },
    encounters,
  };
}

/** Read the running service's version and the commit it was built from. */
export async function fetchVersion(): Promise<ServiceVersion> {
  const body = readObject(await fetchJson("/api/version"), "version");
  return {
    version: readString(body["version"], "version.version"),
    commit: readString(body["commit"], "version.commit"),
  };
}

/** Read readiness even on non-2xx responses, which describe database failures. */
export async function fetchReadiness(): Promise<Readiness> {
  const response = await fetch("/api/ready", { headers: { accept: "application/json" } });
  const body: unknown = await response.json();
  const readiness = readObject(body, "readiness");
  return {
    status: readString(readiness["status"], "readiness.status"),
    database: readString(readiness["database"], "readiness.database"),
  };
}
