import { useEffect, useRef, useState } from "react";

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
  type Hack,
  type Readiness,
  type Region,
  type ServiceVersion,
} from "./api";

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

/** Render a rate in basis points as an exact hundredths-of-a-percent string. */
function formatBasisPoints(rateBp: number): string {
  const digits = String(rateBp).padStart(3, "0");
  const decimalIndex = digits.length - 2;
  return `${digits.slice(0, decimalIndex)}.${digits.slice(decimalIndex)}%`;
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

export function App(): React.JSX.Element {
  const [status, setStatus] = useState<StatusState>({ kind: "loading" });
  const [datasetState, setDatasetState] = useState<LoadState<readonly DatasetIdentity[]>>({
    kind: "loading",
  });
  const [areaState, setAreaState] = useState<LoadState<readonly AreaSummary[]>>({ kind: "idle" });
  const [detailState, setDetailState] = useState<LoadState<AreaDetail>>({ kind: "idle" });
  const [selectedHack, setSelectedHack] = useState<Hack>("sacred_gold");
  const [selectedDatasetId, setSelectedDatasetId] = useState("");
  const [selectedRegion, setSelectedRegion] = useState<Region | "">("");
  const [selectedAreaId, setSelectedAreaId] = useState("");
  const [datasetRevision, setDatasetRevision] = useState(0);
  const [areaRevision, setAreaRevision] = useState(0);
  const [detailRevision, setDetailRevision] = useState(0);
  const datasetRequest = useRef(0);
  const areaRequest = useRef(0);
  const detailRequest = useRef(0);

  const datasets = datasetState.kind === "ready" ? datasetState.value : EMPTY_DATASETS;
  const datasetsForHack = datasets.filter((dataset) => dataset.game.hack === selectedHack);
  const areas = areaState.kind === "ready" ? areaState.value : [];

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
    const request = datasetRequest.current + 1;
    datasetRequest.current = request;
    setDatasetState({ kind: "loading" });
    void fetchDatasets()
      .then((value) => {
        if (datasetRequest.current === request) {
          setDatasetState({ kind: "ready", value });
        }
      })
      .catch((error: unknown) => {
        if (datasetRequest.current === request) {
          setDatasetState({ kind: "failed", message: failureMessage(error) });
        }
      });
    return () => {
      if (datasetRequest.current === request) {
        datasetRequest.current += 1;
      }
    };
  }, [datasetRevision]);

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
    const request = areaRequest.current + 1;
    areaRequest.current = request;
    setSelectedAreaId("");
    setDetailState({ kind: "idle" });
    if (selectedDatasetId === "" || datasetState.kind !== "ready") {
      setAreaState({ kind: "idle" });
      return () => {
        if (areaRequest.current === request) {
          areaRequest.current += 1;
        }
      };
    }

    setAreaState({ kind: "loading" });
    void fetchAreas(selectedDatasetId, selectedHack, selectedRegion)
      .then((value) => {
        if (areaRequest.current === request) {
          setAreaState({ kind: "ready", value });
        }
      })
      .catch((error: unknown) => {
        if (areaRequest.current === request) {
          setAreaState({ kind: "failed", message: failureMessage(error) });
        }
      });
    return () => {
      if (areaRequest.current === request) {
        areaRequest.current += 1;
      }
    };
  }, [areaRevision, datasetState.kind, selectedDatasetId, selectedHack, selectedRegion]);

  useEffect(() => {
    const request = detailRequest.current + 1;
    detailRequest.current = request;
    if (selectedAreaId === "" || selectedDatasetId === "" || datasetState.kind !== "ready") {
      setDetailState({ kind: "idle" });
      return () => {
        if (detailRequest.current === request) {
          detailRequest.current += 1;
        }
      };
    }

    setDetailState({ kind: "loading" });
    void fetchArea(Number(selectedAreaId), selectedDatasetId, selectedHack)
      .then((value) => {
        if (detailRequest.current === request) {
          setDetailState({ kind: "ready", value });
        }
      })
      .catch((error: unknown) => {
        if (detailRequest.current === request) {
          setDetailState({ kind: "failed", message: failureMessage(error) });
        }
      });
    return () => {
      if (detailRequest.current === request) {
        detailRequest.current += 1;
      }
    };
  }, [datasetState.kind, detailRevision, selectedAreaId, selectedDatasetId, selectedHack]);

  return (
    <main>
      <header className="site-header">
        <p className="site-name">SGSS Atlas</p>
        <h1>Wild encounters</h1>
        <p>
          Select a hack, dataset, and area to inspect its published encounter slots and sources.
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
              <button
                type="button"
                onClick={() => {
                  setDatasetRevision((revision) => revision + 1);
                }}
              >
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
                  setAreaRevision((revision) => revision + 1);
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

      <section aria-labelledby="detail-heading">
        <h2 id="detail-heading">Encounter slots</h2>
        {detailState.kind === "idle" && <p>Select an area to view its published slots.</p>}
        {detailState.kind === "loading" && <p role="status">Loading encounter slots…</p>}
        {detailState.kind === "failed" && (
          <p role="alert">
            Could not load this area: {detailState.message}{" "}
            <button
              type="button"
              onClick={() => {
                setDetailRevision((revision) => revision + 1);
              }}
            >
              Retry
            </button>
          </p>
        )}
        {detailState.kind === "ready" && (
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
                  Slot share is the chance of selecting a slot after an encounter occurs; it is not
                  encounter frequency.
                </p>
                <SourceDisclosure
                  label="Encounter table source"
                  value={detailState.value.encounters.provenance}
                />
                <div className="table-scroll">
                  <table>
                    <caption>{detailState.value.area.name}: published wild encounter slots</caption>
                    <thead>
                      <tr>
                        <th scope="col">Slot</th>
                        <th scope="col">Species / form</th>
                        <th scope="col">Method</th>
                        <th scope="col">Time of day</th>
                        <th scope="col">Level range</th>
                        <th scope="col">Slot share</th>
                        <th scope="col">Source</th>
                      </tr>
                    </thead>
                    <tbody>
                      {detailState.value.encounters.slots.map((slot, index) => (
                        <tr
                          key={`${slot.method}-${slot.time_of_day}-${String(slot.slot)}-${String(index)}`}
                        >
                          <td>{String(slot.slot)}</td>
                          <td>
                            {slot.species.name}
                            {slot.species.form === 0 ? "" : ` (Form ${String(slot.species.form)})`}
                          </td>
                          <td>{slot.method.replaceAll("_", " ")}</td>
                          <td>
                            {slot.time_of_day === "all" ? "All day (no split)" : slot.time_of_day}
                          </td>
                          <td>
                            {String(slot.min_level)}–{String(slot.max_level)}
                          </td>
                          <td>{formatBasisPoints(slot.rate_bp)}</td>
                          <td>
                            <SourceDisclosure
                              label={`Species name source for ${slot.species.name}`}
                              value={slot.species.provenance}
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        )}
      </section>

      <section aria-labelledby="service-heading">
        <h2 id="service-heading">Service status</h2>
        {status.kind === "loading" && <p role="status">Checking service…</p>}
        {status.kind === "failed" && (
          <p role="alert">Service status unavailable: {status.message}</p>
        )}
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
    </main>
  );
}
