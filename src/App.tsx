import { useCallback, useEffect, useRef, useState } from "react";

import {
  ApiError,
  fetchArea,
  fetchAreas,
  fetchDatasets,
  fetchReadiness,
  fetchVersion,
  type AreaDetail,
  type AreaSummary,
  type DatasetIdentity,
  type EncounterSlot,
  type Hack,
  type Readiness,
  type SlotSpecies,
  type Region,
  type ServiceVersion,
} from "./api";
import { buildEncounterCharts, formatBasisPoints, formatLevels } from "./encounterCharts";

type LoadState<T> =
  | { readonly kind: "idle" }
  | { readonly kind: "loading" }
  | { readonly kind: "ready"; readonly value: T }
  | { readonly kind: "failed"; readonly message: string };

type StatusState =
  | { readonly kind: "loading" }
  | { readonly kind: "ready"; readonly version: ServiceVersion; readonly readiness: Readiness }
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

/** Show source structure on demand without discarding producer fields. */
function SourceDisclosure({
  label,
  value,
}: {
  readonly label: string;
  readonly value: unknown;
}): React.JSX.Element {
  return (
    <details className="source-disclosure">
      <summary>{label}</summary>
      <pre>{JSON.stringify(value, null, 2)}</pre>
    </details>
  );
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

function methodLabel(method: string): string {
  return METHOD_LABELS[method] ?? method.replaceAll("_", " ");
}

function timeLabel(time: string): string {
  if (time === "all") return "All day";
  return time.charAt(0).toUpperCase() + time.slice(1);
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
  const hackLabel = hack === "sacred_gold" ? "Sacred Gold" : "Storm Silver";
  return (
    <div className="encounter-charts">
      {charts.map((chart) => {
        const title = methodLabel(chart.method);
        const isOverlay = [
          "swarm",
          "surf_swarm",
          "night_fishing",
          "meridian_sound",
          "pastoral_sound",
        ].includes(chart.method);
        const split = chart.timeFamily === "split";
        const captionTime =
          chart.timeFamily === "all"
            ? "all day"
            : chart.timeFamily === "split"
              ? "morning, day, and night"
              : timeLabel(chart.times[0] ?? "");
        return (
          <section
            className="method-chart"
            key={`${chart.method}-${chart.timeFamily}-${chart.times[0] ?? ""}`}
          >
            <h4>{title}</h4>
            {isOverlay && (
              <p className="overlay-note">
                {chart.method === "night_fishing"
                  ? "Partial replacement-slot table, not standalone encounter frequency. Producer combines Good Rod and Super Rod slot shares here; the total is not a per-rod selection probability."
                  : "Partial replacement-slot table; not standalone encounter frequency."}
              </p>
            )}
            <div
              className="table-scroll chart-scroll"
              role="region"
              tabIndex={0}
              aria-label={`Scroll ${title} encounter chart horizontally`}
            >
              <table className="encounter-chart">
                <caption>{`${areaName} · ${hackLabel} ${hackVersion} · ${captionTime}`}</caption>
                <thead>
                  <tr>
                    <th scope="col" rowSpan={split ? 2 : 1}>
                      Pokémon
                    </th>
                    <th scope="col" rowSpan={split ? 2 : 1}>
                      Levels
                    </th>
                    {split ? (
                      <th scope="colgroup" colSpan={3}>
                        Slot share
                      </th>
                    ) : (
                      <th scope="col">
                        {chart.timeFamily === "all"
                          ? "Slot share (all day)"
                          : `Slot share (${timeLabel(chart.times[0] ?? "")})`}
                      </th>
                    )}
                    <th scope="col" rowSpan={split ? 2 : 1}>
                      Sources
                    </th>
                  </tr>
                  {split && (
                    <tr>
                      {chart.times.map((time) => (
                        <th scope="col" key={time}>
                          {timeLabel(time)}
                        </th>
                      ))}
                    </tr>
                  )}
                </thead>
                <tbody>
                  {chart.rows.map((row) => {
                    const presentCells = chart.times.flatMap((time) => {
                      const cell = row.cells[time];
                      return cell === null || cell === undefined ? [] : [cell];
                    });
                    const levelsMatch = presentCells.every((cell) =>
                      sameLevels(presentCells[0]?.levels ?? [], cell.levels),
                    );
                    const sources = presentCells.flatMap((cell) => cell.slots);
                    return (
                      <tr key={`${row.species.id}-${row.species.form}`}>
                        <th scope="row" className="pokemon-cell">
                          <PokemonSprite
                            key={`${row.species.id}-${row.species.form}`}
                            species={row.species}
                          />
                          <span>
                            {row.species.name}
                            {row.species.form === 0 ? "" : ` (Form ${String(row.species.form)})`}
                          </span>
                        </th>
                        <td className="levels-cell">
                          {levelsMatch
                            ? formatLevels(presentCells[0]?.levels ?? [])
                            : chart.times
                                .flatMap((time) => {
                                  const cell = row.cells[time];
                                  return cell === null || cell === undefined
                                    ? []
                                    : [`${timeLabel(time)}: ${formatLevels(cell.levels)}`];
                                })
                                .map((line) => <div key={line}>{line}</div>)}
                        </td>
                        {chart.times.map((time) => {
                          const cell = row.cells[time];
                          return (
                            <td className="rate-cell" key={time}>
                              {cell === null || cell === undefined
                                ? "—"
                                : formatBasisPoints(cell.rateBp)}
                            </td>
                          );
                        })}
                        <td>
                          <details className="source-disclosure">
                            <summary>{`Sources for ${row.species.name}`}</summary>
                            <pre>
                              {JSON.stringify(
                                {
                                  speciesProvenance: row.species.provenance,
                                  slots: sources,
                                },
                                null,
                                2,
                              )}
                            </pre>
                          </details>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        );
      })}
      <p className="chart-legend">
        — = no slot published for this time; not proof of impossibility.
      </p>
      <p className="sprite-attribution">
        Sprites: <a href="https://archives.bulbagarden.net/">Bulbagarden Archives</a>
        {" · "}
        <a href="/pokemon-sprites/bulbagarden/manifest.json">Sprite sources</a>
      </p>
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
      {dataset === null && <p>Select a dataset and area to view its published charts.</p>}
      {dataset !== null && areaId === null && <p>Select an area to view its published charts.</p>}
      {dataset !== null && areaId !== null && detailState.kind === "loading" && (
        <p role="status">Loading encounter charts…</p>
      )}
      {dataset !== null && areaId !== null && detailState.kind === "idle" && (
        <p role="status">Loading encounter charts…</p>
      )}
      {dataset !== null && areaId !== null && detailState.kind === "ready" && !matchingDetail && (
        <p role="status">Loading encounter charts…</p>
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
            <h3>
              {detailState.value.area.name} <span>Zone {String(detailState.value.area.id)}</span>
            </h3>
            <p>Region: {detailState.value.area.region}</p>
            <SourceDisclosure label="Area sources" value={detailState.value.area.provenance} />
            {detailState.value.encounters === null ? (
              <p className="empty-state">
                No encounter table was published for this area. This does not establish that
                encounters are impossible in the game.
              </p>
            ) : detailState.value.encounters.slots.length === 0 ? (
              <>
                <SourceDisclosure
                  label="Encounter table source"
                  value={detailState.value.encounters.provenance}
                />
                <p className="empty-state">The published encounter table contains no slots.</p>
              </>
            ) : (
              <>
                <p className="rate-note">
                  Rates are producer-published slot shares grouped by method and time. They are not
                  per-step encounter frequencies; overlay methods may have partial replacement-slot
                  totals.
                </p>
                <SourceDisclosure
                  label="Encounter table source"
                  value={detailState.value.encounters.provenance}
                />
                <EncounterCharts
                  areaName={detailState.value.area.name}
                  hack={dataset.game.hack}
                  hackVersion={dataset.game.hack_version}
                  slots={detailState.value.encounters.slots}
                />
              </>
            )}
          </div>
        )}
    </section>
  );
}

function ServiceStatusSection({ status }: { readonly status: StatusState }): React.JSX.Element {
  return (
    <section aria-labelledby="service-heading">
      <h2 id="service-heading">Service status</h2>
      {status.kind === "loading" && <p role="status">Checking service…</p>}
      {status.kind === "failed" && <p role="alert">Service status unavailable: {status.message}</p>}
      {status.kind === "ready" && (
        <dl>
          <dt>Version</dt>
          <dd>{status.version.version}</dd>
          <dt>Commit</dt>
          <dd>{status.version.commit}</dd>
          <dt>Status</dt>
          <dd>{status.readiness.status}</dd>
          <dt>Database</dt>
          <dd>{status.readiness.database}</dd>
        </dl>
      )}
    </section>
  );
}

export function App(): React.JSX.Element {
  const [status, setStatus] = useState<StatusState>({ kind: "loading" });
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
  useEffect(() => {
    let active = true;
    const load = async (): Promise<void> => {
      try {
        const [version, readiness] = await Promise.all([fetchVersion(), fetchReadiness()]);
        if (active) {
          setStatus({ kind: "ready", version, readiness });
        }
      } catch (error) {
        if (active) {
          setStatus({ kind: "failed", message: failureMessage(error) });
        }
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, []);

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
        <p>
          Select a hack, dataset, and area to inspect its published wild Pokémon charts and sources.
        </p>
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
                    {`${dataset.game.hack_version} · schema ${dataset.schema_version} · ${dataset.producer.name} ${dataset.producer.version} · ${dataset.game.rom_title} (${dataset.game.game_code})`}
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
                  {`${area.name} — Zone ${String(area.id)}`}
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
      <ServiceStatusSection status={status} />
    </main>
  );
}
