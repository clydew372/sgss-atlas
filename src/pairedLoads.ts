import { ApiError, fetchArea, fetchLocation, fetchLocations, type DatasetIdentity } from "./api";
import { hackName } from "./hacks";
import {
  buildLocationChoices,
  buildRegionTargets,
  groupLocationDetails,
  type LocationChoice,
  type LocationPageGroups,
  type RegionTarget,
  type ZoneGroup,
} from "./locationPages";

export type PairedDetail =
  | { readonly kind: "page"; readonly groups: LocationPageGroups }
  | { readonly kind: "zone"; readonly group: ZoneGroup };

export function failureMessage(error: unknown): string {
  return error instanceof ApiError ? error.message : "The request could not be completed.";
}

/** Load once per hack; a failure names the hack it came from. */
function perHack<T>(
  datasets: readonly DatasetIdentity[],
  load: (dataset: DatasetIdentity) => Promise<T>,
): Promise<T[]> {
  return Promise.all(
    datasets.map((dataset) =>
      load(dataset).catch((error: unknown) => {
        throw new ApiError(`${hackName(dataset.game.hack)}: ${failureMessage(error)}`);
      }),
    ),
  );
}

export interface LoadedLocations {
  readonly choices: readonly LocationChoice[];
  readonly regionTargets: readonly RegionTarget[];
}

export async function loadLocationChoices(
  datasets: readonly DatasetIdentity[],
): Promise<LoadedLocations> {
  const lists = await perHack(datasets, async (dataset) => ({
    dataset,
    index: await fetchLocations(dataset),
  }));
  const choices = buildLocationChoices(lists);
  return { choices, regionTargets: buildRegionTargets(lists, choices) };
}

export async function loadPairedDetail(choice: LocationChoice): Promise<PairedDetail> {
  if (choice.kind === "page") {
    const entries = await perHack(choice.datasets, async (dataset) => ({
      dataset,
      detail: await fetchLocation(choice.page, dataset),
    }));
    return { kind: "page", groups: groupLocationDetails(entries) };
  }
  const entries = await perHack(choice.datasets, async (dataset) => ({
    dataset,
    detail: await fetchArea(choice.area.id, dataset),
  }));
  return { kind: "zone", group: { key: choice.key, entries } };
}
