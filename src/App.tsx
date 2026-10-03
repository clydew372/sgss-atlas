import { useCallback, useEffect, useRef, useState } from "react";

import {
  ApiError,
  fetchArea,
  fetchAreas,
  fetchDatasets,
  type AreaDetail,
  type AreaSummary,
  type DatasetIdentity,
  type EncounterSlot,
  type Hack,
  type SlotSpecies,
  type Region,
} from "./api";
import presentation from "./bulbapediaPresentation.json";
import {
  buildEncounterCharts,
  formatBasisPoints,
  formatLevels,
  type EncounterChart,
  type EncounterChartCell,
  type EncounterChartRow,
} from "./encounterCharts";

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

function PokemonSprite({ species }: { readonly species: SlotSpecies }): React.JSX.Element {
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

function sameLevels(
  first: readonly { readonly min: number; readonly max: number }[],
  second: readonly { readonly min: number; readonly max: number }[],
): boolean {
  return (
    first.length === second.length &&
    first.every((level, index) => {
      const corresponding = second[index];
      return (
        corresponding !== undefined &&
        level.min === corresponding.min &&
        level.max === corresponding.max
      );
    })
  );
}

function displayRows(chart: EncounterChart): readonly EncounterChartRow[] {
  if (chart.timeFamily !== "split") return chart.rows;
  return chart.rows.flatMap((row) => {
    const groups: {
      levels: EncounterChartCell["levels"];
      cells: Record<string, EncounterChartCell>;
    }[] = [];
    for (const time of chart.times) {
      const cell = row.cells[time];
      if (cell == null) continue;
      const group = groups.find((candidate) => sameLevels(candidate.levels, cell.levels));
      if (group) group.cells[time] = cell;
      else groups.push({ levels: cell.levels, cells: { [time]: cell } });
    }
    return groups.map(({ cells }) => ({ species: row.species, cells }));
  });
}

function formatChartRate(rateBp: number): string {
  return formatBasisPoints(rateBp).replace(/\.?0+%$/, "%");
}

function EncounterCharts({
  areaName,
  hack,
  hackVersion,
  slots,
}: {
  readonly areaName: string;
  readonly hack: Hack;
  readonly hackVersion: string;
  readonly slots: readonly EncounterSlot[];
}): React.JSX.Element {
  const charts = buildEncounterCharts(slots);
  const gameLabel = hack === "sacred_gold" ? "SG" : "SS";
  const gameColor = hack === "sacred_gold" ? "#E8B502" : "#AAB9CF";
  const gameName = hack === "sacred_gold" ? "Sacred Gold" : "Storm Silver";

  return (
    <div
      className="table-scroll encounter-table-scroll"
      role="region"
      tabIndex={0}
      aria-label={`${areaName} wild Pokémon table; scroll horizontally`}
    >
      <table className="encounter-chart">
        <caption className="visually-hidden">
          {areaName} wild Pokémon, {gameName} version {hackVersion}
        </caption>
        <colgroup>
          <col />
          <col />
          <col />
          <col />
          <col span={3} />
        </colgroup>
        <thead>
          <tr>
            <th scope="col" rowSpan={2} className="pokemon-heading">
              Pokémon
            </th>
            <th scope="col" rowSpan={2}>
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
                  <th scope="rowgroup" colSpan={7}>
                    {section.label}
                  </th>
                </tr>
              )}
              {displayRows(chart).map((row, rowIndex) => {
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
                    <td className="game-cell" style={{ backgroundColor: gameColor }}>
                      <span className="visually-hidden">{gameName} </span>
                      {gameLabel}
                    </td>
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
            <td colSpan={7} />
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

function EncounterDetailSection({
  detailState,
  dataset,
  areaId,
  onRetry,
}: {
  readonly detailState: LoadState<AreaDetail>;
  readonly dataset: DatasetIdentity | null;
  readonly areaId: number | null;
  readonly onRetry: () => void;
}): React.JSX.Element {
  const matchingDetail =
    dataset !== null &&
    areaId !== null &&
    detailState.kind === "ready" &&
    detailState.value.area.id === areaId;
  return (
    <section aria-labelledby="detail-heading">
      <h2 id="detail-heading">Wild Pokémon</h2>
      {dataset === null && <p>Select a dataset and area.</p>}
      {dataset !== null && areaId === null && <p>Select an area.</p>}
      {dataset !== null && areaId !== null && detailState.kind === "loading" && (
        <p role="status">Loading encounter table…</p>
      )}
      {dataset !== null && areaId !== null && detailState.kind === "idle" && (
        <p role="status">Loading encounter table…</p>
      )}
      {dataset !== null && areaId !== null && detailState.kind === "ready" && !matchingDetail && (
        <p role="status">Loading encounter table…</p>
      )}
      {dataset !== null && areaId !== null && detailState.kind === "failed" && (
        <p role="alert">
          Could not load this area: {detailState.message}{" "}
          <button type="button" onClick={onRetry}>
            Retry
          </button>
        </p>
      )}
      {dataset !== null &&
        areaId !== null &&
        detailState.kind === "ready" &&
        detailState.value.area.id === areaId && (
          <div className="area-detail">
            <h3>{detailState.value.area.name}</h3>
            {detailState.value.encounters === null ? (
              <p className="empty-state">No encounter table was published for this area.</p>
            ) : detailState.value.encounters.slots.length === 0 ? (
              <p className="empty-state">The published encounter table is empty.</p>
            ) : (
              <EncounterCharts
                areaName={detailState.value.area.name}
                hack={dataset.game.hack}
                hackVersion={dataset.game.hack_version}
                slots={detailState.value.encounters.slots}
              />
            )}
          </div>
        )}
    </section>
  );
}

export function App(): React.JSX.Element {
  const [selectedHack, setSelectedHack] = useState<Hack>("sacred_gold");
  const [selectedDatasetId, setSelectedDatasetId] = useState("");
  const [selectedRegion, setSelectedRegion] = useState<Region | "">("");
  const [selectedAreaId, setSelectedAreaId] = useState("");
  const [datasetState, reloadDatasets] = useAsyncResource(
    useCallback(() => fetchDatasets(), []),
    { kind: "loading" },
  );
  const [areaState, reloadAreas] = useAsyncResource<readonly AreaSummary[]>(
    useCallback(
      () =>
        selectedDatasetId !== "" && datasetState.kind === "ready"
          ? fetchAreas(selectedDatasetId, selectedHack, selectedRegion)
          : null,
      [datasetState.kind, selectedDatasetId, selectedHack, selectedRegion],
    ),
  );
  const [detailState, reloadDetail] = useAsyncResource<AreaDetail>(
    useCallback(
      () =>
        selectedAreaId !== "" && selectedDatasetId !== "" && datasetState.kind === "ready"
          ? fetchArea(Number(selectedAreaId), selectedDatasetId, selectedHack)
          : null,
      [datasetState.kind, selectedAreaId, selectedDatasetId, selectedHack],
    ),
  );

  const datasets = datasetState.kind === "ready" ? datasetState.value : EMPTY_DATASETS;
  const datasetsForHack = datasets.filter((dataset) => dataset.game.hack === selectedHack);
  const areas = areaState.kind === "ready" ? areaState.value : [];

  const selectedDataset =
    datasets.find(
      (dataset) => dataset.id === selectedDatasetId && dataset.game.hack === selectedHack,
    ) ?? null;
  const datasetVersionCounts = new Map<string, number>();
  for (const dataset of datasetsForHack) {
    const version = dataset.game.hack_version;
    datasetVersionCounts.set(version, (datasetVersionCounts.get(version) ?? 0) + 1);
  }
  const areaNameCounts = new Map<string, number>();
  for (const area of areas) {
    areaNameCounts.set(area.name, (areaNameCounts.get(area.name) ?? 0) + 1);
  }

  useEffect(() => {
    if (datasetState.kind !== "ready") {
      return;
    }
    const firstForHack = datasetState.value.find((dataset) => dataset.game.hack === selectedHack);
    setSelectedDatasetId((current) =>
      datasetState.value.some(
        (dataset) => dataset.id === current && dataset.game.hack === selectedHack,
      )
        ? current
        : (firstForHack?.id ?? ""),
    );
  }, [datasetState, selectedHack]);
  useEffect(() => {
    setSelectedAreaId("");
  }, [datasetState.kind, selectedDatasetId, selectedHack, selectedRegion]);

  return (
    <main>
      <header className="site-header">
        <p className="site-name">SGSS Atlas</p>
        <h1>Wild encounters</h1>
      </header>

      <section aria-labelledby="browse-heading">
        <h2 id="browse-heading">Browse an area</h2>
        <div className="controls">
          <label>
            Hack
            <select
              value={selectedHack}
              onChange={(event) => {
                const hack = event.currentTarget.value as Hack;
                setSelectedHack(hack);
                setSelectedDatasetId("");
                setSelectedAreaId("");
              }}
            >
              <option value="sacred_gold">Sacred Gold</option>
              <option value="storm_silver">Storm Silver</option>
            </select>
          </label>

          <label>
            Dataset
            <select
              value={selectedDatasetId}
              disabled={datasetState.kind !== "ready" || datasetsForHack.length === 0}
              onChange={(event) => {
                setSelectedDatasetId(event.currentTarget.value);
                setSelectedAreaId("");
              }}
            >
              {datasetsForHack.length === 0 ? (
                <option value="">No dataset for this hack</option>
              ) : (
                datasetsForHack.map((dataset) => (
                  <option key={dataset.id} value={dataset.id}>
                    {datasetVersionCounts.get(dataset.game.hack_version) === 1
                      ? `Version ${dataset.game.hack_version}`
                      : `Version ${dataset.game.hack_version} · ${dataset.id.slice(0, 8)}`}
                  </option>
                ))
              )}
            </select>
          </label>

          <label>
            Region
            <select
              value={selectedRegion}
              disabled={selectedDatasetId === ""}
              onChange={(event) => {
                setSelectedRegion(event.currentTarget.value as Region | "");
                setSelectedAreaId("");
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
              value={selectedAreaId}
              disabled={areaState.kind !== "ready" || areas.length === 0}
              onChange={(event) => {
                setSelectedAreaId(event.currentTarget.value);
              }}
            >
              <option value="">Choose an area</option>
              {areas.map((area) => (
                <option key={area.id} value={String(area.id)}>
                  {areaNameCounts.get(area.name) === 1
                    ? area.name
                    : `${area.name} — Zone ${String(area.id)}`}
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
          {datasetState.kind === "ready" && datasets.length > 0 && datasetsForHack.length === 0 && (
            <p role="status">No imported dataset is available for this hack.</p>
          )}
          {areaState.kind === "loading" && <p role="status">Loading areas…</p>}
          {areaState.kind === "failed" && (
            <p role="alert">
              Could not load areas: {areaState.message}{" "}
              <button
                type="button"
                onClick={() => {
                  setSelectedAreaId("");
                  reloadAreas();
                }}
              >
                Retry
              </button>
            </p>
          )}
          {areaState.kind === "ready" && areas.length === 0 && (
            <p role="status">No areas are published for this region selection.</p>
          )}
        </div>
      </section>

      <EncounterDetailSection
        detailState={detailState}
        dataset={selectedDataset}
        areaId={selectedAreaId === "" ? null : Number(selectedAreaId)}
        onRetry={reloadDetail}
      />
    </main>
  );
}
