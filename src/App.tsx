import { useCallback, useEffect, useRef, useState } from "react";

import { fetchDatasets, type DatasetIdentity } from "./api";
import { type LoadState, useAsyncResource } from "./asyncResource";
import { type EncounterTimeView } from "./encounterCharts";
import { HACKS, hackName } from "./hacks";
import { type LocationChoice } from "./locationPages";
import { MemberCharts, PageCharts } from "./pageCharts";
import { OverworldMap } from "./overworld/OverworldMap";
import { loadLocationChoices, loadPairedDetail, type PairedDetail } from "./pairedLoads";
import { FALLBACK_FORMAT } from "./tableFormats";

const EMPTY_DATASETS: readonly DatasetIdentity[] = [];

const TIME_VIEWS = [
  { value: "morning", label: "Morning" },
  { value: "day", label: "Day" },
  { value: "night", label: "Night" },
  { value: "compare", label: "Compare all times" },
] as const;

function EncounterDetailSection({
  detailState,
  datasets,
  choice,
  onRetry,
  timeView,
}: {
  readonly detailState: LoadState<PairedDetail>;
  readonly datasets: readonly DatasetIdentity[];
  readonly choice: LocationChoice | null;
  readonly onRetry: () => void;
  readonly timeView: EncounterTimeView;
}): React.JSX.Element {
  const ready = choice !== null && detailState.kind === "ready" ? detailState.value : null;
  return (
    <section className="encounter-panel" aria-labelledby="detail-heading">
      <div className="encounter-panel-heading">
        <h2 id="detail-heading" tabIndex={-1}>
          Wild Pokémon
        </h2>
        <p className="time-view-summary" role="status">
          {timeView === "compare"
            ? "Morning · Day · Night comparison"
            : `${TIME_VIEWS.find((view) => view.value === timeView)?.label} encounters`}
        </p>
      </div>
      {choice !== null && ready === null && detailState.kind !== "failed" && (
        <p role="status">Loading encounter tables…</p>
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
          <h3>
            {choice.kind === "page" ? (
              <a href={choice.page.permalink}>{choice.page.canonical_title}</a>
            ) : (
              `${choice.area.rom_name} — Zone ${String(choice.area.id)}`
            )}
          </h3>
          {choice.kind === "page" && ready.kind === "page" && (
            <PageCharts
              groups={ready.groups}
              page={choice.page}
              datasets={datasets}
              timeView={timeView}
            />
          )}
          {choice.kind === "zone" && ready.kind === "zone" && (
            <MemberCharts
              group={ready.group}
              label={`${choice.area.rom_name} — Zone ${String(choice.area.id)}`}
              datasets={datasets}
              format={FALLBACK_FORMAT}
              timeView={timeView}
            />
          )}
        </div>
      )}
    </section>
  );
}

function choiceLabel(choice: LocationChoice, titleCounts: ReadonlyMap<string, number>): string {
  const label =
    choice.kind === "zone"
      ? `${choice.area.rom_name} — Zone ${String(choice.area.id)}`
      : (titleCounts.get(choice.page.canonical_title) ?? 0) > 1
        ? `${choice.page.canonical_title} — Page ${String(choice.page.page_id)} · Revision ${choice.page.revision_id}`
        : choice.page.canonical_title;
  return choice.datasets.length === 1
    ? `${label} · ${choice.datasets.map((dataset) => hackName(dataset.game.hack)).join("")}`
    : label;
}

export function App(): React.JSX.Element {
  const [selectedKey, setSelectedKey] = useState("");
  const [timeView, setTimeView] = useState<EncounterTimeView>("day");
  const [controlsOpen, setControlsOpen] = useState(false);
  const [detailOpen, setDetailOpen] = useState(false);
  const browseButtonRef = useRef<HTMLButtonElement>(null);
  const detailButtonRef = useRef<HTMLButtonElement>(null);
  const selectArea = useCallback((key: string) => {
    setSelectedKey(key);
    setDetailOpen(true);
  }, []);
  const showDetail = useCallback(() => {
    setDetailOpen(true);
    requestAnimationFrame(() => document.getElementById("detail-heading")?.focus());
  }, []);
  const closeDetail = (): void => {
    setDetailOpen(false);
    detailButtonRef.current?.focus();
  };
  const [refreshEpoch, setRefreshEpoch] = useState(0);
  const retry = useCallback(() => {
    setRefreshEpoch((current) => current + 1);
  }, []);
  const datasetKey = JSON.stringify(["datasets", refreshEpoch]);
  const datasetState = useAsyncResource(
    datasetKey,
    useCallback(() => fetchDatasets(), []),
  );
  const datasets = datasetState.kind === "ready" ? datasetState.value : EMPTY_DATASETS;
  const listKey =
    datasetState.kind === "ready" && datasets.length > 0
      ? JSON.stringify([refreshEpoch, datasets.map(({ id, game }) => [id, game.hack])])
      : null;
  const locationState = useAsyncResource(
    listKey,
    useCallback(
      () => (listKey === null ? null : loadLocationChoices(datasets)),
      [datasets, listKey],
    ),
  );
  const locationsReady = locationState.kind === "ready";
  const loadedLocations = locationState.kind === "ready" ? locationState.value : null;
  const choices = loadedLocations?.choices ?? [];
  const regionTargets = loadedLocations?.regionTargets ?? [];
  const choice = choices.find((candidate) => candidate.key === selectedKey) ?? choices[0] ?? null;
  useEffect(() => {
    if (locationsReady) setSelectedKey(choice?.key ?? "");
  }, [locationsReady, choice?.key]);
  const detailKey = choice === null ? null : JSON.stringify([listKey, choice.key]);
  const detailState = useAsyncResource<PairedDetail>(
    detailKey,
    useCallback(
      () => (choice === null || detailKey === null ? null : loadPairedDetail(choice)),
      [choice, detailKey],
    ),
  );
  const titleCounts = new Map<string, number>();
  for (const candidate of choices) {
    if (candidate.kind === "page") {
      const title = candidate.page.canonical_title;
      titleCounts.set(title, (titleCounts.get(title) ?? 0) + 1);
    }
  }

  return (
    <main className="map-atlas">
      <a className="skip-map-link" href="#detail-heading" onClick={showDetail}>
        Skip map to wild Pokémon
      </a>
      <div className="map-navigation map-overlay">
        <header className="site-header">
          <div className="site-brand">
            <span className="atlas-emblem" aria-hidden="true" />
            <div>
              <p className="site-name">SGSS Atlas</p>
              <h1>Interactive map</h1>
            </div>
          </div>
          <button
            ref={browseButtonRef}
            type="button"
            aria-expanded={controlsOpen}
            aria-controls="browse-controls"
            onClick={() => {
              setControlsOpen((open) => !open);
            }}
          >
            Areas &amp; time <span aria-hidden="true">{controlsOpen ? "▴" : "▾"}</span>
          </button>
        </header>
        <p className="active-time">
          Johto &amp; Kanto · {TIME_VIEWS.find((view) => view.value === timeView)?.label}
        </p>
        <section
          id="browse-controls"
          aria-labelledby="browse-heading"
          hidden={!controlsOpen}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              setControlsOpen(false);
              browseButtonRef.current?.focus();
            }
          }}
        >
          <h2 id="browse-heading">Browse an area</h2>
          <div className="controls">
            <label>
              Area
              <select
                value={choice?.key ?? ""}
                disabled={!locationsReady || choices.length === 0}
                onChange={(event) => {
                  selectArea(event.currentTarget.value);
                  setControlsOpen(false);
                  browseButtonRef.current?.focus();
                }}
              >
                {choices.length === 0 && <option value="">Choose an area</option>}
                {choices.map((candidate) => (
                  <option key={candidate.key} value={candidate.key}>
                    {choiceLabel(candidate, titleCounts)}
                  </option>
                ))}
              </select>
            </label>
            <fieldset className="time-controls">
              <legend>Encounter time</legend>
              <div className="time-options">
                {TIME_VIEWS.map((view) => (
                  <label key={view.value} className="time-option">
                    <input
                      type="radio"
                      name="encounter-time"
                      value={view.value}
                      checked={timeView === view.value}
                      onChange={() => {
                        setTimeView(view.value);
                      }}
                    />
                    {view.label}
                  </label>
                ))}
              </div>
            </fieldset>
          </div>
          {datasets.length > 0 && (
            <p className="dataset-summary">
              {datasets
                .map(
                  (dataset) =>
                    `${hackName(dataset.game.hack)} version ${dataset.game.hack_version}`,
                )
                .join(" · ")}
            </p>
          )}
        </section>
        <div className="feedback" aria-live="polite">
          {datasetState.kind === "loading" && <p role="status">Loading published datasets…</p>}
          {datasetState.kind === "failed" && (
            <p role="alert">
              Could not load published datasets: {datasetState.message}{" "}
              <button type="button" onClick={retry}>
                Retry
              </button>
            </p>
          )}
          {datasetState.kind === "ready" && datasets.length === 0 && (
            <p role="status">No published datasets are available.</p>
          )}
          {datasetState.kind === "ready" &&
            HACKS.filter((hack) => !datasets.some((dataset) => dataset.game.hack === hack)).map(
              (hack) => (
                <p role="status" key={hack}>
                  No published dataset is available for {hackName(hack)}.
                </p>
              ),
            )}
          {locationState.kind === "loading" && (
            <p role="status">Loading encounter-bearing areas…</p>
          )}
          {locationState.kind === "failed" && (
            <p role="alert">
              Could not load areas: {locationState.message}{" "}
              <button type="button" onClick={retry}>
                Retry
              </button>
            </p>
          )}
          {locationsReady && choices.length === 0 && (
            <p role="status">
              No areas with published encounter slots are available in the published datasets.
            </p>
          )}
        </div>
      </div>
      <section className="overworld-section" aria-label="Overworld map">
        <OverworldMap
          targets={regionTargets}
          selectedKey={choice?.key ?? ""}
          selectedLabel={choice === null ? null : choiceLabel(choice, titleCounts)}
          setSelectedKey={selectArea}
          onShowDetail={showDetail}
          detailOpen={detailOpen}
          regionStatus={
            datasetState.kind === "failed" || locationState.kind === "failed"
              ? "failed"
              : datasetState.kind === "ready" && datasets.length === 0
                ? "empty"
                : locationsReady
                  ? "ready"
                  : "loading"
          }
        />
      </section>
      <div className="encounter-drawer-shell">
        <button
          ref={detailButtonRef}
          type="button"
          className="detail-toggle map-overlay"
          aria-expanded={detailOpen}
          aria-controls="encounter-drawer"
          onClick={() => {
            if (detailOpen) closeDetail();
            else showDetail();
          }}
        >
          <span className="menu-pointer" aria-hidden="true">
            {detailOpen ? "▾" : "▸"}
          </span>{" "}
          {detailOpen ? "Close wild Pokémon" : "Wild Pokémon"}
        </button>
        <div
          id="encounter-drawer"
          className="encounter-drawer map-overlay"
          hidden={!detailOpen}
          onKeyDown={(event) => {
            if (event.key === "Escape") closeDetail();
          }}
        >
          <EncounterDetailSection
            detailState={detailState}
            datasets={datasets}
            choice={choice}
            onRetry={retry}
            timeView={timeView}
          />
        </div>
      </div>
    </main>
  );
}
