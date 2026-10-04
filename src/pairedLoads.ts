/** Per-dataset requests whose results the browser shows side by side. */
import { ApiError, fetchArea, fetchLocation, fetchLocations, type DatasetIdentity } from "./api";
import { hackName } from "./hacks";
import {
  buildLocationChoices,
  groupLocationDetails,
  type LocationChoice,
  type LocationPageGroups,
  type ZoneGroup,
} from "./locationPages";

export interface PairedLocations {
  readonly key: string;
  readonly choices: readonly LocationChoice[];
}

export type PairedDetail =
  | { readonly key: string; readonly kind: "page"; readonly groups: LocationPageGroups }
  | { readonly key: string; readonly kind: "zone"; readonly group: ZoneGroup };

/** Return the API message or the shared fallback for a non-API failure. */
export function failureMessage(error: unknown): string {
  return error instanceof ApiError ? error.message : "The request could not be completed.";
}

async function withHackFailurePrefix<T>(
  dataset: DatasetIdentity,
  load: () => Promise<T>,
): Promise<T> {
  try {
    return await load();
  } catch (error: unknown) {
    throw new ApiError(`${hackName(dataset.game.hack)}: ${failureMessage(error)}`);
  }
}

/** Load and group the location indexes for every published dataset. */
export function loadLocationChoices(
  datasets: readonly DatasetIdentity[],
  key: string,
): Promise<PairedLocations> {
  return Promise.all(
    datasets.map((dataset) =>
      withHackFailurePrefix(dataset, async () => ({
        dataset,
        index: await fetchLocations(dataset.id, dataset.game.hack),
      })),
    ),
  ).then((lists) => ({ key, choices: buildLocationChoices(lists) }));
}

/** Load the selected page or zone from every dataset represented by its choice. */
export function loadPairedDetail(choice: LocationChoice, key: string): Promise<PairedDetail> {
  return choice.kind === "page" ? loadPageDetail(choice, key) : loadZoneDetail(choice, key);
}

async function loadPageDetail(
  choice: Extract<LocationChoice, { readonly kind: "page" }>,
  key: string,
): Promise<PairedDetail> {
  const entries = await Promise.all(
    choice.datasets.map((dataset) =>
      withHackFailurePrefix(dataset, async () => {
        const detail = await fetchLocation(
          choice.page.page_id,
          choice.page.revision_id,
          dataset.id,
          dataset.game.hack,
        );
        if (
          detail.page.canonical_title !== choice.page.canonical_title ||
          detail.page.permalink !== choice.page.permalink
        ) {
          throw new ApiError("The returned place does not match the selected place.");
        }
        return { dataset, detail };
      }),
    ),
  );
  return { key, kind: "page", groups: groupLocationDetails(entries) };
}

async function loadZoneDetail(
  choice: Extract<LocationChoice, { readonly kind: "zone" }>,
  key: string,
): Promise<PairedDetail> {
  const entries = await Promise.all(
    choice.datasets.map((dataset) =>
      withHackFailurePrefix(dataset, async () => {
        const detail = await fetchArea(choice.area.id, dataset.id, dataset.game.hack);
        const area = detail.area;
        if (
          area.id !== choice.area.id ||
          area.rom_name !== choice.area.rom_name ||
          area.region !== choice.area.region ||
          area.rom_map.matrix_member !== choice.area.rom_map.matrix_member ||
          area.rom_map.event_member !== choice.area.rom_map.event_member ||
          area.location_identity.status !== choice.area.location_identity.status
        ) {
          throw new ApiError("The returned zone does not match the selected zone.");
        }
        return { dataset, detail };
      }),
    ),
  );
  return { key, kind: "zone", group: { key: choice.key, entries } };
}
