import { Fragment, useCallback, useEffect, useId, useState } from "react";

import {
  fetchDatasets,
  type AreaDetail,
  type DatasetIdentity,
  type SlotSpecies,
  type LocationSummary,
} from "./api";
import { type LoadState, useAsyncResource } from "./asyncResource";
import { associateMethodHeaders } from "./methodHeaders";
import { type EncounterSection, memberFeedback, pageEncounterSections } from "./encounterSections";
import presentation from "./bulbapediaPresentation.json";
import {
  buildCombinedEncounterCharts,
  formatBasisPoints,
  formatLevels,
  type CombinedEncounterChart,
  type CombinedEncounterChartRow,
} from "./encounterCharts";
import { encounterMethod, isOverlayMethod, methodCategory } from "./encounterMethods";
import { HACKS, hackAbbreviation, hackName } from "./hacks";
import { type LocationChoice, type LocationPageGroups, type ZoneGroup } from "./locationPages";
import {
  FALLBACK_FORMAT,
  locationPalette,
  orderChartsForLocation,
  type TableFormat,
} from "./tableFormats";
import {
  loadLocationChoices,
  loadPairedDetail,
  type PairedDetail,
  type PairedLocations,
} from "./pairedLoads";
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

const EMPTY_DATASETS: readonly DatasetIdentity[] = [];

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

const OVERLAY_DESCRIPTION =
  "Partial replacement slot shares, not encounter frequency or per-rod probability.";

/** CSS custom properties carrying one Locationcolor palette. */
function paletteStyle(name: string, prefix: string): React.CSSProperties {
  const palette = locationPalette(name);
  return {
    [`--${prefix}-dark`]: `#${palette.dark}`,
    [`--${prefix}-med`]: `#${palette.med}`,
    [`--${prefix}-light`]: `#${palette.light}`,
    [`--${prefix}-text`]: `#${palette.text}`,
  };
}

function MethodLocation({
  method,
  walking,
}: {
  readonly method: string;
  readonly walking: TableFormat["walking"];
}): React.JSX.Element {
  const known = encounterMethod(method);
  const ground = known?.section === "ground" ? walking : undefined;
  const icon =
    ground?.icon ??
    (Object.hasOwn(encounterPresentation.icons, method)
      ? encounterPresentation.icons[method]
      : undefined);
  const label = ground?.label ?? known?.locationLabel ?? method;
  const qualifier = known?.qualifier ?? null;
  const title = ground === undefined ? known?.article : undefined;
  return (
    <table
      className="location-layout"
      role="presentation"
      title={known?.overlay === true ? OVERLAY_DESCRIPTION : undefined}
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

function timeLabel(time: string): string {
  return time === "all" ? "All day" : time.charAt(0).toUpperCase() + time.slice(1);
}

function formatChartRate(rateBp: number): string {
  return formatBasisPoints(rateBp).replace(/\.?0+%$/, "%");
}

/** The one share a split row publishes for Morning, Day, and Night, if equal. */
function sharedTimeRate(
  row: CombinedEncounterChartRow,
  chart: Pick<CombinedEncounterChart, "timeFamily">,
): number | null {
  const morningCell = row.cells["morning"];
  return chart.timeFamily === "split" &&
    morningCell != null &&
    row.cells["day"]?.rateBp === morningCell.rateBp &&
    row.cells["night"]?.rateBp === morningCell.rateBp
    ? morningCell.rateBp
    : null;
}

function EncounterChartRow({
  row,
  chart,
  walking,
  headerContext,
}: {
  readonly row: CombinedEncounterChartRow;
  readonly chart: Pick<CombinedEncounterChart, "method" | "timeFamily" | "times">;
  readonly walking: TableFormat["walking"];
  readonly headerContext: {
    readonly tableId: string;
    readonly rowId: string;
    readonly groups: string;
    readonly timeRow: boolean;
  };
}): React.JSX.Element {
  const presentCells = chart.times.flatMap((time) => {
    const cell = row.cells[time];
    return cell == null ? [] : [cell];
  });
  const levels = formatLevels(presentCells[0]?.levels ?? []).replaceAll("–", "-");
  const equalTimeRate = sharedTimeRate(row, chart);
  const speciesStyle =
    row.species.form === 0 ? encounterPresentation.species[String(row.species.id)] : undefined;
  const speciesWikiUrl = `https://bulbapedia.bulbagarden.net/wiki/${encodeURIComponent(
    `${row.species.name.replaceAll(" ", "_")}_(Pokémon)`,
  )}`;
  const rateTitle = isOverlayMethod(chart.method) ? OVERLAY_DESCRIPTION : undefined;
  const cellHeaders = (column: string, time?: string): string =>
    `${headerContext.groups} ${headerContext.rowId} ${headerContext.tableId}-${column}${
      time !== undefined && headerContext.timeRow ? ` ${headerContext.tableId}-${time}` : ""
    }`.trim();

  return (
    <tr>
      <th
        id={headerContext.rowId}
        headers={`${headerContext.groups} ${headerContext.tableId}-pokemon`.trim()}
        scope="row"
        className="pokemon-cell"
      >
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
                  {row.species.form === 0 ? "" : ` (Form ${String(row.species.form)})`}
                </a>
              </td>
            </tr>
          </tbody>
        </table>
      </th>
      {HACKS.map((hack) => {
        const published = row.games.includes(hack);
        const label = hackAbbreviation(hack);
        const title = `${hackName(hack)}: ${published ? "published encounter row" : "no matching encounter row published"}`;
        return (
          <td
            key={hack}
            headers={cellHeaders("games")}
            className={`game-cell ${hack}${published ? "" : " inactive-game"}`}
            aria-label={title}
            title={title}
          >
            {label}
          </td>
        );
      })}
      <td className="location-cell" headers={cellHeaders("location")}>
        <MethodLocation method={chart.method} walking={walking} />
      </td>
      <td className="levels-cell" headers={cellHeaders("levels")}>
        {levels}
      </td>
      {equalTimeRate !== null ? (
        <td
          className="rate-cell all-day-rate"
          colSpan={3}
          headers={cellHeaders("rate")}
          aria-label={`Morning, Day, Night: ${formatChartRate(equalTimeRate)}`}
          title={`${rateTitle ? `${rateTitle}; ` : ""}Same published share for Morning, Day, Night`}
        >
          {formatChartRate(equalTimeRate)}
        </td>
      ) : chart.timeFamily === "split" ? (
        (["morning", "day", "night"] as const).map((time) => {
          const cell = row.cells[time];
          return cell == null ? (
            <td
              className={`rate-cell ${time}-rate`}
              key={time}
              headers={cellHeaders("rate", time)}
              aria-label={`${timeLabel(time)}: 0%`}
            >
              0%
            </td>
          ) : (
            <td
              className={`rate-cell ${time}-rate`}
              headers={cellHeaders("rate", time)}
              key={time}
              title={rateTitle}
            >
              {formatChartRate(cell.rateBp)}
            </td>
          );
        })
      ) : chart.timeFamily === "all" ? (
        <td
          className="rate-cell all-day-rate"
          headers={cellHeaders("rate")}
          colSpan={3}
          title={rateTitle}
        >
          {formatChartRate(row.cells["all"]?.rateBp ?? 0)}
        </td>
      ) : (
        <td
          className="rate-cell unknown-time-rate"
          headers={cellHeaders("rate")}
          colSpan={3}
          title={rateTitle}
        >
          {`${timeLabel(chart.times[0] ?? "")}: ${formatChartRate(
            row.cells[chart.times[0] ?? ""]?.rateBp ?? 0,
          )}`}
        </td>
      )}
    </tr>
  );
}

function EncounterCharts({
  areaName,
  sections,
}: {
  readonly areaName: string;
  readonly sections: readonly EncounterSection[];
}): React.JSX.Element {
  const tableId = useId();
  const prepared = sections.map((section) => {
    const charts = orderChartsForLocation(
      buildCombinedEncounterCharts(
        section.entries.map(({ dataset, detail }) => ({
          hack: dataset.game.hack,
          slots: detail.encounters?.slots ?? [],
        })),
      ),
      section.format,
    );
    return { ...section, charts };
  });
  // One time header governs all sections; a differing rate requires time labels
  // even when its source article omits that row.
  const timeRow = prepared.some(
    ({ format, charts }) =>
      format.timeRow ||
      charts.some(
        (chart) =>
          chart.timeFamily === "split" &&
          chart.rows.some((row) => sharedTimeRate(row, chart) === null),
      ),
  );
  const headingRows = timeRow ? 2 : 1;

  return (
    <div
      className="table-scroll encounter-table-scroll"
      role="region"
      tabIndex={0}
      aria-label={`${areaName} wild Pokémon table; scroll horizontally`}
    >
      <table
        className="encounter-chart"
        aria-label={`${areaName} wild Pokémon`}
        data-theme={prepared[0]?.format.theme ?? FALLBACK_FORMAT.theme}
        style={paletteStyle(prepared[0]?.format.theme ?? FALLBACK_FORMAT.theme, "location")}
      >
        <colgroup>
          <col />
          <col span={2} />
          <col />
          <col />
          <col span={3} />
        </colgroup>
        <thead>
          <tr>
            <th
              id={`${tableId}-pokemon`}
              scope="col"
              rowSpan={headingRows}
              className="pokemon-heading"
            >
              Pokémon
            </th>
            <th id={`${tableId}-games`} scope="colgroup" rowSpan={headingRows} colSpan={2}>
              Games
            </th>
            <th id={`${tableId}-location`} scope="col" rowSpan={headingRows}>
              Location
            </th>
            <th id={`${tableId}-levels`} scope="col" rowSpan={headingRows}>
              Levels
            </th>
            <th
              id={`${tableId}-rate`}
              scope="colgroup"
              colSpan={3}
              className="rate-heading"
              aria-label="Rate: published slot share, not encounter frequency"
              title="Published slot share, not encounter frequency"
            >
              Rate
            </th>
          </tr>
          {timeRow && (
            <tr>
              {(["morning", "day", "night"] as const).map((time) => {
                const icon = encounterPresentation.icons[time];
                return (
                  <th
                    id={`${tableId}-${time}`}
                    scope="col"
                    className={`time-heading ${time}-heading`}
                    key={time}
                  >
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
          )}
        </thead>
        {prepared.map((section, sectionIndex) => {
          const floorId = `${tableId}-floor-${sectionIndex}`;
          const categoryCharts = section.pageCategories
            ? (["normal", "swarm", "sound"] as const).flatMap((category) => {
                const charts = section.charts.filter(
                  (chart) => methodCategory(chart.method) === category,
                );
                return charts.length === 0 ? [] : [{ category, charts }];
              })
            : [{ category: null, charts: section.charts }];
          return (
            <tbody
              key={`${section.label}-${sectionIndex}`}
              aria-label={section.label}
              style={paletteStyle(section.format.theme, "location")}
            >
              {section.heading !== undefined && (
                <tr className="location-row">
                  <th
                    scope="rowgroup"
                    id={floorId}
                    colSpan={8}
                    style={paletteStyle(section.format.theme, "location")}
                  >
                    {section.heading}
                  </th>
                </tr>
              )}
              {section.feedback?.map((message, feedbackIndex) => (
                <tr className="feedback-row" key={`${message}-${feedbackIndex}`}>
                  <td colSpan={8}>{message}</td>
                </tr>
              ))}
              {categoryCharts.map(({ category, charts }) => (
                <Fragment key={category ?? "all"}>
                  {associateMethodHeaders(
                    charts,
                    section.format,
                    `${tableId}-method-${sectionIndex}-${category ?? "all"}`,
                    section.heading !== undefined ? floorId : null,
                  ).map(({ chart, divider, groups }, chartIndex) => (
                    <Fragment key={`${chart.method}-${chart.timeFamily}-${chart.times[0] ?? ""}`}>
                      {divider !== null && (
                        <tr className="method-row" data-div={divider.type}>
                          <th id={divider.id} colSpan={8} style={paletteStyle(divider.type, "div")}>
                            {divider.label}
                          </th>
                        </tr>
                      )}
                      {chart.rows.map((row, rowIndex) => (
                        <EncounterChartRow
                          key={`${chart.method}-${row.species.id}-${row.species.form}-${rowIndex}`}
                          row={row}
                          chart={chart}
                          walking={section.format.walking}
                          headerContext={{
                            tableId,
                            rowId: `${tableId}-row-${sectionIndex}-${category ?? "all"}-${chartIndex}-${rowIndex}`,
                            groups,
                            timeRow,
                          }}
                        />
                      ))}
                    </Fragment>
                  ))}
                </Fragment>
              ))}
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

function HeadbuttCharts({
  members,
  areaName,
}: {
  readonly members: readonly {
    readonly label: string;
    readonly entries: readonly { readonly dataset: DatasetIdentity; readonly detail: AreaDetail }[];
  }[];
  readonly areaName: string;
}): React.JSX.Element | null {
  const charts = members.flatMap(({ label, entries }) =>
    entries.flatMap((entry) => {
      const chart = entry.detail.headbutt_encounters;
      return chart === null || chart.groups.length === 0 ? [] : [{ ...entry, chart, label }];
    }),
  );
  if (charts.length === 0) return null;
  return (
    <section className="headbutt-charts" aria-label={`${areaName} Headbutt encounter charts`}>
      <h4>Headbutt trees</h4>
      <p>
        Each rate is a published slot share within its tree group; it is not the chance of finding a
        tree or triggering an encounter.
      </p>
      {charts.map(({ dataset, detail, chart, label }) => (
        <section
          className="headbutt-member"
          key={`${dataset.id}-${detail.area.id}-${label}`}
          aria-label={`${hackName(dataset.game.hack)} ${label} Headbutt charts`}
        >
          <h5>
            {hackName(dataset.game.hack)} — {label}
          </h5>
          {chart.groups.map((group) => {
            const groupLabel = group.group.toUpperCase();
            return (
              <section className="headbutt-group" key={group.group}>
                <h6>Group {groupLabel}</h6>
                <div
                  className="table-scroll headbutt-table-scroll"
                  role="region"
                  tabIndex={0}
                  aria-label={`${hackName(dataset.game.hack)} ${label} Headbutt group ${groupLabel} chart; scroll horizontally`}
                >
                  <table
                    className="headbutt-chart"
                    aria-label={`${hackName(dataset.game.hack)} ${label} Headbutt group ${groupLabel}`}
                  >
                    <thead>
                      <tr>
                        <th scope="col">Pokémon</th>
                        <th scope="col">Source slot</th>
                        <th scope="col">Levels</th>
                        <th scope="col">Slot share</th>
                      </tr>
                    </thead>
                    <tbody>
                      {group.slots.map((slot) => (
                        <tr key={slot.slot}>
                          <th scope="row">{slot.species.name}</th>
                          <td>{slot.slot + 1}</td>
                          <td>{formatLevels([{ min: slot.min_level, max: slot.max_level }])}</td>
                          <td>{formatChartRate(slot.rate_bp)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            );
          })}
        </section>
      ))}
    </section>
  );
}

function MemberCharts({
  group,
  label,
  datasets,
  format,
}: {
  readonly group: ZoneGroup;
  readonly label: string;
  readonly datasets: readonly DatasetIdentity[];
  readonly format: TableFormat;
}): React.JSX.Element {
  const feedback = memberFeedback(group, label, datasets);
  const hasEncounters = group.entries.some(
    ({ detail }) => (detail.encounters?.slots.length ?? 0) > 0,
  );
  return (
    <div className="zone-detail">
      {feedback.map((message) => (
        <p className="empty-state" key={message}>
          {message}
        </p>
      ))}
      {hasEncounters && (
        <EncounterCharts areaName={label} sections={[{ label, entries: group.entries, format }]} />
      )}
      <HeadbuttCharts members={[{ label, entries: group.entries }]} areaName={label} />
    </div>
  );
}

export function PageCharts({
  groups,
  page,
  datasets,
}: {
  readonly groups: LocationPageGroups;
  readonly page: LocationSummary;
  readonly datasets: readonly DatasetIdentity[];
}): React.JSX.Element | null {
  const sections = pageEncounterSections(groups, page, datasets);
  const entries = [
    ...groups.pageLevel.flatMap(({ entries: memberEntries }) => memberEntries),
    ...groups.sections.flatMap(({ members }) =>
      members.flatMap(({ entries: memberEntries }) => memberEntries),
    ),
  ];
  const hasHeadbutt = entries.some(({ detail }) => detail.headbutt_encounters !== null);
  if (sections.length === 0 && !hasHeadbutt) return null;
  return (
    <>
      {sections.length > 0 && (
        <EncounterCharts areaName={page.canonical_title} sections={sections} />
      )}
      <HeadbuttCharts
        members={sections.map(({ label, entries }) => ({ label, entries }))}
        areaName={page.canonical_title}
      />
    </>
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
  readonly choice: LocationChoice | null;
  readonly selectionKey: string | null;
  readonly onRetry: () => void;
}): React.JSX.Element {
  const ready =
    choice !== null && detailState.kind === "ready" && detailState.value.key === selectionKey
      ? detailState.value
      : null;
  return (
    <section aria-labelledby="detail-heading">
      <h2 id="detail-heading">Wild Pokémon</h2>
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
            <PageCharts groups={ready.groups} page={choice.page} datasets={datasets} />
          )}
          {choice.kind === "zone" && ready.kind === "zone" && (
            <MemberCharts
              group={ready.group}
              label={`${choice.area.rom_name} — Zone ${String(choice.area.id)}`}
              datasets={datasets}
              format={FALLBACK_FORMAT}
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
  const locationState = useAsyncResource<PairedLocations>(
    listKey,
    useCallback(
      () => (listKey === null ? null : loadLocationChoices(datasets, listKey)),
      [datasets, listKey],
    ),
  );
  const matchingLocations = locationState.kind === "ready" && locationState.value.key === listKey;
  const choices = matchingLocations ? locationState.value.choices : [];
  const choice = choices.find((candidate) => candidate.key === selectedKey) ?? choices[0] ?? null;
  useEffect(() => {
    if (matchingLocations) setSelectedKey(choice?.key ?? "");
  }, [matchingLocations, choice?.key]);
  const detailKey = choice === null ? null : JSON.stringify([listKey, choice.key]);
  const detailState = useAsyncResource<PairedDetail>(
    detailKey,
    useCallback(
      () => (choice === null || detailKey === null ? null : loadPairedDetail(choice, detailKey)),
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
    <main>
      <header className="site-header">
        <p className="site-name">SGSS Atlas</p>
        <h1>Wild encounters</h1>
      </header>
      <section aria-labelledby="browse-heading">
        <h2 id="browse-heading">Browse an area</h2>
        <div className="controls">
          <label>
            Area
            <select
              value={choice?.key ?? ""}
              disabled={!matchingLocations || choices.length === 0}
              onChange={(event) => {
                setSelectedKey(event.currentTarget.value);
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
        </div>
        {datasets.length > 0 && (
          <p>
            {datasets
              .map(
                (dataset) => `${hackName(dataset.game.hack)} version ${dataset.game.hack_version}`,
              )
              .join(" · ")}
          </p>
        )}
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
          {matchingLocations && choices.length === 0 && (
            <p role="status">
              No areas with published encounter slots are available in the published datasets.
            </p>
          )}
        </div>
      </section>
      <EncounterDetailSection
        detailState={detailState}
        datasets={datasets}
        choice={choice}
        selectionKey={detailKey}
        onRetry={retry}
      />
    </main>
  );
}
