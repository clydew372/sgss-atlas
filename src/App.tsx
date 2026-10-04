import { useCallback, useEffect, useRef, useState } from "react";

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

/** Catch/div row for a method: Bulbapedia's label and the location's div color. */
function methodSection(
  method: string,
  format: TableFormat,
): { readonly label: string; readonly type: string } | null {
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
}: {
  readonly row: CombinedEncounterChartRow;
  readonly chart: Pick<CombinedEncounterChart, "method" | "timeFamily" | "times">;
  readonly walking: TableFormat["walking"];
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

  return (
    <tr>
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
            className={`game-cell ${hack}${published ? "" : " inactive-game"}`}
            aria-label={title}
            title={title}
          >
            {label}
          </td>
        );
      })}
      <td className="location-cell">
        <MethodLocation method={chart.method} walking={walking} />
      </td>
      <td className="levels-cell">{levels}</td>
      {equalTimeRate !== null ? (
        <td
          className="rate-cell all-day-rate"
          colSpan={3}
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
}

function EncounterCharts({
  areaName,
  entries,
  format,
}: {
  readonly areaName: string;
  readonly entries: readonly {
    readonly dataset: DatasetIdentity;
    readonly detail: AreaDetail;
  }[];
  readonly format: TableFormat;
}): React.JSX.Element {
  const charts = orderChartsForLocation(
    buildCombinedEncounterCharts(
      entries.map(({ dataset, detail }) => ({
        hack: dataset.game.hack,
        slots: detail.encounters?.slots ?? [],
      })),
    ),
    format,
  );
  // Bulbapedia omits the time row for "4"/"no" headers; keep it when a published
  // row still differs by time, because those cells are unreadable without it.
  const timeRow =
    format.timeRow ||
    charts.some(
      (chart) =>
        chart.timeFamily === "split" &&
        chart.rows.some((row) => sharedTimeRate(row, chart) === null),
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
        data-theme={format.theme}
        style={paletteStyle(format.theme, "location")}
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
            <th scope="col" rowSpan={headingRows} className="pokemon-heading">
              Pokémon
            </th>
            <th scope="colgroup" rowSpan={headingRows} colSpan={2}>
              Games
            </th>
            <th scope="col" rowSpan={headingRows}>
              Location
            </th>
            <th scope="col" rowSpan={headingRows}>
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
          {timeRow && (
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
          )}
        </thead>
        {charts.map((chart, chartIndex) => {
          const section = methodSection(chart.method, format);
          const previousChart = charts[chartIndex - 1];
          const previous = previousChart ? methodSection(previousChart.method, format) : null;
          const showSection =
            section !== null &&
            (section.label !== previous?.label || section.type !== previous.type);
          const locationLabel =
            ["grass", "cave", "building"].includes(chart.method) && format.walking !== undefined
              ? format.walking.label
              : methodLabel(chart.method);
          const groupLabel = `${locationLabel} · ${
            chart.timeFamily === "split" ? "Morning, Day, Night" : timeLabel(chart.times[0] ?? "")
          }`;
          return (
            <tbody
              key={`${chart.method}-${chart.timeFamily}-${chart.times[0] ?? ""}`}
              aria-label={groupLabel}
            >
              {showSection && (
                <tr className="method-row" data-div={section.type}>
                  <th scope="rowgroup" colSpan={8} style={paletteStyle(section.type, "div")}>
                    {section.label}
                  </th>
                </tr>
              )}
              {chart.rows.map((row, rowIndex) => (
                <EncounterChartRow
                  key={`${row.species.id}-${row.species.form}-${rowIndex}`}
                  row={row}
                  chart={chart}
                  walking={format.walking}
                />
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
  return (
    <div className="zone-detail">
      {HACKS.map((hack) => {
        const dataset = datasets.find((candidate) => candidate.game.hack === hack);
        const entry = group.entries.find((candidate) => candidate.dataset.game.hack === hack);
        const message =
          dataset === undefined
            ? "No published dataset is available."
            : entry === undefined
              ? "This zone is not published for this place in the selected dataset."
              : encounterFeedback(entry.detail);
        return message === null ? null : (
          <p className="empty-state" key={hack}>
            {label} · {hackName(hack)}: {message}
          </p>
        );
      })}
      {group.entries.some(({ detail }) => (detail.encounters?.slots.length ?? 0) > 0) && (
        <EncounterCharts areaName={label} entries={group.entries} format={format} />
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
  const floorTables = groupFloorTables(groups.sections, page);
  return (
    <>
      {groups.pageLevel.map((group) => (
        <MemberCharts
          key={group.key}
          group={group}
          label={memberLabel(group)}
          datasets={datasets}
          format={tableFormatFor(page)}
        />
      ))}
      {floorTables.map(
        ({ key, heading, floorLabel, sections, members: sectionMembers, format }) => {
          const owners = sections[0]?.datasets ?? [];
          const resolvedFormat =
            floorLabel !== null &&
            format.walking !== undefined &&
            /^B?\d+F(?:-B?\d+F)?$/.test(format.walking.label)
              ? { ...format, walking: { ...format.walking, label: floorLabel } }
              : format;
          return (
            <div className="location-section" key={key}>
              <h4>{heading}</h4>
              {datasets
                .filter((dataset) => !owners.some((owner) => owner.id === dataset.id))
                .map((dataset) => (
                  <p className="empty-state" key={dataset.id}>
                    {hackName(dataset.game.hack)}: This section is not published in the selected
                    dataset.
                  </p>
                ))}
              {sectionMembers.length === 0 && <p>No mapped encounter zones.</p>}
              {sectionMembers.map((group, memberIndex) => {
                const areaIds = [
                  ...new Set(
                    sections.flatMap((section) =>
                      (section.members[memberIndex]?.entries ?? []).map(
                        ({ detail }) => detail.area.id,
                      ),
                    ),
                  ),
                ];
                return (
                  <MemberCharts
                    key={group.key}
                    group={group}
                    label={memberLabel(group, [heading], areaIds)}
                    datasets={datasets}
                    format={resolvedFormat}
                  />
                );
              })}
            </div>
          );
        },
      )}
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
