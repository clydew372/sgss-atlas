import { ApiError, fetchArea, fetchLocation, fetchLocations, type DatasetIdentity } from "./api";
import { hackName } from "./hacks";
import {
  buildLocationChoices,
  buildRegionTargets,
  samePageMetadata,
  zoneIdentity,
  groupLocationDetails,
  type DatasetAreaDetail,
  type DatasetIndex,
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

export interface LoadedLocations {
  readonly choices: readonly LocationChoice[];
  readonly regionTargets: readonly RegionTarget[];
}

export function loadLocationChoices(
  datasets: readonly DatasetIdentity[],
): Promise<LoadedLocations> {
  return Promise.all(
    datasets.map((dataset) =>
      withHackFailurePrefix<DatasetIndex>(
        dataset,
        async (): Promise<DatasetIndex> => ({
          dataset,
          index: await fetchLocations(dataset),
        }),
      ),
    ),
  ).then((lists) => {
    const choices = buildLocationChoices(lists);
    return { choices, regionTargets: buildRegionTargets(lists, choices) };
  });
}

export function loadPairedDetail(choice: LocationChoice): Promise<PairedDetail> {
  return choice.kind === "page" ? loadPageDetail(choice) : loadZoneDetail(choice);
}

async function loadPageDetail(
  choice: Extract<LocationChoice, { readonly kind: "page" }>,
): Promise<PairedDetail> {
  const entries = await Promise.all(
    choice.datasets.map((dataset) =>
      withHackFailurePrefix(dataset, async () => {
        const detail = await fetchLocation(choice.page, dataset);
        if (!samePageMetadata(detail.page, choice.page)) {
          throw new ApiError("The returned place does not match the selected place.");
        }
        return { dataset, detail };
      }),
    ),
  );
  return { kind: "page", groups: groupLocationDetails(entries) };
}

async function loadZoneDetail(
  choice: Extract<LocationChoice, { readonly kind: "zone" }>,
): Promise<PairedDetail> {
  const entries = await Promise.all(
    choice.datasets.map((dataset) =>
      withHackFailurePrefix<DatasetAreaDetail>(dataset, async (): Promise<DatasetAreaDetail> => {
        const detail = await fetchArea(choice.area.id, dataset);
        if (zoneIdentity(detail.area) !== zoneIdentity(choice.area)) {
          throw new ApiError("The returned zone does not match the selected zone.");
        }
        return { dataset, detail };
      }),
    ),
  );
  return { kind: "zone", group: { key: choice.key, entries } };
}
