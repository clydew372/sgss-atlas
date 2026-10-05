import { Fragment, useId, useState } from "react";

import {
  type AreaDetail,
  type DatasetIdentity,
  type LocationSummary,
  type SlotSpecies,
} from "./api";
import presentation from "./bulbapediaPresentation.json";
import {
  buildCombinedEncounterCharts,
  formatBasisPoints,
  formatLevels,
  type CombinedEncounterChart,
  type CombinedEncounterChartRow,
} from "./encounterCharts";
import { encounterMethod, isOverlayMethod, methodCategory } from "./encounterMethods";
import { type EncounterSection, memberFeedback, pageEncounterSections } from "./encounterSections";
import { HACKS, hackAbbreviation, hackName } from "./hacks";
import { type LocationPageGroups, type ZoneGroup } from "./locationPages";
import { associateMethodHeaders } from "./methodHeaders";
import {
  FALLBACK_FORMAT,
  locationPalette,
  orderChartsForLocation,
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

export function MemberCharts({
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
