import { useState } from "react";

import type { DatasetIdentity, LocationSummary, SlotSpecies } from "./api";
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
import { methodLabel } from "./encounterMethods";
import {
  type EncounterSection,
  hasEncounterSlots,
  memberFeedback,
  pageEncounterSections,
} from "./encounterSections";
import { HACKS, hackAbbreviation, hackName } from "./hacks";
import type { LocationPageGroups, ZoneGroup } from "./locationPages";

const OVERLAY_DESCRIPTION =
  "Partial replacement slot shares, not encounter frequency or per-rod probability.";

function timeLabel(time: string): string {
  return time === "all" ? "All day" : time.charAt(0).toUpperCase() + time.slice(1);
}

function formatRate(rateBp: number): string {
  return formatBasisPoints(rateBp).replace(/\.?0+%$/, "%");
}

function PokemonSprite({ species }: { readonly species: SlotSpecies }): React.JSX.Element | null {
  const [failed, setFailed] = useState(false);
  if (species.form !== 0 || failed) return null;
  return (
    <img
      className="pokemon-sprite"
      src={`/pokemon-sprites/bulbagarden/${String(species.id).padStart(3, "0")}MS3.png`}
      width={32}
      height={32}
      loading="lazy"
      alt=""
      onError={() => {
        setFailed(true);
      }}
    />
  );
}

function RateCells({
  row,
  chart,
  timeView,
}: {
  readonly row: CombinedEncounterChartRow;
  readonly chart: CombinedEncounterChart;
  readonly timeView: EncounterTimeView;
}): React.JSX.Element {
  const title = methodLabel(chart.method).overlay ? OVERLAY_DESCRIPTION : undefined;
  const columns = timeView === "compare" ? SPLIT_TIMES.length : 1;
  const shared = timeView === "compare" ? sharedTimeRate(row, chart) : null;
  if (shared !== null) {
    return (
      <td
        className="rate-cell all-day-rate"
        colSpan={columns}
        aria-label={`Morning, Day, Night: ${formatRate(shared)}`}
        title={`${title === undefined ? "" : `${title}; `}Same published share for Morning, Day, Night`}
      >
        {formatRate(shared)}
      </td>
    );
  }
  if (chart.timeFamily === "split") {
    return (
      <>
        {(timeView === "compare" ? SPLIT_TIMES : [timeView]).map((time) => {
          const cell = row.cells[time];
          const rate = formatRate(cell?.rateBp ?? 0);
          return (
            <td
              key={time}
              className={`rate-cell ${time}-rate`}
              aria-label={`${timeLabel(time)}: ${rate}`}
              title={cell == null ? undefined : title}
            >
              {rate}
            </td>
          );
        })}
      </>
    );
  }
  const time = chart.timeFamily === "all" ? "all" : otherTimeLiteral(chart);
  const rate = formatRate(row.cells[time]?.rateBp ?? 0);
  if (chart.timeFamily === "all") {
    return (
      <td
        className="rate-cell all-day-rate"
        colSpan={columns}
        aria-label={`All day: ${rate}`}
        title={title}
      >
        {rate}
        {timeView !== "compare" && (
          <>
            <br />
            <small>All day</small>
          </>
        )}
      </td>
    );
  }
  return (
    <td className="rate-cell unknown-time-rate" colSpan={columns} title={title}>
      {`${timeLabel(time)}: ${rate}`}
    </td>
  );
}

function EncounterRow({
  row,
  chart,
  timeView,
}: {
  readonly row: CombinedEncounterChartRow;
  readonly chart: CombinedEncounterChart;
  readonly timeView: EncounterTimeView;
}): React.JSX.Element {
  const { species } = row;
  const { label, qualifier } = methodLabel(chart.method);
  const firstCell = chart.times.map((time) => row.cells[time]).find((cell) => cell != null);
  const article = encodeURIComponent(`${species.name.replaceAll(" ", "_")}_(Pokémon)`);
  return (
    <tr>
      <th scope="row" className="pokemon-cell">
        <PokemonSprite key={`${species.id}-${species.form}`} species={species} />
        <a href={`https://bulbapedia.bulbagarden.net/wiki/${article}`}>
          {species.name}
          {species.form === 0 ? "" : ` (Form ${String(species.form)})`}
        </a>
      </th>
      {HACKS.map((hack) => {
        const published = row.games.includes(hack);
        const abbreviation = hackAbbreviation(hack);
        const description = `${hackName(hack)}: ${published ? "published encounter row" : "no matching encounter row published"}`;
        return (
          <td
            key={hack}
            className={`game-cell ${hack}${published ? "" : " inactive-game"}`}
            aria-label={description}
            title={description}
          >
            {published ? abbreviation : `${abbreviation} —`}
          </td>
        );
      })}
      <td className="location-cell">
        {label}
        {qualifier !== null && (
          <>
            <br />
            <small>{qualifier}</small>
          </>
        )}
      </td>
      <td className="levels-cell">{formatLevels(firstCell?.levels ?? []).replaceAll("–", "-")}</td>
      <RateCells row={row} chart={chart} timeView={timeView} />
    </tr>
  );
}

/** Keep the selected period's rows plus all-day and unknown-time rows. */
function visibleCharts(section: EncounterSection, timeView: EncounterTimeView) {
  const entries = section.entries.map(areaChartEntry);
  const visible = entries.map(({ hack, slots }) => ({
    hack,
    slots: slots.filter(
      ({ time_of_day: time }) =>
        timeView === "compare" ||
        time === timeView ||
        !(SPLIT_TIMES as readonly string[]).includes(time),
    ),
  }));
  const charts = buildCombinedEncounterCharts(visible);
  const filteredEmpty = charts.length === 0 && entries.some(({ slots }) => slots.length > 0);
  return {
    charts,
    feedback: filteredEmpty
      ? [...section.feedback, `No encounter rows published for ${timeLabel(timeView)}.`]
      : section.feedback,
  };
}

function EncounterTable({
  label,
  heading,
  sections,
  timeView,
}: {
  readonly label: string;
  readonly heading?: string | undefined;
  readonly sections: readonly EncounterSection[];
  readonly timeView: EncounterTimeView;
}): React.JSX.Element {
  const compare = timeView === "compare";
  const rateColumns = compare ? SPLIT_TIMES.length : 1;
  const columns = 1 + HACKS.length + 2 + rateColumns;
  const prepared = sections.map((section) => ({ section, ...visibleCharts(section, timeView) }));
  const timeRow =
    compare &&
    prepared.some(({ charts }) =>
      charts.some(
        (chart) =>
          chart.timeFamily === "split" &&
          chart.rows.some((row) => sharedTimeRate(row, chart) === null),
      ),
    );
  const headingRows = timeRow ? 2 : 1;
  return (
    <>
      {heading !== undefined && <h3 className="encounter-table-heading">{heading}</h3>}
      <div
        className="table-scroll"
        role="region"
        tabIndex={0}
        aria-label={`${label} wild Pokémon table; scroll horizontally`}
      >
        <table className="encounter-chart" aria-label={`${label} wild Pokémon`}>
          <thead>
            <tr>
              <th scope="col" rowSpan={headingRows}>
                Pokémon
              </th>
              <th scope="col" rowSpan={headingRows} colSpan={HACKS.length}>
                Games
              </th>
              <th scope="col" rowSpan={headingRows}>
                Location
              </th>
              <th scope="col" rowSpan={headingRows}>
                Levels
              </th>
              <th scope="col" colSpan={rateColumns}>
                {compare ? "Rate" : `${timeLabel(timeView)} rate`}
              </th>
            </tr>
            {timeRow && (
              <tr>
                {SPLIT_TIMES.map((time) => (
                  <th key={time} scope="col" className={`time-heading ${time}-heading`}>
                    {timeLabel(time)}
                  </th>
                ))}
              </tr>
            )}
          </thead>
          {prepared.map(({ section, charts, feedback }, index) => (
            <tbody key={`${section.label}-${index}`} aria-label={section.label}>
              {section.heading !== undefined && (
                <tr className="location-row">
                  <th scope="rowgroup" colSpan={columns}>
                    {section.heading}
                  </th>
                </tr>
              )}
              {feedback.map((message) => (
                <tr className="feedback-row" key={message}>
                  <td colSpan={columns}>{message}</td>
                </tr>
              ))}
              {charts.map((chart) =>
                chart.rows.map((row, rowIndex) => (
                  <EncounterRow
                    key={`${chartIdentity(chart)}-${rowIndex}`}
                    row={row}
                    chart={chart}
                    timeView={timeView}
                  />
                )),
              )}
            </tbody>
          ))}
          <tfoot>
            <tr>
              <td colSpan={columns}>
                SG/SS: row published. —: no matching row, not confirmed in-game absence. Rates: slot
                shares, not encounter frequency.
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </>
  );
}

/** A raw zone's table, preceded by any per-hack feedback. */
export function MemberCharts({
  group,
  label,
  datasets,
  timeView = "compare",
}: {
  readonly group: ZoneGroup;
  readonly label: string;
  readonly datasets: readonly DatasetIdentity[];
  readonly timeView?: EncounterTimeView;
}): React.JSX.Element {
  return (
    <div className="zone-detail">
      {memberFeedback(group, label, datasets).map((message) => (
        <p className="empty-state" key={message}>
          {message}
        </p>
      ))}
      {group.entries.some(({ detail }) => hasEncounterSlots(detail)) && (
        <EncounterTable
          label={label}
          sections={[{ label, entries: group.entries, feedback: [] }]}
          timeView={timeView}
        />
      )}
    </div>
  );
}

/** A canonical page's page-level table, then one table per floor or floor range. */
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
}): React.JSX.Element {
  return (
    <>
      {pageEncounterSections(groups, page, datasets).map((group, index) => (
        <EncounterTable
          key={`${group.label}-${index}`}
          label={group.label}
          heading={group.heading}
          sections={group.sections}
          timeView={timeView}
        />
      ))}
    </>
  );
}
