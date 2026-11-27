import { useCallback, useEffect, useRef, useState } from "react";

import { fetchDatasets, type DatasetIdentity } from "./api";
import { useAsyncResource } from "./asyncResource";
import { type EncounterTimeView } from "./encounterCharts";
import { HACKS, hackName } from "./hacks";
import { type LocationChoice, type RegionTarget } from "./locationPages";
import { MemberCharts, PageCharts } from "./pageCharts";
import { OverworldMap } from "./overworld/OverworldMap";
import { loadLocationChoices, loadPairedDetail, type PairedDetail } from "./pairedLoads";

const EMPTY_DATASETS: readonly DatasetIdentity[] = [];
const NO_TARGETS: readonly RegionTarget[] = [];

const TIME_VIEWS = [
  { value: "morning", label: "Morning" },
  { value: "day", label: "Day" },
  { value: "night", label: "Night" },
  { value: "compare", label: "All times" },
] as const;

function zoneLabel(area: { readonly rom_name: string; readonly id: number }): string {
  return `${area.rom_name} — Zone ${String(area.id)}`;
}

function choiceLabel(choice: LocationChoice, titleCounts: ReadonlyMap<string, number>): string {
  const label =
    choice.kind === "zone"
      ? zoneLabel(choice.area)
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
  const [detailOpen, setDetailOpen] = useState(false);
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
  const regionTargets = loadedLocations?.regionTargets ?? NO_TARGETS;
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

  const detail = choice !== null && detailState.kind === "ready" ? detailState.value : null;

  return (
    <main className="atlas">
      <a className="skip-map-link" href="#detail-heading" onClick={showDetail}>
        Skip map to wild Pokémon
      </a>
      <header className="atlas-header">
        <h1 className="site-name">SGSS Atlas</h1>
        <label className="area-control">
          Area
          <select
            value={choice?.key ?? ""}
            disabled={!locationsReady || choices.length === 0}
            onChange={(event) => {
              selectArea(event.currentTarget.value);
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
          <legend>Time</legend>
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
        </fieldset>
        <button
          ref={detailButtonRef}
          type="button"
          aria-expanded={detailOpen}
          aria-controls="encounter-panel"
          onClick={() => {
            if (detailOpen) closeDetail();
            else showDetail();
          }}
        >
          Encounters <span aria-hidden="true">{detailOpen ? "▾" : "▸"}</span>
        </button>
        <div className="feedback" aria-live="polite">
          {datasetState.kind === "loading" && <p role="status">Loading data…</p>}
          {datasetState.kind === "failed" && (
            <p role="alert">
              Data unavailable: {datasetState.message}{" "}
              <button type="button" onClick={retry}>
                Retry
              </button>
            </p>
          )}
          {datasetState.kind === "ready" && datasets.length === 0 && (
            <p role="status">No data published.</p>
          )}
          {datasets.length > 0 &&
            HACKS.filter((hack) => !datasets.some((dataset) => dataset.game.hack === hack)).map(
              (hack) => (
                <p role="status" key={hack}>
                  {hackName(hack)}: no data published.
                </p>
              ),
            )}
          {locationState.kind === "loading" && <p role="status">Loading areas…</p>}
          {locationState.kind === "failed" && (
            <p role="alert">
              Areas unavailable: {locationState.message}{" "}
              <button type="button" onClick={retry}>
                Retry
              </button>
            </p>
          )}
          {locationsReady && choices.length === 0 && <p role="status">No encounters published.</p>}
        </div>
      </header>
      <OverworldMap targets={regionTargets} selectedKey={choice?.key ?? ""} onSelect={selectArea} />
      <section
        id="encounter-panel"
        className="encounter-panel"
        aria-labelledby="detail-heading"
        hidden={!detailOpen}
        onKeyDown={(event) => {
          if (event.key === "Escape") closeDetail();
        }}
      >
        <h2 id="detail-heading" tabIndex={-1}>
          {choice === null ? (
            "Encounters"
          ) : choice.kind === "page" ? (
            <a href={choice.page.permalink}>{choice.page.canonical_title}</a>
          ) : (
            zoneLabel(choice.area)
          )}
        </h2>
        {choice !== null && detail === null && detailState.kind !== "failed" && (
          <p role="status">Loading encounters…</p>
        )}
        {choice !== null && detailState.kind === "failed" && (
          <p role="alert">
            Encounters unavailable: {detailState.message}{" "}
            <button type="button" onClick={retry}>
              Retry
            </button>
          </p>
        )}
        {choice?.kind === "page" && detail?.kind === "page" && (
          <PageCharts
            groups={detail.groups}
            page={choice.page}
            datasets={datasets}
            timeView={timeView}
          />
        )}
        {choice?.kind === "zone" && detail?.kind === "zone" && (
          <MemberCharts
            group={detail.group}
            label={zoneLabel(choice.area)}
            datasets={datasets}
            timeView={timeView}
          />
        )}
        {datasets.length > 0 && (
          <p className="dataset-summary">
            {datasets
              .map((dataset) => `${hackName(dataset.game.hack)} v${dataset.game.hack_version}`)
              .join(" · ")}
          </p>
        )}
      </section>
    </main>
  );
}
