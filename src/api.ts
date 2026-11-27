/**
 * Typed access to SGSS Atlas HTTP resources. The API serves only
 * producer-attested datasets and ships in the same container as this bundle,
 * so responses are typed by the fields the browser reads rather than
 * re-validated; a failed request becomes an `ApiError` the UI can show.
 */

export type Hack = "sacred_gold" | "storm_silver";
export type Region = "johto" | "kanto" | "postgame";
/** The schema's closed time vocabulary; `all` is an all-day slot. */
export type TimeOfDay = "morning" | "day" | "night" | "all";

/** One imported producer/game identity, scoped by its database id. */
export interface DatasetIdentity {
  readonly id: string;
  readonly game: { readonly hack: Hack; readonly hack_version: string };
}

/** A tagged producer state; only its status is read. */
interface Status<T extends string> {
  readonly status: T;
  readonly reason?: string;
}

export type LocationIdentity =
  | { readonly status: "mapped"; readonly page_id: number; readonly section_ids: readonly number[] }
  | Status<"unresolved" | "not_applicable">;

export type EncounterSource =
  | Status<"no_table">
  | Status<"unresolved">
  | { readonly status: "table"; readonly inspection: Status<"complete" | "unresolved"> };

export interface ZoneSummary {
  readonly id: number;
  readonly rom_name: string;
  readonly region: Region;
  readonly rom_map: { readonly matrix_member: number; readonly event_member: number };
  readonly location_identity: LocationIdentity;
  readonly encounter_source: EncounterSource;
}

export interface LocationAreaSummary extends ZoneSummary {
  readonly has_encounters: boolean;
}

export interface LocationSectionSummary {
  readonly section_id: number;
  readonly heading_path: readonly string[];
  readonly coverage: Status<"verified" | "unresolved" | "not_applicable">;
  readonly guide_scope: Status<"in_scope" | "out_of_scope" | "unresolved">;
  readonly area_ids: readonly number[];
}

export interface LocationSummary {
  readonly page_id: number;
  readonly revision_id: string;
  readonly canonical_title: string;
  readonly permalink: string;
  readonly area_ids: readonly number[];
  readonly sections: readonly LocationSectionSummary[];
}

export interface LocationIndex {
  readonly pages: readonly LocationSummary[];
  readonly areas: readonly LocationAreaSummary[];
}

export interface SlotSpecies {
  readonly id: number;
  readonly form: number;
  readonly name: string;
}

/** An exact published encounter slot. */
export interface EncounterSlot {
  readonly slot: number;
  readonly method: string;
  readonly time_of_day: TimeOfDay;
  readonly rate_bp: number;
  readonly species: SlotSpecies;
  readonly min_level: number;
  readonly max_level: number;
}

/** One Headbutt group's slots; the producer publishes no form for them. */
export interface HeadbuttGroup {
  readonly group: "a" | "b" | "c";
  readonly slots: readonly (Omit<EncounterSlot, "method" | "time_of_day" | "species"> & {
    readonly species: Omit<SlotSpecies, "form">;
  })[];
}

/** A full area view, including the exact ROM and canonical evidence states. */
export interface AreaDetail {
  readonly area: ZoneSummary;
  /** Null means no encounter table was published. */
  readonly encounters: { readonly slots: readonly EncounterSlot[] } | null;
  /** Null means the imported schema has no Headbutt encounter family. */
  readonly headbutt_encounters: {
    /** Where the special (Group C) trees are, when the producer published it. */
    readonly special_tree_location: string | null;
    readonly groups: readonly HeadbuttGroup[];
  } | null;
}

export interface LocationPageDetail {
  readonly page: LocationSummary;
  readonly areas: readonly AreaDetail[];
}

export class ApiError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = "ApiError";
  }
}

/** GET a JSON resource; a non-2xx answer throws its JSON `error` message. */
async function fetchJson<T>(path: string, query: Record<string, string>): Promise<T> {
  const response = await fetch(`${path}?${new URLSearchParams(query).toString()}`, {
    headers: { accept: "application/json" },
  });
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new ApiError(`${path} returned invalid JSON (HTTP ${String(response.status)})`);
  }
  if (!response.ok) {
    const message = (body as { readonly error?: unknown } | null)?.error;
    throw new ApiError(
      typeof message === "string" ? message : `${path} answered ${String(response.status)}`,
    );
  }
  return body as T;
}

function scope(dataset: DatasetIdentity): Record<string, string> {
  return { dataset_id: dataset.id, hack: dataset.game.hack };
}

/** Read the published dataset of each hack; the API holds at most one per hack. */
export async function fetchDatasets(): Promise<readonly DatasetIdentity[]> {
  const body = await fetchJson<{ readonly datasets: readonly DatasetIdentity[] }>("/api/datasets", {
    published: "true",
  });
  return body.datasets;
}

/** Read one dataset's canonical page index and raw zones. */
export function fetchLocations(dataset: DatasetIdentity): Promise<LocationIndex> {
  return fetchJson("/api/locations", scope(dataset));
}

/** Read one pinned page revision with every member zone's encounters. */
export function fetchLocation(
  page: Pick<LocationSummary, "page_id" | "revision_id">,
  dataset: DatasetIdentity,
): Promise<LocationPageDetail> {
  return fetchJson(`/api/locations/${String(page.page_id)}`, {
    ...scope(dataset),
    revision_id: page.revision_id,
    fields: "slots",
  });
}

/** Read one area's published encounter slots. */
export function fetchArea(areaId: number, dataset: DatasetIdentity): Promise<AreaDetail> {
  return fetchJson(`/api/areas/${String(areaId)}`, { ...scope(dataset), fields: "slots" });
}
