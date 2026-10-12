import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import type { AreaDetail, DatasetIdentity, EncounterSlot, LocationSummary } from "./api";
import { hasEncounterSlots, hasHeadbuttEncounterSlots } from "./encounterSections";
import { PageCharts } from "./pageCharts";
import type { LocationPageGroups, SectionGroup, ZoneGroup } from "./locationPages";
const dataset = (hack: DatasetIdentity["game"]["hack"]): DatasetIdentity => ({
  id: hack,
  schema_version: "9.0.0",
  producer: { name: "test", version: "1" },
  game: { hack, hack_version: "1", rom_title: hack, game_code: "TEST" },
});

const page: LocationSummary = {
  page_id: 3039,
  revision_id: "1",
  canonical_title: "Bell Tower",
  permalink: "https://example.test/Bell_Tower",
  role: "location_article",
  coverage: { status: "verified" },
  area_ids: [],
  sections: [],
};

const swarmSlot: EncounterSlot = {
  slot: 0,
  method: "swarm",
  time_of_day: "morning",
  rate_bp: 4000,
  species: { id: 339, form: 0, name: "Whiscash", provenance: [] },
  min_level: 12,
  max_level: 14,
};

const soundSlot: EncounterSlot = {
  slot: 1,
  method: "meridian_sound",
  time_of_day: "all",
  rate_bp: 2000,
  species: { id: 58, form: 0, name: "Growlithe", provenance: [] },
  min_level: 12,
  max_level: 14,
};

const swarmDetail: AreaDetail = {
  area: {
    id: 7,
    rom_name: "Route 1",
    region: "johto",
    rom_map: { matrix_member: 1, event_member: 2 },
    location_identity: { status: "mapped", page_id: page.page_id, section_ids: [] },
    encounter_source: { status: "table", member: 7, inspection: { status: "complete" } },
    provenance: [],
  },
  encounters: { provenance: [], slots: [swarmSlot, soundSlot] },
  headbutt_encounters: {
    normal_tree_count: 2,
    special_tree_count: 1,
    special_tree_location: "The four trees on the hill by the sea.",
    provenance: [],
    groups: [
      {
        group: "a",
        slots: [
          {
            slot: 0,
            rate_bp: 5000,
            species: { id: 190, name: "Aipom", provenance: [] },
            min_level: 10,
            max_level: 12,
          },
        ],
      },
      {
        group: "b",
        slots: [
          {
            slot: 1,
            rate_bp: 1500,
            species: { id: 204, name: "Pineco", provenance: [] },
            min_level: 11,
            max_level: 11,
          },
        ],
      },
      {
        group: "c",
        slots: [
          {
            slot: 5,
            rate_bp: 500,
            species: { id: 214, name: "Heracross", provenance: [] },
            min_level: 15,
            max_level: 15,
          },
        ],
      },
    ],
  },
};

const swarmGroup: ZoneGroup = {
  key: "zone-7",
  entries: [{ dataset: dataset("sacred_gold"), detail: swarmDetail }],
};

describe("wild encounter chart categories", () => {
  test("renders the Swarm section before Special Pokémon", () => {
    const markup = renderToStaticMarkup(
      <PageCharts
        groups={{ pageLevel: [swarmGroup], sections: [] }}
        page={page}
        datasets={[dataset("sacred_gold"), dataset("storm_silver")]}
      />,
    );

    expect(markup.indexOf(">Swarm</th>")).toBeGreaterThanOrEqual(0);
    expect(markup.indexOf(">Special Pokémon</th>")).toBeGreaterThan(markup.indexOf(">Swarm</th>"));
    expect(markup).toContain("Whiscash");
    expect(markup).toContain("Ground");
    expect(markup).toContain("40%");
    expect(markup).toContain('class="rate-cell day-rate"');
    expect(markup).toContain("0%");
    expect(markup).not.toContain("absent-rate");
    expect(markup).not.toContain("No encounter data published");
    expect(markup).toContain("50%");
    expect(markup).toContain("10-12");
    expect(markup).not.toContain("headbutt-chart");
    expect(markup).toContain("Headbutt<br/><small>Group A</small>");
    expect(markup).toContain(">Headbutt</td>");
    expect(markup).toContain("Pokémon");
    expect(markup).toContain("Games");
    expect(markup).toContain("Location");
    expect(markup).toContain("Levels");
    expect(markup).toContain("Rate");
    expect(markup).toContain("Aipom");
    expect(markup).toContain("Heracross");
  });

  test("renders an unregistered prototype-like method without catalogue treatment", () => {
    const unknownDetail: AreaDetail = {
      ...swarmDetail,
      encounters: {
        provenance: [],
        slots: [{ ...swarmSlot, method: "__proto__" }],
      },
      headbutt_encounters: null,
    };
    const markup = renderToStaticMarkup(
      <PageCharts
        groups={{
          pageLevel: [
            {
              key: "unknown",
              entries: [{ dataset: dataset("sacred_gold"), detail: unknownDetail }],
            },
          ],
          sections: [],
        }}
        page={page}
        datasets={[dataset("sacred_gold")]}
      />,
    );

    expect(markup).toContain(">__proto__</th>");
    expect(markup).toContain(">__proto__</td>");
    expect(markup).not.toContain("Partial replacement slot shares");
  });

  test("renders Headbutt Group A and B labels but not the Group C label", () => {
    const markup = renderToStaticMarkup(
      <PageCharts
        groups={{ pageLevel: [swarmGroup], sections: [] }}
        page={page}
        datasets={[dataset("sacred_gold")]}
      />,
    );
    expect(markup).toContain("Headbutt<br/><small>Group A</small>");
    expect(markup).toContain("Headbutt<br/><small>Group B</small>");
    expect(markup).toContain("Headbutt<br/><small>The four trees on the hill by the sea.</small>");
    expect(markup).not.toContain("<small>Group C</small>");
    expect(markup.indexOf("Pineco")).toBeGreaterThan(markup.indexOf("<small>Group B</small>"));
    expect(markup.indexOf("Heracross")).toBeGreaterThan(markup.indexOf("The four trees"));
  });
  test("uses the Bulbapedia tree sprite for the area's region", () => {
    const render = (detail: AreaDetail): string =>
      renderToStaticMarkup(
        <PageCharts
          groups={{
            pageLevel: [{ key: "trees", entries: [{ dataset: dataset("sacred_gold"), detail }] }],
            sections: [],
          }}
          page={page}
          datasets={[dataset("sacred_gold")]}
        />,
      );

    expect(render(swarmDetail)).toContain("/encounter-icons/bulbagarden/headbutt_johto.png");
    expect(
      render({
        ...swarmDetail,
        area: { ...swarmDetail.area, region: "kanto" },
      }),
    ).toContain("/encounter-icons/bulbagarden/headbutt_kanto.png");
    expect(
      render({
        ...swarmDetail,
        area: { ...swarmDetail.area, region: "postgame" },
      }),
    ).not.toContain("/encounter-icons/bulbagarden/headbutt_");
  });

  test("merges a Headbutt row only when both hacks describe the same trees", () => {
    const groupC = (location: string | null): AreaDetail => ({
      ...swarmDetail,
      encounters: null,
      headbutt_encounters: {
        normal_tree_count: 0,
        special_tree_count: 1,
        special_tree_location: location,
        provenance: [],
        groups: [
          {
            group: "c",
            slots: [
              {
                slot: 0,
                rate_bp: 5000,
                species: { id: 102, name: "Exeggcute", provenance: [] },
                min_level: 18,
                max_level: 20,
              },
            ],
          },
        ],
      },
    });
    const render = (sacredGold: string | null, stormSilver: string | null): string =>
      renderToStaticMarkup(
        <PageCharts
          groups={{
            pageLevel: [
              {
                key: "zone-c",
                entries: [
                  { dataset: dataset("sacred_gold"), detail: groupC(sacredGold) },
                  { dataset: dataset("storm_silver"), detail: groupC(stormSilver) },
                ],
              },
            ],
            sections: [],
          }}
          page={page}
          datasets={[dataset("sacred_gold"), dataset("storm_silver")]}
        />,
      );

    const shared = render("The hill trees.", "The hill trees.");
    expect(shared.match(/Headbutt<br\/><small>The hill trees\.<\/small>/g)).toHaveLength(1);
    expect(shared.match(/Exeggcute<\/a>/g)).toHaveLength(1);

    const differing = render("The hill trees.", "The fence trees.");
    expect(differing.match(/Headbutt<br\/><small>/g)).toHaveLength(2);
    expect(differing).toContain("<small>The hill trees.</small>");
    expect(differing).toContain("<small>The fence trees.</small>");
    expect(differing.match(/Exeggcute<\/a>/g)).toHaveLength(2);

    const oneUndescribed = render("The hill trees.", null);
    expect(oneUndescribed.match(/<small>The hill trees\.<\/small>/g)).toHaveLength(1);
    expect(oneUndescribed.match(/Exeggcute<\/a>/g)).toHaveLength(2);
  });

  test("renders Headbutt-only members in the unified encounter table", () => {
    const headbuttOnlyDetail: AreaDetail = {
      ...swarmDetail,
      area: {
        ...swarmDetail.area,
        id: 8,
        rom_name: "Route 2",
        encounter_source: { status: "no_table", member: 255 },
      },
      encounters: null,
    };
    const headbuttOnlyGroup: ZoneGroup = {
      key: "zone-8",
      entries: [{ dataset: dataset("sacred_gold"), detail: headbuttOnlyDetail }],
    };
    const markup = renderToStaticMarkup(
      <PageCharts
        groups={{ pageLevel: [headbuttOnlyGroup], sections: [] }}
        page={page}
        datasets={[dataset("sacred_gold")]}
      />,
    );

    expect(markup).toContain("Headbutt<br/><small>Group A</small>");
    expect(markup).not.toContain("No standard wild encounter table");
    expect(markup).not.toContain("headbutt-chart");
  });

  test("keeps hack-specific Headbutt rows in the unified table", () => {
    const stormDetail: AreaDetail = {
      ...swarmDetail,
      headbutt_encounters: {
        normal_tree_count: 1,
        special_tree_count: 0,
        special_tree_location: null,
        provenance: [],
        groups: [
          {
            group: "a",
            slots: [
              {
                slot: 0,
                rate_bp: 2500,
                species: { id: 190, name: "Aipom", provenance: [] },
                min_level: 10,
                max_level: 12,
              },
            ],
          },
        ],
      },
    };
    const pairedGroup: ZoneGroup = {
      key: swarmGroup.key,
      entries: [...swarmGroup.entries, { dataset: dataset("storm_silver"), detail: stormDetail }],
    };
    const markup = renderToStaticMarkup(
      <PageCharts
        groups={{ pageLevel: [pairedGroup], sections: [] }}
        page={page}
        datasets={[dataset("sacred_gold"), dataset("storm_silver")]}
      />,
    );

    expect(markup.match(/class="encounter-chart"/g)).toHaveLength(1);
    expect(markup).toContain("Headbutt<br/><small>Group A</small>");
    expect(markup).toContain(">SG</td>");
    expect(markup).toContain(">SS</td>");
  });
});

const emptyFloor: SectionGroup = {
  key: "bell-tower-1f",
  section: {
    section_id: 1,
    heading_path: ["Bell Tower", "Layout", "Outside", "1F"],
    coverage: { status: "verified" },
    guide_scope: { status: "in_scope" },
    area_ids: [],
  },
  datasets: [dataset("sacred_gold")],
  members: [],
};
describe("section heading presentation", () => {
  test("omits Dragon's Den's lone room heading", () => {
    const sourceSection = floorSection("Main room", 8, swarmSlot);
    const section = {
      ...sourceSection,
      section: {
        ...sourceSection.section,
        heading_path: ["Dragon's Den", "In the games", "Main room"],
      },
    };
    const markup = renderToStaticMarkup(
      <PageCharts
        groups={{ pageLevel: [], sections: [section] }}
        page={{ ...page, page_id: 16590, canonical_title: "Dragon's Den", revision_id: "4587224" }}
        datasets={[dataset("sacred_gold")]}
      />,
    );

    expect(markup).not.toContain('<h3 class="encounter-table-heading">');
    expect(markup).not.toContain("In the games → Main room</h3>");
    expect(markup).toContain('aria-label="Dragon&#x27;s Den');
  });
  test("omits the Layout wrapper from section labels and missing-owner feedback", () => {
    const sourceSection = floorSection("Lower room", 21, swarmSlot);
    const section = {
      ...sourceSection,
      section: { ...sourceSection.section, heading_path: ["Bell Tower", "Layout", "Lower room"] },
    };
    const markup = renderToStaticMarkup(
      <PageCharts
        groups={{ pageLevel: [], sections: [section] }}
        page={page}
        datasets={[dataset("sacred_gold"), dataset("storm_silver")]}
      />,
    );

    expect(markup).toContain('aria-label="Bell Tower · Bell Tower → Lower room"');
    expect(markup).toContain(
      "Bell Tower → Lower room · Bell Tower → Lower room · Storm Silver: This section is not published in the selected dataset.",
    );
    expect(markup).not.toContain("Layout");
  });
});

const groups: LocationPageGroups = {
  pageLevel: [],
  sections: [emptyFloor],
};

function floorSection(floor: string, areaId: number, slot: EncounterSlot): SectionGroup {
  const detail: AreaDetail = {
    ...swarmDetail,
    area: {
      ...swarmDetail.area,
      id: areaId,
      rom_name: floor,
    },
    encounters: { provenance: [], slots: [slot] },
  };
  const member: ZoneGroup = {
    key: `zone-${areaId}`,
    entries: [{ dataset: dataset("sacred_gold"), detail }],
  };
  return {
    ...emptyFloor,
    key: `floor-${floor}`,
    section: {
      ...emptyFloor.section,
      section_id: areaId,
      heading_path: ["Bell Tower", floor],
      area_ids: [areaId],
    },
    members: [member],
  };
}

describe("separate floor encounter tables", () => {
  test("combines identical B1F–1F charts and separates a changed neighboring floor", () => {
    const changedFloorSlot: EncounterSlot = {
      ...swarmSlot,
      species: { ...swarmSlot.species, name: "Growlithe" },
      rate_bp: 2500,
    };
    const markup = renderToStaticMarkup(
      <PageCharts
        groups={{
          pageLevel: [],
          sections: [
            floorSection("B1F", 11, swarmSlot),
            floorSection("1F", 12, swarmSlot),
            floorSection("2F", 13, changedFloorSlot),
          ],
        }}
        page={page}
        datasets={[dataset("sacred_gold")]}
      />,
    );
    const tables = markup
      .split(/(?=<table class="encounter-chart")/)
      .filter((part) => part.startsWith('<table class="encounter-chart"'));
    const regions = [...markup.matchAll(/role="region" tabindex="0" aria-label="([^"]+)"/g)].map(
      ([, label]) => label,
    );

    expect(tables).toHaveLength(2);
    expect(regions).toEqual([
      "Bell Tower · B1F–1F wild Pokémon table; scroll horizontally",
      "Bell Tower · 2F wild Pokémon table; scroll horizontally",
    ]);
    const firstHeading = markup.indexOf('<h3 class="encounter-table-heading">B1F–1F</h3>');
    const secondHeading = markup.indexOf('<h3 class="encounter-table-heading">2F</h3>');
    const firstTable = markup.indexOf('<table class="encounter-chart"');
    const secondTable = markup.indexOf('<table class="encounter-chart"', firstTable + 1);

    expect(firstHeading).toBeGreaterThanOrEqual(0);
    expect(firstHeading).toBeLessThan(firstTable);
    expect(secondHeading).toBeGreaterThan(firstTable);
    expect(secondHeading).toBeLessThan(secondTable);
    expect(tables[0]).not.toContain(">B1F–1F</th>");
    expect(tables[0]).not.toContain('class="location-row"');
    expect(tables[0]).toContain('aria-label="Bell Tower · B1F–1F wild Pokémon"');
    expect(tables[0]).toContain("Aipom");
    expect(tables[0]).not.toContain("Growlithe");
    expect(tables[0]).toContain("Pokémon");
    expect(tables[0]).toContain("Rate");
    expect(tables[1]).toContain('aria-label="Bell Tower · 2F wild Pokémon"');
    expect(tables[1]).toContain("Growlithe");
    expect(tables[1]).not.toContain("Whiscash");
    expect(markup.match(/id="[^"]+-pokemon"/g) ?? []).toHaveLength(2);
  });
  test("replaces a source floor-range walking label with the table's own floor", () => {
    const grassSlot: EncounterSlot = { ...swarmSlot, method: "grass" };
    const markup = renderToStaticMarkup(
      <PageCharts
        groups={{ pageLevel: [], sections: [floorSection("5F", 15, grassSlot)] }}
        page={{ ...page, revision_id: "4513125" }}
        datasets={[dataset("sacred_gold")]}
      />,
    );
    expect(markup).toContain(">5F</td>");
    expect(markup).not.toContain("2F-10F");
  });
});

describe("empty encounter table sections", () => {
  test("renders no placeholder section when every member lacks a listed table", () => {
    const markup = renderToStaticMarkup(
      <PageCharts
        groups={groups}
        page={page}
        datasets={[dataset("sacred_gold"), dataset("storm_silver")]}
      />,
    );

    expect(markup).toBe("");
    expect(markup).not.toContain("No mapped encounter zones");
    expect(markup).not.toContain("This section is not published");
  });

  test("omits a room when its members have no published encounter table", () => {
    const noTableDetail: AreaDetail = {
      ...swarmDetail,
      area: {
        ...swarmDetail.area,
        encounter_source: { status: "no_table", member: 255 },
      },
      encounters: null,
      headbutt_encounters: null,
    };
    const markup = renderToStaticMarkup(
      <PageCharts
        groups={{
          pageLevel: [],
          sections: [
            {
              ...emptyFloor,
              members: [
                {
                  key: "zone-7",
                  entries: [{ dataset: dataset("sacred_gold"), detail: noTableDetail }],
                },
              ],
            },
          ],
        }}
        page={page}
        datasets={[dataset("sacred_gold"), dataset("storm_silver")]}
      />,
    );

    expect(markup).toBe("");
    expect(markup).not.toContain("No standard wild encounter table");
    expect(markup).not.toContain("1F");
  });

  test("Headbutt slot presence controls the fallback table independently of table data", () => {
    const noTableDetail: AreaDetail = {
      ...swarmDetail,
      area: {
        ...swarmDetail.area,
        encounter_source: { status: "no_table", member: 255 },
      },
      encounters: null,
    };
    const emptyHeadbutt = {
      normal_tree_count: 2,
      special_tree_count: 1,
      special_tree_location: null,
      provenance: [],
      groups: [],
    };
    const details: readonly [string, AreaDetail, boolean][] = [
      ["null Headbutt data", { ...noTableDetail, headbutt_encounters: null }, false],
      [
        "no Headbutt groups",
        {
          ...noTableDetail,
          headbutt_encounters: { ...emptyHeadbutt, groups: [] },
        },
        false,
      ],
      [
        "empty Headbutt group",
        {
          ...noTableDetail,
          headbutt_encounters: {
            ...emptyHeadbutt,
            groups: [{ group: "a", slots: [] }],
          },
        },
        false,
      ],
      [
        "zero-rate Headbutt slot",
        {
          ...noTableDetail,
          headbutt_encounters: {
            ...emptyHeadbutt,
            groups: [
              {
                group: "a",
                slots: [
                  {
                    slot: 0,
                    rate_bp: 0,
                    species: { id: 190, name: "Aipom", provenance: [] },
                    min_level: 10,
                    max_level: 12,
                  },
                ],
              },
            ],
          },
        },
        true,
      ],
    ];

    for (const [name, detail, hasSlot] of details) {
      const group: ZoneGroup = {
        key: "zone-no-table",
        entries: [{ dataset: dataset("sacred_gold"), detail }],
      };
      const markup = renderToStaticMarkup(
        <PageCharts
          groups={{ pageLevel: [group], sections: [] }}
          page={page}
          datasets={[dataset("sacred_gold")]}
        />,
      );

      if (!hasSlot) {
        expect(markup, name).toBe("");
      } else {
        expect(markup.match(/class="encounter-chart"/g), name).toHaveLength(1);
        expect(markup, name).toContain("Group A");
        expect(markup, name).toContain("Aipom");
        expect(markup, name).toContain("0%");
      }
    }
  });

  test("ordinary slots do not imply Headbutt slots", () => {
    const ordinaryOnly: AreaDetail = { ...swarmDetail, headbutt_encounters: null };

    expect(hasHeadbuttEncounterSlots(ordinaryOnly)).toBe(false);
    expect(hasEncounterSlots(ordinaryOnly)).toBe(true);
  });
});

function rateMarkup(
  cells: readonly { readonly time: string; readonly rateBp: number }[],
  method = "grass",
): string {
  const detail: AreaDetail = {
    ...swarmDetail,
    encounters: {
      provenance: [],
      slots: cells.map(({ time: time_of_day, rateBp: rate_bp }, slot) => ({
        ...swarmSlot,
        slot,
        method,
        time_of_day,
        rate_bp,
      })),
    },
    headbutt_encounters: null,
  };
  const group: ZoneGroup = {
    key: "zone-split-time",
    entries: [{ dataset: dataset("sacred_gold"), detail }],
  };

  return renderToStaticMarkup(
    <PageCharts
      groups={{ pageLevel: [group], sections: [] }}
      page={page}
      datasets={[dataset("sacred_gold")]}
    />,
  );
}

describe("split-time rate rendering", () => {
  test("collapses three equal present rates into one shared cell", () => {
    const markup = rateMarkup([
      { time: "morning", rateBp: 1000 },
      { time: "day", rateBp: 1000 },
      { time: "night", rateBp: 1000 },
    ]);

    expect(markup.match(/class="encounter-chart"/g)).toHaveLength(1);
    expect(markup.match(/class="rate-cell all-day-rate" colSpan="3"/g)).toHaveLength(1);
    expect(markup).toContain('aria-label="Morning, Day, Night: 10%"');
    expect(markup).toContain(">10%</td>");
  });

  test("preserves zero as a present equal split rate", () => {
    const markup = rateMarkup([
      { time: "morning", rateBp: 0 },
      { time: "day", rateBp: 0 },
      { time: "night", rateBp: 0 },
    ]);

    expect(markup).toContain('aria-label="Morning, Day, Night: 0%"');
    expect(markup).toMatch(/class="rate-cell all-day-rate" colSpan="3"[^>]*>0%<\/td>/);
  });

  test("keeps unequal split shares in canonical cells", () => {
    const markup = rateMarkup([
      { time: "morning", rateBp: 1000 },
      { time: "day", rateBp: 2000 },
      { time: "night", rateBp: 1000 },
    ]);

    expect(markup).toMatch(/class="rate-cell morning-rate"[^>]*>10%<\/td>/);
    expect(markup).toMatch(/class="rate-cell day-rate"[^>]*>20%<\/td>/);
    expect(markup).toMatch(/class="rate-cell night-rate"[^>]*>10%<\/td>/);
    expect(markup.indexOf("morning-heading")).toBeLessThan(markup.indexOf("day-heading"));
    expect(markup.indexOf("day-heading")).toBeLessThan(markup.indexOf("night-heading"));
  });

  test.each(["morning", "day", "night"])("keeps missing %s as an explicit zero cell", (missing) => {
    const markup = rateMarkup(
      (["morning", "day", "night"] as const)
        .filter((time) => time !== missing)
        .map((time) => ({ time, rateBp: 1000 })),
    );
    const label = missing.charAt(0).toUpperCase() + missing.slice(1);

    expect(markup.match(/class="rate-cell (?:morning|day|night)-rate"/g)).toHaveLength(3);
    const missingCell = markup.match(
      new RegExp(
        `<td class="rate-cell ${missing}-rate"[^>]*aria-label="${label}: 0%"[^>]*>0%</td>`,
      ),
    );
    expect(missingCell).not.toBeNull();
    const referenced = [...markup.matchAll(/\sheaders="([^"]+)"/g)].flatMap(
      ([, value]) => value?.split(/\s+/) ?? [],
    );
    const ids = new Set([...markup.matchAll(/\sid="([^"]+)"/g)].map(([, id]) => id));
    expect(referenced.every((id) => ids.has(id))).toBe(true);
  });
  test("preserves all-day and unknown-time rate cells", () => {
    const allDay = rateMarkup([{ time: "all", rateBp: 1000 }]);
    const unknown = rateMarkup([{ time: "dusk", rateBp: 1000 }]);

    expect(allDay).toMatch(/class="rate-cell all-day-rate"[^>]*>10%<\/td>/);
    expect(unknown).toMatch(/class="rate-cell unknown-time-rate"[^>]*>Dusk: 10%<\/td>/);
  });

  test("retains overlay titles only on present split cells", () => {
    const markup = rateMarkup(
      [
        { time: "morning", rateBp: 1000 },
        { time: "day", rateBp: 2000 },
      ],
      "meridian_sound",
    );
    const cells = [
      ...markup.matchAll(/<td class="rate-cell (?:morning|day|night)-rate"[^>]*>/g),
    ].map(([cell]) => cell);

    expect(cells).toHaveLength(3);
    expect(cells[0]).toContain("Partial replacement slot shares");
    expect(cells[1]).toContain("Partial replacement slot shares");
    expect(cells[2]).not.toContain("title=");
  });
});

describe("encounter table header associations", () => {
  test("single-room table keeps row rates linked to table headers", () => {
    const section = { ...emptyFloor.section, area_ids: [7] };
    const detail: AreaDetail = {
      ...swarmDetail,
      area: {
        ...swarmDetail.area,
        location_identity: { status: "mapped", page_id: page.page_id, section_ids: [1] },
      },
      encounters: {
        provenance: [],
        slots: [
          { ...soundSlot, time_of_day: "morning", rate_bp: 1000 },
          { ...soundSlot, slot: 2, time_of_day: "day", rate_bp: 2000 },
          { ...soundSlot, slot: 3, time_of_day: "night", rate_bp: 1000 },
        ],
      },
      headbutt_encounters: null,
    };
    const member: ZoneGroup = {
      key: "mapped-zone",
      entries: [{ dataset: dataset("sacred_gold"), detail }],
    };
    const floor: SectionGroup = { ...emptyFloor, section, members: [member] };
    const markup = renderToStaticMarkup(
      <PageCharts
        groups={{ pageLevel: [], sections: [floor] }}
        page={{ ...page, area_ids: [7], sections: [section] }}
        datasets={[dataset("sacred_gold")]}
      />,
    );
    const ids = new Set([...markup.matchAll(/\sid="([^"]+)"/g)].map(([, id]) => id));
    const referenced = [...markup.matchAll(/\sheaders="([^"]+)"/g)].flatMap(
      ([, value]) => value?.split(/\s+/) ?? [],
    );
    const rate = [...markup.matchAll(/<td class="rate-cell (?:morning|day|night)-rate"[^>]*>/g)]
      .map(([cell]) => cell)
      .find((cell) => cell.includes("Partial replacement slot shares"));
    expect(rate).toBeDefined();
    expect(referenced.every((id) => ids.has(id))).toBe(true);

    const rateHeaders = rate?.match(/\sheaders="([^"]+)"/)?.[1]?.split(/\s+/) ?? [];
    const rowId = markup.match(/<th id="([^"]+)"[^>]*class="pokemon-cell"/)?.[1];
    const rateColumnId = markup.match(/<th id="([^"]+)"[^>]*>Rate<\/th>/)?.[1];
    const timeId = markup.match(/<th id="([^"]+)"[^>]*class="time-heading morning-heading"/)?.[1];
    const methodId = markup.match(/<tr class="method-row"[^>]*>[\s\S]*?<th id="([^"]+)"/)?.[1];
    const hasRedundantLocationHeading = markup.includes(
      '<h3 class="encounter-table-heading">1F</h3>',
    );
    if (
      rowId === undefined ||
      rateColumnId === undefined ||
      timeId === undefined ||
      methodId === undefined
    ) {
      throw new Error("The rendered table omitted a required column or method header");
    }
    expect(hasRedundantLocationHeading).toBe(false);
    expect(markup).not.toContain('class="location-row"');
    expect(rateHeaders).toContain(rowId);
    expect(rateHeaders).toContain(rateColumnId);
    expect(rateHeaders).toContain(timeId);
    expect(rateHeaders).toContain(methodId);
  });
});

describe("selected encounter time", () => {
  function markupFor(
    entries: ZoneGroup["entries"],
    timeView: "morning" | "day" | "night" | "compare",
  ): string {
    return renderToStaticMarkup(
      <PageCharts
        groups={{ pageLevel: [{ key: "selected-time", entries }], sections: [] }}
        page={page}
        datasets={entries.map(({ dataset: owner }) => owner)}
        timeView={timeView}
      />,
    );
  }

  function detailWith(slots: readonly EncounterSlot[]): AreaDetail {
    return {
      ...swarmDetail,
      encounters: { provenance: [], slots },
      headbutt_encounters: null,
    };
  }

  test("pairs equal selected facts despite differences in another period", () => {
    const day = { ...swarmSlot, method: "grass", time_of_day: "day", rate_bp: 2000 };
    const night = { ...day, slot: 1, time_of_day: "night", min_level: 25, max_level: 25 };
    const entries = [
      { dataset: dataset("sacred_gold"), detail: detailWith([day, night]) },
      { dataset: dataset("storm_silver"), detail: detailWith([day, { ...night, rate_bp: 3000 }]) },
    ];
    const selected = markupFor(entries, "day");
    const comparison = markupFor(entries, "compare");
    expect(selected.match(/class="pokemon-cell"/g)).toHaveLength(1);
    expect(selected).toContain('class="game-cell sacred_gold"');
    expect(selected).toContain('class="game-cell storm_silver"');
    expect(selected).toMatch(/class="levels-cell"[^>]*>12-14<\/td>/);
    expect(selected).toMatch(/class="rate-cell day-rate"[^>]*>20%<\/td>/);
    expect(selected).not.toContain(">25</td>");
    expect(comparison.match(/class="pokemon-cell"/g)).toHaveLength(3);
    const selectedNight = markupFor(entries, "night");
    expect(selectedNight.match(/class="pokemon-cell"/g)).toHaveLength(2);
    expect(selectedNight).toMatch(/class="levels-cell"[^>]*>25<\/td>/);
    expect(selectedNight).toMatch(/class="rate-cell night-rate"[^>]*>30%<\/td>/);
  });

  test("excludes absent periods but keeps zero, all-day, unknown and Headbutt facts", () => {
    const detail: AreaDetail = {
      ...swarmDetail,
      encounters: {
        provenance: [],
        slots: [
          swarmSlot,
          { ...soundSlot, time_of_day: "day", rate_bp: 0 },
          { ...soundSlot, slot: 2, species: { ...soundSlot.species, id: 60, name: "Poliwag" } },
          {
            ...soundSlot,
            slot: 3,
            time_of_day: "dusk",
            species: { ...soundSlot.species, id: 61, name: "Poliwhirl" },
          },
        ],
      },
    };
    const markup = markupFor([{ dataset: dataset("sacred_gold"), detail }], "day");
    expect(markup).not.toContain("Whiscash");
    expect(markup).toContain("Growlithe");
    expect(markup).toMatch(/class="rate-cell day-rate"[^>]*>0%<\/td>/);
    expect(markup).toContain("Poliwag");
    expect(markup).toMatch(/class="rate-cell all-day-rate"[^>]*>20%<br\/><small>All day<\/small>/);
    expect(markup).toContain("Poliwhirl");
    expect(markup).toMatch(/class="rate-cell unknown-time-rate"[^>]*>Dusk: 20%<\/td>/);
    expect(markup).toContain("Aipom");
    expect(markup).toMatch(/class="rate-cell all-day-rate"[^>]*>50%<br\/><small>All day<\/small>/);
    const ids = new Set([...markup.matchAll(/\sid="([^"]+)"/g)].map(([, id]) => id));
    const referenced = [...markup.matchAll(/\sheaders="([^"]+)"/g)].flatMap(
      ([, value]) => value?.split(/\s+/) ?? [],
    );
    expect(referenced.every((id) => ids.has(id))).toBe(true);
  });

  test("reports a filtered-empty view without inventing zero-rate species rows", () => {
    const entries = [{ dataset: dataset("sacred_gold"), detail: detailWith([swarmSlot]) }];
    const markup = markupFor(entries, "night");
    expect(markup).not.toContain("Whiscash");
    expect(markup).not.toContain('class="pokemon-cell"');
    expect(markup).toContain("No encounter rows published for Night.");
    expect(markupFor(entries, "morning")).toMatch(/class="rate-cell morning-rate"[^>]*>40%<\/td>/);
  });
});
