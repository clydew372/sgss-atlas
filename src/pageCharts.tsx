import { Fragment, useId, useState } from "react";

import { type DatasetIdentity, type LocationSummary, type SlotSpecies } from "./api";
import presentation from "./bulbapediaPresentation.json";
import {
  areaChartEntry,
  buildCombinedEncounterCharts,
  chartIdentity,
  formatBasisPoints,
  formatLevels,
  otherTimeLiteral,
  sharedTimeRate,
  SPLIT_TIMES,
  type CombinedEncounterChart,
  type CombinedEncounterChartRow,
  type EncounterTimeView,
} from "./encounterCharts";
import {
  isOverlayMethod,
  methodCategory,
  methodKey,
  methodLocation,
  type ChartMethod,
  type EncounterCategory,
} from "./encounterMethods";
import {
  type EncounterChartGroup,
  type EncounterSection,
  hasEncounterSlots,
  hasHeadbuttEncounterSlots,
  memberFeedback,
  pageEncounterSections,
} from "./encounterSections";
import { HACKS, hackAbbreviation, hackName } from "./hacks";
import { type LocationPageGroups, type ZoneGroup } from "./locationPages";
import { associateMethodHeaders, type AssociatedChart } from "./methodHeaders";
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
    Record<(typeof SPLIT_TIMES)[number], EncounterIcon> & Partial<Record<string, EncounterIcon>>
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

/** Pokémon, one Games cell per hack, Location, Levels, then the visible rate columns. */
const ENCOUNTER_FIXED_COLUMN_COUNT = 1 + HACKS.length + 1 + 1;

function rateColumnCount(timeView: EncounterTimeView): number {
  return timeView === "compare" ? SPLIT_TIMES.length : 1;
}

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
  readonly method: ChartMethod;
  readonly walking: TableFormat["walking"];
}): React.JSX.Element {
  const location = methodLocation(method);
  const ground = location.ground ? walking : undefined;
  const presentationIcon =
    location.icon !== null && Object.hasOwn(encounterPresentation.icons, location.icon)
      ? encounterPresentation.icons[location.icon]
      : undefined;
  const icon = ground?.icon ?? presentationIcon;
  const label = ground?.label ?? location.label;
  const qualifier = location.qualifier;
  const title = ground === undefined ? location.article : null;
  return (
    <table
      className="location-layout"
      role="presentation"
      title={isOverlayMethod(method) ? OVERLAY_DESCRIPTION : undefined}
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

function EncounterRateCells({
  row,
  chart,
  cellHeaders,
  timeView,
}: {
  readonly row: CombinedEncounterChartRow;
  readonly chart: Pick<CombinedEncounterChart, "method" | "timeFamily" | "times">;
  readonly cellHeaders: (column: string, time?: string) => string;
  readonly timeView: EncounterTimeView;
}): React.JSX.Element {
  const rateTitle = isOverlayMethod(chart.method) ? OVERLAY_DESCRIPTION : undefined;
  const equalTimeRate = timeView === "compare" ? sharedTimeRate(row, chart) : null;
  if (equalTimeRate !== null) {
    return (
      <td
        className="rate-cell all-day-rate"
        colSpan={SPLIT_TIMES.length}
        headers={cellHeaders("rate")}
        aria-label={`Morning, Day, Night: ${formatChartRate(equalTimeRate)}`}
        title={`${rateTitle ? `${rateTitle}; ` : ""}Same published share for Morning, Day, Night`}
      >
        {formatChartRate(equalTimeRate)}
      </td>
    );
  }
  const visibleTimes = timeView === "compare" ? SPLIT_TIMES : [timeView];
  if (chart.timeFamily === "split") {
    return (
      <>
        {visibleTimes.map((time) => {
          const cell = row.cells[time];
          return (
            <td
              className={`rate-cell ${time}-rate`}
              key={time}
              headers={cellHeaders("rate", time)}
              aria-label={`${timeLabel(time)}: ${cell == null ? "0%" : formatChartRate(cell.rateBp)}`}
              title={cell == null ? undefined : rateTitle}
            >
              {cell == null ? "0%" : formatChartRate(cell.rateBp)}
            </td>
          );
        })}
      </>
    );
  }
  if (chart.timeFamily === "all") {
    return (
      <td
        className="rate-cell all-day-rate"
        headers={cellHeaders("rate")}
        title={rateTitle}
        colSpan={rateColumnCount(timeView)}
        aria-label={`All day: ${formatChartRate(row.cells["all"]?.rateBp ?? 0)}`}
      >
        {formatChartRate(row.cells["all"]?.rateBp ?? 0)}
        {timeView !== "compare" && (
          <>
            <br />
            <small>All day</small>
          </>
        )}
      </td>
    );
  }
  const time = otherTimeLiteral(chart);
  return (
    <td
      className="rate-cell unknown-time-rate"
      headers={cellHeaders("rate")}
      colSpan={rateColumnCount(timeView)}
      title={rateTitle}
    >
      {`${timeLabel(time)}: ${formatChartRate(row.cells[time]?.rateBp ?? 0)}`}
    </td>
  );
}

function EncounterChartRow({
  row,
  chart,
  walking,
  timeView,
  headerContext,
}: {
  readonly row: CombinedEncounterChartRow;
  readonly chart: Pick<CombinedEncounterChart, "method" | "timeFamily" | "times">;
  readonly timeView: EncounterTimeView;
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
  const speciesStyle =
    row.species.form === 0 ? encounterPresentation.species[String(row.species.id)] : undefined;
  const speciesWikiUrl = `https://bulbapedia.bulbagarden.net/wiki/${encodeURIComponent(
    `${row.species.name.replaceAll(" ", "_")}_(Pokémon)`,
  )}`;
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
            {published ? label : `${label} —`}
          </td>
        );
      })}
      <td className="location-cell" headers={cellHeaders("location")}>
        <MethodLocation method={chart.method} walking={walking} />
      </td>
      <td className="levels-cell" headers={cellHeaders("levels")}>
        {levels}
      </td>
      <EncounterRateCells row={row} chart={chart} cellHeaders={cellHeaders} timeView={timeView} />
    </tr>
  );
}

function MethodDividerRow({
  divider,
  timeView,
}: {
  readonly divider: NonNullable<AssociatedChart["divider"]>;
  readonly timeView: EncounterTimeView;
}): React.JSX.Element {
  return (
    <tr className="method-row" data-div={divider.type}>
      <th
        id={divider.id}
        colSpan={ENCOUNTER_FIXED_COLUMN_COUNT + rateColumnCount(timeView)}
        style={paletteStyle(divider.type, "div")}
      >
        {divider.label}
        {divider.subheading !== null && (
          <>
            <br />
            <small>{divider.subheading}</small>
          </>
        )}
        {divider.note !== null && (
          <>
            <br />
            <small>{divider.note}</small>
          </>
        )}
      </th>
    </tr>
  );
}

interface PreparedSection extends EncounterSection {
  readonly charts: readonly CombinedEncounterChart[];
}

function prepareSectionCharts(
  sections: readonly EncounterSection[],
  timeView: EncounterTimeView,
): readonly PreparedSection[] {
  return sections.map((section) => ({
    ...section,
    charts: orderChartsForLocation(
      buildCombinedEncounterCharts(
        section.entries.map((entry) => {
          const projection = areaChartEntry(entry);
          return {
            ...projection,
            slots:
              timeView === "compare"
                ? projection.slots
                : projection.slots.filter(
                    ({ time_of_day }) =>
                      time_of_day === timeView ||
                      time_of_day === "all" ||
                      !(SPLIT_TIMES as readonly string[]).includes(time_of_day),
                  ),
          };
        }),
      ),
      section.format,
    ),
  }));
}

function needsTimeRow(prepared: readonly PreparedSection[], timeView: EncounterTimeView): boolean {
  return (
    timeView === "compare" &&
    prepared.some(
      ({ format, charts }) =>
        format.timeRow ||
        charts.some(
          (chart) =>
            chart.timeFamily === "split" &&
            chart.rows.some((row) => sharedTimeRate(row, chart) === null),
        ),
    )
  );
}

function chartsByCategory(section: PreparedSection): readonly {
  readonly category: EncounterCategory | null;
  readonly charts: readonly CombinedEncounterChart[];
}[] {
  return section.pageCategories
    ? (["normal", "swarm", "sound"] as const).flatMap((category) => {
        const charts = section.charts.filter((chart) => methodCategory(chart.method) === category);
        return charts.length === 0 ? [] : [{ category, charts }];
      })
    : [{ category: null, charts: section.charts }];
}

function EncounterTableHead({
  tableId,
  timeRow,
  timeView,
}: {
  readonly tableId: string;
  readonly timeRow: boolean;
  readonly timeView: EncounterTimeView;
}): React.JSX.Element {
  const headingRows = timeRow ? 2 : 1;
  return (
    <thead>
      <tr>
        <th id={`${tableId}-pokemon`} scope="col" rowSpan={headingRows} className="pokemon-heading">
          Pokémon
        </th>
        <th id={`${tableId}-games`} scope="colgroup" rowSpan={headingRows} colSpan={HACKS.length}>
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
          scope={timeView === "compare" ? "colgroup" : "col"}
          colSpan={rateColumnCount(timeView)}
          className="rate-heading"
          aria-label={`${timeView === "compare" ? "Rate" : `${timeLabel(timeView)} rate`}: published slot share, not encounter frequency`}
          title="Published slot share, not encounter frequency"
        >
          {timeView === "compare" ? "Rate" : `${timeLabel(timeView)} rate`}
        </th>
      </tr>
      {timeRow && (
        <tr>
          {SPLIT_TIMES.map((time) => {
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
  );
}

function EncounterCharts({
  areaName,
  sections,
  heading,
  timeView,
}: {
  readonly areaName: string;
  readonly sections: readonly EncounterSection[];
  readonly heading?: string;
  readonly timeView: EncounterTimeView;
}): React.JSX.Element {
  const tableId = useId();
  const prepared = prepareSectionCharts(sections, timeView);
  const timeRow = needsTimeRow(prepared, timeView);
  const columnCount = ENCOUNTER_FIXED_COLUMN_COUNT + rateColumnCount(timeView);

  return (
    <>
      {heading !== undefined && <h3 className="encounter-table-heading">{heading}</h3>}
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
            <col span={HACKS.length} />
            <col />
            <col />
            <col span={rateColumnCount(timeView)} />
          </colgroup>
          <EncounterTableHead tableId={tableId} timeRow={timeRow} timeView={timeView} />
          {prepared.map((section, sectionIndex) => {
            const floorId = `${tableId}-floor-${sectionIndex}`;
            const categoryCharts = chartsByCategory(section);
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
                      colSpan={columnCount}
                      style={paletteStyle(section.format.theme, "location")}
                    >
                      {section.heading}
                    </th>
                  </tr>
                )}
                {section.feedback?.map((message, feedbackIndex) => (
                  <tr className="feedback-row" key={`${message}-${feedbackIndex}`}>
                    <td colSpan={columnCount}>{message}</td>
                  </tr>
                ))}
                {timeView !== "compare" &&
                  section.charts.length === 0 &&
                  section.entries.some((entry) => areaChartEntry(entry).slots.length > 0) && (
                    <tr className="feedback-row">
                      <td colSpan={columnCount}>
                        No encounter rows published for {timeLabel(timeView)}.
                      </td>
                    </tr>
                  )}
                {categoryCharts.map(({ category, charts }) => (
                  <Fragment key={category ?? "all"}>
                    {associateMethodHeaders(
                      charts,
                      section.format,
                      `${tableId}-method-${sectionIndex}-${category ?? "all"}`,
                      section.heading !== undefined ? floorId : null,
                    ).map(({ chart, divider, groups }, chartIndex) => (
                      <Fragment key={chartIdentity(chart)}>
                        {divider !== null && (
                          <MethodDividerRow divider={divider} timeView={timeView} />
                        )}
                        {chart.rows.map((row, rowIndex) => (
                          <EncounterChartRow
                            key={`${methodKey(chart.method)}-${row.species.id}-${row.species.form}-${rowIndex}`}
                            row={row}
                            chart={chart}
                            walking={section.format.walking}
                            timeView={timeView}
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
          <tfoot>
            <tr>
              <td colSpan={columnCount}>
                <small>
                  <strong>
                    SG/SS identifies a published encounter row for that game in this view. SG/SS —
                    means no matching row is published, not confirmed in-game unavailability. Rates
                    are published slot shares, not encounter frequency.
                  </strong>
                </small>
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </>
  );
}

export function MemberCharts({
  group,
  label,
  datasets,
  format,
  timeView = "compare",
}: {
  readonly group: ZoneGroup;
  readonly label: string;
  readonly datasets: readonly DatasetIdentity[];
  readonly format: TableFormat;
  readonly timeView?: EncounterTimeView;
}): React.JSX.Element {
  const feedback = memberFeedback(group, label, datasets);
  const hasEncounters = group.entries.some(({ detail }) => hasEncounterSlots(detail));
  return (
    <div className="zone-detail">
      {feedback.map((message) => (
        <p className="empty-state" key={message}>
          {message}
        </p>
      ))}
      {hasEncounters && (
        <EncounterCharts
          areaName={label}
          sections={[{ label, entries: group.entries, format }]}
          timeView={timeView}
        />
      )}
    </div>
  );
}

export function PageCharts({
  groups,
  page,
  datasets,
  timeView = "compare",
}: {
  readonly groups: LocationPageGroups;
  readonly page: LocationSummary;
  readonly datasets: readonly DatasetIdentity[];
  readonly timeView?: EncounterTimeView;
}): React.JSX.Element | null {
  const chartGroups = pageEncounterSections(groups, page, datasets);
  const entries = [
    ...groups.pageLevel.flatMap(({ entries: memberEntries }) => memberEntries),
    ...groups.sections.flatMap(({ members }) =>
      members.flatMap(({ entries: memberEntries }) => memberEntries),
    ),
  ];
  const hasHeadbutt = entries.some(({ detail }) => hasHeadbuttEncounterSlots(detail));
  if (chartGroups.length === 0 && !hasHeadbutt) return null;
  const displayGroups: readonly EncounterChartGroup[] =
    chartGroups.length > 0
      ? chartGroups
      : entries.map(({ dataset, detail }) => {
          const label = `${page.canonical_title} · Zone ${String(detail.area.id)}`;
          return {
            label,
            sections: [
              {
                label,
                entries: [{ dataset, detail }],
                format: FALLBACK_FORMAT,
              },
            ],
          };
        });
  return (
    <>
      {displayGroups.map((chartGroup, index) => (
        <EncounterCharts
          key={`${chartGroup.label}-${index}`}
          areaName={chartGroup.label}
          {...(chartGroup.heading === undefined ? {} : { heading: chartGroup.heading })}
          sections={chartGroup.sections}
          timeView={timeView}
        />
      ))}
    </>
  );
}
