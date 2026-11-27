import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import type { AreaDetail, DatasetIdentity, EncounterSlot } from "./api";
import type { EncounterTimeView } from "./encounterCharts";
import {
  detail,
  headbutt,
  page,
  sectionGroup,
  sg,
  slot,
  species,
  ss,
  zone,
  zoneGroup,
} from "./fixtures.test";
import { MemberCharts, PageCharts } from "./pageCharts";

type Entry = readonly [DatasetIdentity, AreaDetail];
const render = (entries: readonly Entry[], timeView: EncounterTimeView = "compare") =>
  renderToStaticMarkup(
    <PageCharts
      groups={{ pageLevel: [zoneGroup("z", ...entries)], sections: [] }}
      page={page()}
      datasets={entries.map(([owner]) => owner)}
      timeView={timeView}
    />,
  );
const published = (
  slots: readonly EncounterSlot[],
  trees: AreaDetail["headbutt_encounters"] = null,
): Entry => [sg, detail(zone(1), slots, trees)];
const row = (markup: string, name: string) =>
  markup.split("<tr>").find((part) => part.includes(`>${name}</a>`)) ?? "";
const rateCells = (markup: string) =>
  Array.from(markup.matchAll(/<td class="rate-cell[^>]*>.*?<\/td>/g), ([cell]) => cell);
const OVERLAY = "Partial replacement slot shares, not encounter frequency or per-rod probability.";

test("a row links the species, marks each game, and labels method and levels", () => {
  const swarm = slot({
    method: "swarm",
    species: species(122, 0, "Mr. Mime"),
    min_level: 12,
    max_level: 14,
  });
  const markup = render([
    published(
      [
        swarm,
        slot({ method: "meridian_sound", species: species(201, 1, "Unown") }),
        slot({ method: "__proto__", species: species(150, 0, "Mewtwo") }),
      ],
      headbutt("The hill trees.", ["a", "Aipom"], ["c", "Heracross"]),
    ),
    [ss, detail(zone(1), [swarm])],
  ]);
  const heading = (text: string, attributes = 'rowSpan="2"') =>
    `<th scope="col" ${attributes}>${text}</th>`;
  expect(markup).toContain(
    [
      `<tr>${heading("Pokémon")}${heading("Games", 'rowSpan="2" colSpan="2"')}${heading("Location")}`,
      `${heading("Levels")}${heading("Rate", 'colSpan="3"')}</tr><tr>`,
      ...["Morning", "Day", "Night"].map((time) =>
        heading(time, `class="time-heading ${time.toLowerCase()}-heading"`),
      ),
    ].join(""),
  );
  const mime = row(markup, "Mr. Mime");
  expect(mime).toContain('title="Sacred Gold: published encounter row">SG</td>');
  expect(mime).toContain(
    '<th scope="row" class="pokemon-cell"><img class="pokemon-sprite" src="/pokemon-sprites/bulbagarden/122MS3.png"',
  );
  expect(mime).toContain(
    '<a href="https://bulbapedia.bulbagarden.net/wiki/Mr._Mime_(Pok%C3%A9mon)">',
  );
  expect(mime).toContain(
    '<td class="game-cell storm_silver" aria-label="Storm Silver: published encounter row" title="Storm Silver: published encounter row">SS</td>',
  );
  expect(mime).toContain(
    '<td class="location-cell">Swarm<br/><small>Ground</small></td><td class="levels-cell">12-14</td>',
  );
  const unown = row(markup, "Unown (Form 1)");
  expect(unown).not.toContain("<img");
  expect(unown).toContain(
    '<td class="game-cell storm_silver inactive-game" aria-label="Storm Silver: no matching encounter row published" title="Storm Silver: no matching encounter row published">SS —</td>',
  );
  expect(unown).toContain('<td class="location-cell">Meridian Sound</td>');
  expect(row(markup, "Mewtwo")).toContain('<td class="location-cell">__proto__</td>');
  expect(row(markup, "Aipom")).toContain("Headbutt<br/><small>Group A</small>");
  expect(row(markup, "Heracross")).toContain("Headbutt<br/><small>The hill trees.</small>");
  expect(markup).toContain('<tfoot><tr><td colSpan="8">SG/SS: row published.');
});

describe("rate cells", () => {
  const cell = (time: string, rate: string, title = "") =>
    `<td class="rate-cell ${time}-rate" aria-label="${time.charAt(0).toUpperCase()}${time.slice(1)}: ${rate}"${title}>${rate}</td>`;
  const span = (label: string, rate: string, title = "") =>
    `<td class="rate-cell all-day-rate" colSpan="3" aria-label="${label}: ${rate}"${title}>${rate}</td>`;
  const shared = (overlay = "") =>
    ` title="${overlay}Same published share for Morning, Day, Night"`;
  const overlay = ` title="${OVERLAY}"`;
  const cases: readonly [
    string,
    string,
    readonly [EncounterSlot["time_of_day"], number, number?][],
    readonly string[],
  ][] = [
    [
      "equal shares span the periods",
      "grass",
      [
        ["morning", 1000],
        ["day", 1000],
        ["night", 1000],
      ],
      [span("Morning, Day, Night", "10%", shared())],
    ],
    [
      "equal zeros are a share",
      "grass",
      [
        ["morning", 0],
        ["day", 0],
        ["night", 0],
      ],
      [span("Morning, Day, Night", "0%", shared())],
    ],
    [
      "an overlay's equal shares",
      "meridian_sound",
      [
        ["morning", 1000],
        ["day", 1000],
        ["night", 1000],
      ],
      [span("Morning, Day, Night", "10%", shared(`${OVERLAY}; `))],
    ],
    [
      "unequal and missing periods",
      "swarm",
      [
        ["morning", 1250],
        ["day", 2000],
      ],
      [cell("morning", "12.5%", overlay), cell("day", "20%", overlay), cell("night", "0%")],
    ],
    ["an all-day slot", "grass", [["all", 1000]], [span("All day", "10%")]],
    [
      "a shared row beside a split row",
      "grass",
      [
        ["morning", 1000],
        ["day", 1000],
        ["night", 1000],
        ["morning", 500, 26],
      ],
      [
        span("Morning, Day, Night", "10%", shared()),
        cell("morning", "5%"),
        cell("day", "0%"),
        cell("night", "0%"),
      ],
    ],
  ];
  test.each(cases)("%s", (_, method, shares, expected) => {
    const markup = render([
      published(
        shares.map(([time_of_day, rate_bp, id = 25], index) =>
          slot({ slot: index, method, time_of_day, rate_bp, species: species(id) }),
        ),
      ),
    ]);
    expect(rateCells(markup)).toEqual([...expected]);
    expect(markup.includes("time-heading")).toBe(expected.length > 1);
  });
});

describe("a selected period", () => {
  test("pairs hacks on the period's facts and keeps zero, all-day and Headbutt rows", () => {
    const day = slot({ time_of_day: "day", rate_bp: 2000 });
    const night = slot({ slot: 1, time_of_day: "night", min_level: 25, max_level: 25 });
    const extra = [
      slot({ time_of_day: "all", species: species(60) }),
      slot({ time_of_day: "day", rate_bp: 0, species: species(61) }),
    ];
    const entries: Entry[] = [
      published([day, night, ...extra], headbutt(null, ["a", "Aipom"])),
      [ss, detail(zone(1), [day, { ...night, rate_bp: 3000 }])],
    ];
    const selected = render(entries, "day");
    expect(selected).toContain('<th scope="col" colSpan="1">Day rate</th>');
    expect(selected.match(/class="pokemon-cell"/g)).toHaveLength(4);
    expect(selected).not.toContain("feedback-row");
    expect(row(selected, "Pikachu")).toContain(">SS</td>");
    expect(rateCells(selected)).toEqual([
      '<td class="rate-cell day-rate" aria-label="Day: 20%">20%</td>',
      '<td class="rate-cell day-rate" aria-label="Day: 0%">0%</td>',
      '<td class="rate-cell all-day-rate" colSpan="1" aria-label="All day: 10%">10%<br/><small>All day</small></td>',
      '<td class="rate-cell all-day-rate" colSpan="1" aria-label="All day: 50%">50%<br/><small>All day</small></td>',
    ]);
    expect(render(entries, "night").match(/class="pokemon-cell"/g)).toHaveLength(4);
    expect(render(entries).match(/class="pokemon-cell"/g)).toHaveLength(6);
  });

  test("a period without rows says so instead of inventing zero rows", () => {
    const entries = [published([slot()])];
    const markup = render(entries, "night");
    expect(markup).not.toContain("pokemon-cell");
    expect(markup).toContain(
      '<tr class="feedback-row"><td colSpan="6">No encounter rows published for Night.</td></tr>',
    );
    expect(rateCells(render(entries, "morning"))).toEqual([
      '<td class="rate-cell morning-rate" aria-label="Morning: 10%">10%</td>',
    ]);
  });
});

test("a page renders one headed table per floor range and nothing without content", () => {
  const floor = (leaf: string, ...members: AreaDetail[]) =>
    sectionGroup(["Bell Tower", leaf], ...members);
  const markup = renderToStaticMarkup(
    <PageCharts
      groups={{
        pageLevel: [],
        sections: [
          floor("1F", detail(zone(11))),
          floor("2F", detail(zone(12)), detail(zone(13), [slot({ rate_bp: 2500 })])),
        ],
      }}
      page={page({ canonical_title: "Bell Tower" })}
      datasets={[sg]}
    />,
  );
  const table = (floor: string) =>
    `<h3 class="encounter-table-heading">${floor}</h3><div class="table-scroll" role="region" tabindex="0" aria-label="Bell Tower · ${floor} wild Pokémon table; scroll horizontally"><table class="encounter-chart" aria-label="Bell Tower · ${floor} wild Pokémon">`;
  expect(markup).toStartWith(table("1F"));
  expect(markup).toContain(table("2F"));
  expect(markup).not.toContain(
    '<tr class="location-row"><th scope="rowgroup" colSpan="8">Zones 11',
  );
  for (const id of [12, 13]) {
    expect(markup).toContain(
      `<tr class="location-row"><th scope="rowgroup" colSpan="8">Zones ${id}</th></tr>`,
    );
  }
  expect(render([[sg, detail(zone(1, { encounter_source: { status: "no_table" } }), null)]])).toBe(
    "",
  );
});

test("a raw zone shows its feedback, then its table only when it has slots", () => {
  const charts = (...entries: Entry[]) =>
    renderToStaticMarkup(
      <MemberCharts group={zoneGroup("z", ...entries)} label="Lake" datasets={[sg, ss]} />,
    );
  const empty =
    '<p class="empty-state">Lake · Sacred Gold: Published encounter table is empty.</p>';
  expect(charts([sg, detail(zone(1), [])], [ss, detail(zone(1))])).toStartWith(
    `<div class="zone-detail">${empty}<div class="table-scroll"`,
  );
  expect(charts([sg, detail(zone(1), [])])).toBe(
    `<div class="zone-detail">${empty}<p class="empty-state">Lake · Storm Silver: This zone is not published for this place in the selected dataset.</p></div>`,
  );
});
