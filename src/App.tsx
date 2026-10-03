import { useCallback, useEffect, useRef, useState } from "react";

import {
  ApiError,
  fetchArea,
  fetchAreas,
  fetchDatasets,
  type AreaDetail,
  type AreaSummary,
  type DatasetIdentity,
  type Hack,
  type SlotSpecies,
  type Region,
} from "./api";
import presentation from "./bulbapediaPresentation.json";
import { buildCombinedEncounterCharts, formatBasisPoints, formatLevels } from "./encounterCharts";

type EncounterIcon = {
  readonly filename: string;
  readonly width: number;
  readonly height: number;
};
type EncounterPresentation = {
  readonly species: Readonly<
    Record<string, { readonly background: string; readonly border: string }>
  >;
  readonly icons: Readonly<
    Record<"morning" | "day" | "night", EncounterIcon> & Partial<Record<string, EncounterIcon>>
  >;
};
const encounterPresentation = presentation as EncounterPresentation;

type LoadState<T> =
  | { readonly kind: "idle" }
  | { readonly kind: "loading" }
  | { readonly kind: "ready"; readonly value: T }
  | { readonly kind: "failed"; readonly message: string };

const EMPTY_DATASETS: readonly DatasetIdentity[] = [];
const HACKS: readonly Hack[] = ["sacred_gold", "storm_silver"];

function hackName(hack: Hack): string {
  return hack === "sacred_gold" ? "Sacred Gold" : "Storm Silver";
}

function areaKey(area: AreaSummary): string {
  return JSON.stringify([area.id, area.name, area.region]);
}

interface AreaChoice {
  readonly key: string;
  readonly area: AreaSummary;
  readonly datasets: readonly DatasetIdentity[];
}

interface PairedAreas {
  readonly key: string;
  readonly choices: readonly AreaChoice[];
}

interface PairedDetail {
  readonly key: string;
  readonly entries: readonly { readonly dataset: DatasetIdentity; readonly detail: AreaDetail }[];
}
const REGIONS: readonly { readonly value: Region | ""; readonly label: string }[] = [
  { value: "", label: "All regions" },
  { value: "johto", label: "Johto" },
  { value: "kanto", label: "Kanto" },
  { value: "postgame", label: "Postgame" },
];

function failureMessage(error: unknown): string {
  return error instanceof ApiError ? error.message : "The request could not be completed.";
}

function useAsyncResource<T>(
  fetcher: () => Promise<T> | null,
  initialState: LoadState<T> = { kind: "idle" },
): readonly [LoadState<T>, () => void] {
  const [state, setState] = useState<LoadState<T>>(initialState);
  const [revision, setRevision] = useState(0);
  const requestRef = useRef(0);
  const reload = useCallback(() => {
    setRevision((current) => current + 1);
  }, []);

  useEffect(() => {
    const request = requestRef.current + 1;
    requestRef.current = request;
    const promise = fetcher();
    if (promise === null) {
      setState({ kind: "idle" });
    } else {
      setState({ kind: "loading" });
      void promise
        .then((value) => {
          if (requestRef.current === request) {
            setState({ kind: "ready", value });
          }
        })
        .catch((error: unknown) => {
          if (requestRef.current === request) {
            setState({ kind: "failed", message: failureMessage(error) });
          }
        });
    }

    return () => {
      if (requestRef.current === request) {
        requestRef.current += 1;
      }
    };
  }, [fetcher, revision]);

  return [state, reload];
}

function PokemonSprite({
  species,
}: {
  readonly species: Pick<SlotSpecies, "id" | "form">;
}): React.JSX.Element {
  const [imageFailed, setImageFailed] = useState(false);
  const spriteUrl = `/pokemon-sprites/bulbagarden/${String(species.id).padStart(3, "0")}MS3.png`;
  if (species.form !== 0 || imageFailed) {
    return <span className="sprite-unavailable">Sprite unavailable</span>;
  }
  return (
    <img
      className="pokemon-sprite"
      src={spriteUrl}
      width={32}
      height={32}
      loading="lazy"
      alt=""
      onError={() => {
        setImageFailed(true);
      }}
    />
  );
}

const METHOD_LABELS: Readonly<Record<string, string>> = {
  grass: "Grass",
  cave: "Cave",
  building: "Building",
  surf: "Surfing",
  rock_smash: "Rock Smash",
  old_rod: "Old Rod",
  good_rod: "Good Rod",
  super_rod: "Super Rod",
  swarm: "Swarm (ground)",
  surf_swarm: "Swarm (Surf)",
  night_fishing: "Night fishing",
  meridian_sound: "Meridian Sound (Wednesday)",
  pastoral_sound: "Pastoral Sound (Thursday)",
};

const METHOD_LINKS: Readonly<Record<string, string>> = {
  grass: "Tall_grass",
  cave: "Cave",
  building: "Building",
  surf: "Surf_(move)",
  rock_smash: "Rock_Smash_(move)",
  old_rod: "Fishing",
  good_rod: "Fishing",
  super_rod: "Fishing",
  swarm: "Pokémon_outbreak",
  surf_swarm: "Pokémon_outbreak",
  night_fishing: "Fishing",
  meridian_sound: "Radio#Hoenn_Sound",
  pastoral_sound: "Radio#Sinnoh_Sound",
};
const OVERLAY_METHODS = new Set([
  "swarm",
  "surf_swarm",
  "night_fishing",
  "meridian_sound",
  "pastoral_sound",
]);
const OVERLAY_DESCRIPTION =
  "Partial replacement slot shares, not encounter frequency or per-rod probability.";

function methodSection(method: string): { readonly label: string; readonly water: boolean } | null {
  if (["grass", "cave", "building"].includes(method)) return null;
  if (method === "surf") return { label: "Surfing", water: true };
  if (["old_rod", "good_rod", "super_rod"].includes(method)) {
    return { label: "Fishing", water: true };
  }
  if (OVERLAY_METHODS.has(method)) {
    return { label: "Special Pokémon", water: false };
  }
  return { label: methodLabel(method), water: false };
}

function MethodLocation({ method }: { readonly method: string }): React.JSX.Element {
  const icon = Object.hasOwn(encounterPresentation.icons, method)
    ? encounterPresentation.icons[method]
    : undefined;
  const isRod = ["old_rod", "good_rod", "super_rod"].includes(method);
  const label = isRod
    ? "Fishing"
    : Object.hasOwn(METHOD_LABELS, method)
      ? methodLabel(method).replace(/ \(.+\)$/, "")
      : method;
  const qualifier = isRod
    ? methodLabel(method)
    : method === "swarm"
      ? "Ground"
      : method === "surf_swarm"
        ? "Surf"
        : method === "meridian_sound"
          ? "Wednesday"
          : method === "pastoral_sound"
            ? "Thursday"
            : null;
  const title = Object.hasOwn(METHOD_LINKS, method) ? METHOD_LINKS[method] : undefined;
  return (
    <table
      className="location-layout"
      role="presentation"
      title={OVERLAY_METHODS.has(method) ? OVERLAY_DESCRIPTION : undefined}
    >
      <tbody>
        <tr>
          <th>
            {icon && (
              <img
                src={`/encounter-icons/bulbagarden/${icon.filename}`}
                width={icon.width}
                height={icon.height}
                alt=""
              />
            )}
          </th>
          <td>
            {title ? (
              <a href={`https://bulbapedia.bulbagarden.net/wiki/${title}`}>{label}</a>
            ) : (
              label
            )}
            {qualifier && (
              <>
                <br />
                <small>{qualifier.replaceAll(" ", "\u00a0")}</small>
              </>
            )}
          </td>
        </tr>
      </tbody>
    </table>
  );
}

function methodLabel(method: string): string {
  return Object.hasOwn(METHOD_LABELS, method) ? (METHOD_LABELS[method] ?? method) : method;
}

function timeLabel(time: string): string {
  return time === "all" ? "All day" : time.charAt(0).toUpperCase() + time.slice(1);
}

function formatChartRate(rateBp: number): string {
  return formatBasisPoints(rateBp).replace(/\.?0+%$/, "%");
}

function EncounterCharts({
  areaName,
  entries,
}: {
  readonly areaName: string;
  readonly entries: readonly {
    readonly dataset: DatasetIdentity;
    readonly detail: AreaDetail;
  }[];
}): React.JSX.Element {
  const charts = buildCombinedEncounterCharts(
    entries.map(({ dataset, detail }) => ({
      hack: dataset.game.hack,
      slots: detail.encounters?.slots ?? [],
    })),
  );

  return (
    <div
      className="table-scroll encounter-table-scroll"
      role="region"
      tabIndex={0}
      aria-label={`${areaName} wild Pokémon table; scroll horizontally`}
    >
      <table className="encounter-chart">
        <caption className="visually-hidden">
          {areaName} wild Pokémon,{" "}
          {entries
            .map(
              ({ dataset }) =>
                `${hackName(dataset.game.hack)} version ${dataset.game.hack_version}`,
            )
            .join(" and ")}
        </caption>
        <colgroup>
          <col />
          <col span={2} />
          <col />
          <col />
          <col span={3} />
        </colgroup>
        <thead>
          <tr>
            <th scope="col" rowSpan={2} className="pokemon-heading">
              Pokémon
            </th>
            <th scope="colgroup" rowSpan={2} colSpan={2}>
              Games
            </th>
            <th scope="col" rowSpan={2}>
              Location
            </th>
            <th scope="col" rowSpan={2}>
              Levels
            </th>
            <th
              scope="colgroup"
              colSpan={3}
              className="rate-heading"
              aria-label="Rate: published slot share, not encounter frequency"
              title="Published slot share, not encounter frequency"
            >
              Rate
            </th>
          </tr>
          <tr>
            {(["morning", "day", "night"] as const).map((time) => {
              const icon = encounterPresentation.icons[time];
              return (
                <th scope="col" className={`time-heading ${time}-heading`} key={time}>
                  <img
                    src={`/encounter-icons/bulbagarden/${icon.filename}`}
                    width={icon.width}
                    height={icon.height}
                    alt={timeLabel(time)}
                  />
                </th>
              );
            })}
          </tr>
        </thead>
        {charts.map((chart, chartIndex) => {
          const section = methodSection(chart.method);
          const rateTitle = OVERLAY_METHODS.has(chart.method) ? OVERLAY_DESCRIPTION : undefined;
          const previous = charts[chartIndex - 1];
          const showSection =
            section !== null &&
            section.label !== (previous ? methodSection(previous.method)?.label : undefined);
          const groupLabel = `${methodLabel(chart.method)} · ${
            chart.timeFamily === "split" ? "Morning, Day, Night" : timeLabel(chart.times[0] ?? "")
          }`;
          return (
            <tbody
              key={`${chart.method}-${chart.timeFamily}-${chart.times[0] ?? ""}`}
              aria-label={groupLabel}
            >
              {showSection && (
                <tr className={`method-row${section.water ? " water-section" : ""}`}>
                  <th scope="rowgroup" colSpan={8}>
                    {section.label}
                  </th>
                </tr>
              )}
              {chart.rows.map((row, rowIndex) => {
                const presentCells = chart.times.flatMap((time) => {
                  const cell = row.cells[time];
                  return cell == null ? [] : [cell];
                });
                const levels = formatLevels(presentCells[0]?.levels ?? []).replaceAll("–", "-");
                const speciesStyle =
                  row.species.form === 0
                    ? encounterPresentation.species[String(row.species.id)]
                    : undefined;
                const speciesWikiUrl = `https://bulbapedia.bulbagarden.net/wiki/${encodeURIComponent(
                  `${row.species.name.replaceAll(" ", "_")}_(Pokémon)`,
                )}`;
                return (
                  <tr key={`${row.species.id}-${row.species.form}-${rowIndex}`}>
                    <th scope="row" className="pokemon-cell">
                      <table className="species-layout" role="presentation">
                        <tbody>
                          <tr>
                            <th
                              className="species-badge"
                              style={
                                speciesStyle
                                  ? {
                                      backgroundColor: speciesStyle.background,
                                      borderColor: speciesStyle.border,
                                    }
                                  : undefined
                              }
                            >
                              <PokemonSprite
                                key={`${row.species.id}-${row.species.form}`}
                                species={row.species}
                              />
                            </th>
                            <td>
                              <a href={speciesWikiUrl}>
                                {row.species.name}
                                {row.species.form === 0
                                  ? ""
                                  : ` (Form ${String(row.species.form)})`}
                              </a>
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </th>
                    {HACKS.map((hack) => {
                      const published = row.games.includes(hack);
                      const label = hack === "sacred_gold" ? "SG" : "SS";
                      const title = `${hackName(hack)}: ${published ? "published encounter row" : "no matching encounter row published"}`;
                      return (
                        <td
                          key={hack}
                          className={`game-cell ${hack}${published ? "" : " inactive-game"}`}
                          aria-label={title}
                          title={title}
                        >
                          {label}
                        </td>
                      );
                    })}
                    <td className="location-cell">
                      <MethodLocation method={chart.method} />
                    </td>
                    <td className="levels-cell">{levels}</td>
                    {chart.timeFamily === "split" ? (
                      (["morning", "day", "night"] as const).map((time) => {
                        const cell = row.cells[time];
                        return cell == null ? (
                          <td
                            className="rate-cell absent-rate"
                            key={time}
                            aria-label={`No ${timeLabel(time)} slot published`}
                            title={`No ${timeLabel(time)} slot published`}
                          >
                            —
                          </td>
                        ) : (
                          <td className={`rate-cell ${time}-rate`} key={time} title={rateTitle}>
                            {formatChartRate(cell.rateBp)}
                          </td>
                        );
                      })
                    ) : chart.timeFamily === "all" ? (
                      <td className="rate-cell all-day-rate" colSpan={3} title={rateTitle}>
                        {formatChartRate(row.cells["all"]?.rateBp ?? 0)}
                      </td>
                    ) : (
                      <td className="rate-cell unknown-time-rate" colSpan={3} title={rateTitle}>
                        {`${timeLabel(chart.times[0] ?? "")}: ${formatChartRate(
                          row.cells[chart.times[0] ?? ""]?.rateBp ?? 0,
                        )}`}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          );
        })}
        <tfoot aria-hidden="true">
          <tr>
            <td colSpan={8} />
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

function EncounterDetailSection({
  detailState,
  datasets,
  choice,
  selectionKey,
  onRetry,
}: {
  readonly detailState: LoadState<PairedDetail>;
  readonly datasets: readonly DatasetIdentity[];
  readonly choice: AreaChoice | null;
  readonly selectionKey: string;
  readonly onRetry: () => void;
}): React.JSX.Element {
  const ready =
    choice !== null && detailState.kind === "ready" && detailState.value.key === selectionKey
      ? detailState.value
      : null;
  return (
    <section aria-labelledby="detail-heading">
      <h2 id="detail-heading">Wild Pokémon</h2>
      {datasets.length === 0 && <p>Select a dataset and area.</p>}
      {datasets.length > 0 && choice === null && <p>Select an area.</p>}
      {choice !== null && ready === null && detailState.kind !== "failed" && (
        <p role="status">Loading encounter table…</p>
      )}
      {choice !== null && detailState.kind === "failed" && (
        <p role="alert">
          Could not load this area: {detailState.message}{" "}
          <button type="button" onClick={onRetry}>
            Retry
          </button>
        </p>
      )}
      {choice !== null && ready !== null && (
        <div className="area-detail">
          <h3>{choice.area.name}</h3>
          {HACKS.map((hack) => {
            const dataset = datasets.find((candidate) => candidate.game.hack === hack);
            const entry = ready.entries.find((candidate) => candidate.dataset.game.hack === hack);
            const message =
              dataset === undefined
                ? "No imported dataset is available."
                : entry === undefined
                  ? "This area is not published in the selected dataset."
                  : entry.detail.encounters === null
                    ? "No encounter table was published for this area."
                    : entry.detail.encounters.slots.length === 0
                      ? "The published encounter table is empty."
                      : null;
            return message === null ? null : (
              <p className="empty-state" key={hack}>
                {hackName(hack)}: {message}
              </p>
            );
          })}
          {ready.entries.some(({ detail }) => (detail.encounters?.slots.length ?? 0) > 0) && (
            <EncounterCharts areaName={choice.area.name} entries={ready.entries} />
          )}
        </div>
      )}
    </section>
  );
}

export function App(): React.JSX.Element {
  const [selectedDatasetIds, setSelectedDatasetIds] = useState<Readonly<Record<Hack, string>>>({
    sacred_gold: "",
    storm_silver: "",
  });
  const [selectedRegion, setSelectedRegion] = useState<Region | "">("");
  const [selectedAreaKey, setSelectedAreaKey] = useState("");
  const [datasetState, reloadDatasets] = useAsyncResource(
    useCallback(() => fetchDatasets(), []),
    { kind: "loading" },
  );
  const datasets = datasetState.kind === "ready" ? datasetState.value : EMPTY_DATASETS;
  const selectedDatasets = HACKS.flatMap((hack) => {
    const dataset = datasets.find(
      (candidate) => candidate.id === selectedDatasetIds[hack] && candidate.game.hack === hack,
    );
    return dataset === undefined ? [] : [dataset];
  });
  const listKey = JSON.stringify([
    selectedDatasetIds.sacred_gold,
    selectedDatasetIds.storm_silver,
    selectedRegion,
  ]);
  const [areaState, reloadAreas] = useAsyncResource<PairedAreas>(
    useCallback(() => {
      if (datasetState.kind !== "ready") return null;
      const selected = HACKS.flatMap((hack) => {
        const dataset = datasetState.value.find(
          (candidate) => candidate.id === selectedDatasetIds[hack] && candidate.game.hack === hack,
        );
        return dataset === undefined ? [] : [dataset];
      });
      if (selected.length === 0) return null;
      return Promise.all(
        selected.map(async (dataset) => {
          try {
            return {
              dataset,
              areas: await fetchAreas(dataset.id, dataset.game.hack, selectedRegion),
            };
          } catch (error: unknown) {
            throw new ApiError(`${hackName(dataset.game.hack)}: ${failureMessage(error)}`);
          }
        }),
      ).then((lists) => {
        const choices = new Map<
          string,
          { key: string; area: AreaSummary; datasets: DatasetIdentity[] }
        >();
        for (const { dataset, areas } of lists) {
          for (const area of areas) {
            const key = areaKey(area);
            const existing = choices.get(key);
            if (existing) existing.datasets.push(dataset);
            else choices.set(key, { key, area, datasets: [dataset] });
          }
        }
        return {
          key: listKey,
          choices: [...choices.values()].sort(
            (left, right) =>
              left.area.id - right.area.id ||
              left.area.name.localeCompare(right.area.name) ||
              left.area.region.localeCompare(right.area.region),
          ),
        };
      });
    }, [datasetState, selectedDatasetIds, selectedRegion, listKey]),
  );
  const matchingAreas = areaState.kind === "ready" && areaState.value.key === listKey;
  const choices = matchingAreas ? areaState.value.choices : [];
  const choice = choices.find((candidate) => candidate.key === selectedAreaKey) ?? null;
  const detailKey = JSON.stringify([listKey, selectedAreaKey]);
  const [detailState, reloadDetail] = useAsyncResource<PairedDetail>(
    useCallback(() => {
      if (areaState.kind !== "ready" || areaState.value.key !== listKey) return null;
      const current = areaState.value.choices.find(
        (candidate) => candidate.key === selectedAreaKey,
      );
      if (current === undefined) return null;
      return Promise.all(
        current.datasets.map(async (dataset) => {
          try {
            const detail = await fetchArea(current.area.id, dataset.id, dataset.game.hack);
            if (areaKey(detail.area) !== current.key) {
              throw new ApiError("The returned area does not match the selected area.");
            }
            return { dataset, detail };
          } catch (error: unknown) {
            throw new ApiError(`${hackName(dataset.game.hack)}: ${failureMessage(error)}`);
          }
        }),
      ).then((entries) => ({ key: detailKey, entries }));
    }, [areaState, listKey, selectedAreaKey, detailKey]),
  );
  const areaNameCounts = new Map<string, number>();
  for (const { area } of choices) {
    areaNameCounts.set(area.name, (areaNameCounts.get(area.name) ?? 0) + 1);
  }

  useEffect(() => {
    if (datasetState.kind !== "ready") return;
    setSelectedDatasetIds((current) => {
      const next = { ...current };
      for (const hack of HACKS) {
        if (
          !datasetState.value.some(
            (dataset) => dataset.id === current[hack] && dataset.game.hack === hack,
          )
        ) {
          next[hack] = datasetState.value.find((dataset) => dataset.game.hack === hack)?.id ?? "";
        }
      }
      return next.sacred_gold === current.sacred_gold && next.storm_silver === current.storm_silver
        ? current
        : next;
    });
  }, [datasetState]);

  return (
    <main>
      <header className="site-header">
        <p className="site-name">SGSS Atlas</p>
        <h1>Wild encounters</h1>
      </header>

      <section aria-labelledby="browse-heading">
        <h2 id="browse-heading">Browse an area</h2>
        <div className="controls">
          {HACKS.map((hack) => {
            const options = datasets.filter((dataset) => dataset.game.hack === hack);
            const versionCounts = new Map<string, number>();
            for (const dataset of options) {
              const version = dataset.game.hack_version;
              versionCounts.set(version, (versionCounts.get(version) ?? 0) + 1);
            }
            return (
              <label key={hack}>
                {hackName(hack)} dataset
                <select
                  value={selectedDatasetIds[hack]}
                  disabled={datasetState.kind !== "ready" || options.length === 0}
                  onChange={(event) => {
                    const id = event.currentTarget.value;
                    setSelectedDatasetIds((current) => ({ ...current, [hack]: id }));
                    setSelectedAreaKey("");
                  }}
                >
                  {options.length === 0 ? (
                    <option value="">No dataset for this hack</option>
                  ) : (
                    options.map((dataset) => (
                      <option key={dataset.id} value={dataset.id}>
                        {versionCounts.get(dataset.game.hack_version) === 1
                          ? `Version ${dataset.game.hack_version}`
                          : `Version ${dataset.game.hack_version} · ${dataset.id.slice(0, 8)}`}
                      </option>
                    ))
                  )}
                </select>
              </label>
            );
          })}

          <label>
            Region
            <select
              value={selectedRegion}
              disabled={selectedDatasets.length === 0}
              onChange={(event) => {
                setSelectedRegion(event.currentTarget.value as Region | "");
                setSelectedAreaKey("");
              }}
            >
              {REGIONS.map((region) => (
                <option key={region.value} value={region.value}>
                  {region.label}
                </option>
              ))}
            </select>
          </label>

          <label>
            Area
            <select
              value={selectedAreaKey}
              disabled={!matchingAreas || choices.length === 0}
              onChange={(event) => {
                setSelectedAreaKey(event.currentTarget.value);
              }}
            >
              <option value="">Choose an area</option>
              {choices.map((candidate) => (
                <option key={candidate.key} value={candidate.key}>
                  {areaNameCounts.get(candidate.area.name) === 1
                    ? candidate.area.name
                    : `${candidate.area.name} — Zone ${String(candidate.area.id)} · ${candidate.area.region}`}
                  {candidate.datasets.length === 1
                    ? ` · ${candidate.datasets.map((dataset) => hackName(dataset.game.hack)).join("")}`
                    : ""}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="feedback" aria-live="polite">
          {datasetState.kind === "loading" && <p role="status">Loading imported datasets…</p>}
          {datasetState.kind === "failed" && (
            <p role="alert">
              Could not load datasets: {datasetState.message}{" "}
              <button type="button" onClick={reloadDatasets}>
                Retry
              </button>
            </p>
          )}
          {datasetState.kind === "ready" && datasets.length === 0 && (
            <p role="status">No datasets have been imported yet.</p>
          )}
          {areaState.kind === "loading" && <p role="status">Loading areas…</p>}
          {areaState.kind === "failed" && (
            <p role="alert">
              Could not load areas: {areaState.message}{" "}
              <button
                type="button"
                onClick={() => {
                  setSelectedAreaKey("");
                  reloadAreas();
                }}
              >
                Retry
              </button>
            </p>
          )}
          {matchingAreas && choices.length === 0 && (
            <p role="status">No areas are published for this region selection.</p>
          )}
        </div>
      </section>

      <EncounterDetailSection
        detailState={detailState}
        datasets={selectedDatasets}
        choice={choice}
        selectionKey={detailKey}
        onRetry={reloadDetail}
      />
    </main>
  );
}
