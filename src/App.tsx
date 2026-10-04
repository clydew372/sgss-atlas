import { Fragment, useCallback, useEffect, useId, useRef, useState } from "react";

import {
  ApiError,
  fetchArea,
  fetchDatasets,
  fetchLocation,
  fetchLocations,
  type AreaDetail,
  type DatasetIdentity,
  type Hack,
  type SlotSpecies,
  type LocationSummary,
} from "./api";
import presentation from "./bulbapediaPresentation.json";
import {
  buildCombinedEncounterCharts,
  formatBasisPoints,
  formatLevels,
  type CombinedEncounterChart,
  type CombinedEncounterChartRow,
} from "./encounterCharts";
import { groupFloorTables } from "./floorTables";
import {
  buildLocationChoices,
  groupLocationDetails,
  type LocationChoice,
  type LocationPageGroups,
  type ZoneGroup,
} from "./locationPages";
import {
  FALLBACK_FORMAT,
  locationPalette,
  orderChartsForLocation,
  tableFormatFor,
  type TableFormat,
} from "./tableFormats";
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
interface PairedLocations {
  readonly key: string;
  readonly choices: readonly LocationChoice[];
}

function hackName(hack: Hack): string {
  return hack === "sacred_gold" ? "Sacred Gold" : "Storm Silver";
}

type PairedDetail =
  | { readonly key: string; readonly kind: "page"; readonly groups: LocationPageGroups }
  | { readonly key: string; readonly kind: "zone"; readonly group: ZoneGroup };

function failureMessage(error: unknown): string {
  return error instanceof ApiError ? error.message : "The request could not be completed.";
}

function useAsyncResource<T>(key: string | null, fetcher: () => Promise<T> | null): LoadState<T> {
  const [resource, setResource] = useState<{
    readonly key: string | null;
    readonly state: LoadState<T>;
  }>({ key: null, state: { kind: "idle" } });
  const requestRef = useRef(0);

  useEffect(() => {
    const request = requestRef.current + 1;
    requestRef.current = request;
    const promise = fetcher();
    if (promise === null) {
      setResource({ key, state: { kind: "idle" } });
    } else {
      setResource({ key, state: { kind: "loading" } });
      void promise
        .then((value) => {
          if (requestRef.current === request) {
            setResource({ key, state: { kind: "ready", value } });
          }
        })
        .catch((error: unknown) => {
          if (requestRef.current === request) {
            setResource({ key, state: { kind: "failed", message: failureMessage(error) } });
          }
        });
    }
    return () => {
      if (requestRef.current === request) requestRef.current += 1;
    };
  }, [fetcher, key]);

  if (key === null) return { kind: "idle" };
  return resource.key === key ? resource.state : { kind: "loading" };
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

/** A Catch/div row's label and Locationcolor divider type. */
interface MethodDivider {
  readonly label: string;
  readonly type: string;
}

/** Catch/div row for a method: Bulbapedia's label and the location's div color. */
function methodSection(method: string, format: TableFormat): MethodDivider | null {
  const { divs, theme } = format;
  if (["grass", "cave", "building"].includes(method)) return null;
  if (method === "surf") return { label: "Surfing", type: divs.surf ?? "water" };
  if (["old_rod", "good_rod", "super_rod"].includes(method)) {
    return { label: "Fishing", type: divs.fishing ?? "water" };
  }
  if (method === "rock_smash") return { label: "Rock Smash", type: divs.rock_smash ?? theme };
  if (method === "swarm") return { label: "Swarm", type: divs.swarm ?? theme };
  if (method === "surf_swarm") return { label: "Swarm", type: divs.surf ?? "water" };
  if (OVERLAY_METHODS.has(method)) {
    return { label: "Special Pokémon", type: divs.special ?? theme };
  }
  return { label: methodLabel(method), type: theme };
}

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
  const ground = ["grass", "cave", "building"].includes(method) ? walking : undefined;
  const icon =
    ground?.icon ??
    (Object.hasOwn(encounterPresentation.icons, method)
      ? encounterPresentation.icons[method]
      : undefined);
  const isRod = ["old_rod", "good_rod", "super_rod"].includes(method);
  const label =
    ground?.label ??
    (isRod
      ? "Fishing"
      : Object.hasOwn(METHOD_LABELS, method)
        ? methodLabel(method).replace(/ \(.+\)$/, "")
        : method);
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
  const title =
    ground === undefined && Object.hasOwn(METHOD_LINKS, method) ? METHOD_LINKS[method] : undefined;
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
  const rateTitle = OVERLAY_METHODS.has(chart.method) ? OVERLAY_DESCRIPTION : undefined;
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
        const label = hack === "sacred_gold" ? "SG" : "SS";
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
              className="rate-cell absent-rate"
              key={time}
              headers={cellHeaders("rate", time)}
              aria-label={`No ${timeLabel(time)} slot published`}
              title={`No ${timeLabel(time)} slot published`}
            >
              —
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

interface EncounterSection {
  readonly label: string;
  readonly entries: readonly {
    readonly dataset: DatasetIdentity;
    readonly detail: AreaDetail;
  }[];
  readonly format: TableFormat;
  readonly heading?: string;
  readonly feedback?: readonly string[];
  /** Page tables separate normal, sound, and swarm charts within each member. */
  readonly pageCategories?: boolean;
}

function encounterCategory(method: string): "normal" | "sound" | "swarm" {
  if (method === "swarm" || method === "surf_swarm") return "swarm";
  if (method === "meridian_sound" || method === "pastoral_sound") return "sound";
  return "normal";
}

/** One chart with the divider row it opens and the header ids its cells reference. */
interface AssociatedChart {
  readonly chart: CombinedEncounterChart;
  /** Divider row rendered before this chart; null when none opens here. */
  readonly divider: (MethodDivider & { readonly id: string }) | null;
  /** Space-separated floor and method header ids for this chart's cells. */
  readonly groups: string;
}

/**
 * A divider opens only when its label or type differs from the previous chart's;
 * a chart without a divider ends the method association for the charts after it.
 */
function associateMethodHeaders(
  charts: readonly CombinedEncounterChart[],
  format: TableFormat,
  methodIdPrefix: string,
  floorId: string | null,
): readonly AssociatedChart[] {
  const associated: AssociatedChart[] = [];
  let previous: MethodDivider | null = null;
  let methodId: string | null = null;
  for (const [chartIndex, chart] of charts.entries()) {
    const heading = methodSection(chart.method, format);
    let divider: AssociatedChart["divider"] = null;
    if (
      heading !== null &&
      (previous === null || heading.label !== previous.label || heading.type !== previous.type)
    ) {
      methodId = `${methodIdPrefix}-${String(chartIndex)}`;
      divider = { ...heading, id: methodId };
    } else if (heading === null) {
      methodId = null;
    }
    previous = heading;
    associated.push({
      chart,
      divider,
      groups: [
        ...(floorId !== null ? [floorId] : []),
        ...(methodId !== null ? [methodId] : []),
      ].join(" "),
    });
  }
  return associated;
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
            ? (["normal", "sound", "swarm"] as const).flatMap((category) => {
                const charts = section.charts.filter(
                  (chart) => encounterCategory(chart.method) === category,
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

function encounterFeedback(detail: AreaDetail): string | null {
  const source = detail.area.encounter_source;
  if (source.status === "no_table") return "No wild encounter table.";
  if (source.status === "unresolved") return "Wild encounter source unresolved.";
  if (source.inspection.status === "unresolved") return "Encounter table inspection unresolved.";
  if (detail.encounters === null) return "No encounter data published for this table.";
  if (detail.encounters.slots.length === 0) return "Published encounter table is empty.";
  return null;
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
  const feedback = HACKS.flatMap((hack) => {
    const dataset = datasets.find((candidate) => candidate.game.hack === hack);
    const entry = group.entries.find((candidate) => candidate.dataset.game.hack === hack);
    const message =
      dataset === undefined
        ? "No published dataset is available."
        : entry === undefined
          ? "This zone is not published for this place in the selected dataset."
          : encounterFeedback(entry.detail);
    return message === null ? [] : [`${label} · ${hackName(hack)}: ${message}`];
  });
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
    </div>
  );
}

function PageCharts({
  groups,
  page,
  datasets,
}: {
  readonly groups: LocationPageGroups;
  readonly page: LocationSummary;
  readonly datasets: readonly DatasetIdentity[];
}): React.JSX.Element {
  const members = [...groups.pageLevel, ...groups.sections.flatMap((section) => section.members)];
  const multipleMembers = new Set(members.map(({ key }) => key)).size > 1;
  const memberLabel = (
    group: ZoneGroup,
    path?: readonly string[],
    areaIds?: readonly number[],
  ): string => {
    const ids = areaIds ?? [group.entries[0]?.detail.area.id];
    return [
      page.canonical_title,
      ...(path === undefined ? [] : [path.join(" → ")]),
      ...(multipleMembers ? [`${ids.length > 1 ? "Zones" : "Zone"} ${ids.join(", ")}`] : []),
    ].join(" · ");
  };
  const sections: EncounterSection[] = [];
  for (const group of groups.pageLevel) {
    const label = memberLabel(group);
    sections.push({
      label,
      entries: group.entries,
      format: tableFormatFor(page),
      feedback: memberFeedback(group, label, datasets),
      pageCategories: true,
    });
  }
  for (const floorTable of groupFloorTables(groups.sections, page)) {
    const { heading, floorLabel, sections: sourceSections, members: sectionMembers } = floorTable;
    const locationHeading = floorLabel ?? heading;
    const sourcePaths = sourceSections
      .map(({ section }) => section.heading_path.join(" → "))
      .join(" | ");
    const owners = sourceSections[0]?.datasets ?? [];
    const format =
      floorLabel !== null &&
      floorTable.format.walking !== undefined &&
      /^B?\d+F(?:-B?\d+F)?$/.test(floorTable.format.walking.label)
        ? { ...floorTable.format, walking: { ...floorTable.format.walking, label: floorLabel } }
        : floorTable.format;
    const missingOwners = datasets
      .filter((dataset) => !owners.some((owner) => owner.id === dataset.id))
      .map(
        (dataset) =>
          `${locationHeading} · ${sourcePaths} · ${hackName(dataset.game.hack)}: This section is not published in the selected dataset.`,
      );
    if (sectionMembers.length === 0) {
      sections.push({
        label: `${locationHeading} · ${sourcePaths}`,
        entries: [],
        format,
        heading: locationHeading,
        feedback: [
          ...missingOwners,
          `${locationHeading} · ${sourcePaths}: No mapped encounter zones.`,
        ],
        pageCategories: true,
      });
    }
    sectionMembers.forEach((group, memberIndex) => {
      const areaIds = [
        ...new Set(
          sourceSections.flatMap((sourceSection) =>
            (sourceSection.members[memberIndex]?.entries ?? []).map(({ detail }) => detail.area.id),
          ),
        ),
      ];
      const label = memberLabel(group, [sourcePaths], areaIds);
      sections.push({
        label,
        entries: group.entries,
        format,
        heading:
          sectionMembers.length > 1
            ? `${locationHeading} · Zones ${areaIds.join(", ")}`
            : locationHeading,
        feedback: [
          ...(memberIndex === 0 ? missingOwners : []),
          ...memberFeedback(group, label, datasets),
        ],
        pageCategories: true,
      });
    });
  }
  if (sections.length === 0) {
    sections.push({
      label: page.canonical_title,
      entries: [],
      format: tableFormatFor(page),
      feedback: [`${page.canonical_title}: No mapped encounter zones.`],
    });
  }
  return <EncounterCharts areaName={page.canonical_title} sections={sections} />;
}

function memberFeedback(
  group: ZoneGroup,
  label: string,
  datasets: readonly DatasetIdentity[],
): readonly string[] {
  return HACKS.flatMap((hack) => {
    const dataset = datasets.find((candidate) => candidate.game.hack === hack);
    const entry = group.entries.find((candidate) => candidate.dataset.game.hack === hack);
    const message =
      dataset === undefined
        ? "No published dataset is available."
        : entry === undefined
          ? "This zone is not published for this place in the selected dataset."
          : encounterFeedback(entry.detail);
    return message === null ? [] : [`${label} · ${hackName(hack)}: ${message}`];
  });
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
    useCallback(() => {
      if (listKey === null) return null;
      return Promise.all(
        datasets.map(async (dataset) => {
          try {
            return { dataset, index: await fetchLocations(dataset.id, dataset.game.hack) };
          } catch (error: unknown) {
            throw new ApiError(`${hackName(dataset.game.hack)}: ${failureMessage(error)}`);
          }
        }),
      ).then((lists) => ({ key: listKey, choices: buildLocationChoices(lists) }));
    }, [datasets, listKey]),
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
    useCallback(() => {
      if (choice === null || detailKey === null) return null;
      const current = choice;
      if (current.kind === "page") {
        return Promise.all(
          current.datasets.map(async (dataset) => {
            try {
              const detail = await fetchLocation(
                current.page.page_id,
                current.page.revision_id,
                dataset.id,
                dataset.game.hack,
              );
              if (
                detail.page.canonical_title !== current.page.canonical_title ||
                detail.page.permalink !== current.page.permalink
              ) {
                throw new ApiError("The returned place does not match the selected place.");
              }
              return { dataset, detail };
            } catch (error: unknown) {
              throw new ApiError(`${hackName(dataset.game.hack)}: ${failureMessage(error)}`);
            }
          }),
        ).then((entries) => ({
          key: detailKey,
          kind: "page" as const,
          groups: groupLocationDetails(entries),
        }));
      }
      return Promise.all(
        current.datasets.map(async (dataset) => {
          try {
            const detail = await fetchArea(current.area.id, dataset.id, dataset.game.hack);
            const area = detail.area;
            if (
              area.id !== current.area.id ||
              area.rom_name !== current.area.rom_name ||
              area.region !== current.area.region ||
              area.rom_map.matrix_member !== current.area.rom_map.matrix_member ||
              area.rom_map.event_member !== current.area.rom_map.event_member ||
              area.location_identity.status !== current.area.location_identity.status
            ) {
              throw new ApiError("The returned zone does not match the selected zone.");
            }
            return { dataset, detail };
          } catch (error: unknown) {
            throw new ApiError(`${hackName(dataset.game.hack)}: ${failureMessage(error)}`);
          }
        }),
      ).then((entries) => ({
        key: detailKey,
        kind: "zone" as const,
        group: { key: current.key, entries },
      }));
    }, [choice, detailKey]),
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
