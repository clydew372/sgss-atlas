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

  test("opens one Headbutt divider row per group, in group order", () => {
    const markup = renderToStaticMarkup(
      <PageCharts
        groups={{ pageLevel: [swarmGroup], sections: [] }}
        page={page}
        datasets={[dataset("sacred_gold")]}
      />,
    );
    const dividers = [...markup.matchAll(/Headbutt<br\/><small>(Group [A-C])<\/small>/g)].map(
      ([, group]) => group,
    );

    expect(dividers).toEqual(["Group A", "Group B", "Group C"]);
    expect(markup.indexOf("Pineco")).toBeGreaterThan(markup.indexOf("<small>Group B</small>"));
    expect(markup.indexOf("Heracross")).toBeGreaterThan(markup.indexOf("<small>Group C</small>"));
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

    expect(markup.match(/class="encounter-chart"/g)).toHaveLength(1);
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

const groups: LocationPageGroups = {
  pageLevel: [],
  sections: [emptyFloor],
};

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

function splitTimeMarkup(times: readonly string[]): string {
  const detail: AreaDetail = {
    ...swarmDetail,
    encounters: {
      provenance: [],
      slots: times.map((time_of_day, slot) => ({
        ...swarmSlot,
        slot,
        method: "grass",
        time_of_day,
        rate_bp: 1000,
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
    const markup = splitTimeMarkup(["morning", "day", "night"]);

    expect(markup.match(/class="encounter-chart"/g)).toHaveLength(1);
    expect(markup.match(/class="rate-cell all-day-rate" colSpan="3"/g)).toHaveLength(1);
    expect(markup).toContain('aria-label="Morning, Day, Night: 10%"');
    expect(markup).toContain(">10%</td>");
  });

  test("keeps canonical cells and a missing-time zero", () => {
    const markup = splitTimeMarkup(["day", "night"]);

    expect(markup.match(/class="rate-cell (?:morning|day|night)-rate"/g)).toHaveLength(3);
    expect(markup).toMatch(
      /class="rate-cell morning-rate"[^>]*aria-label="Morning: 0%"[^>]*>0%<\/td>/,
    );
    expect(markup).toMatch(/class="rate-cell day-rate"[^>]*>10%<\/td>/);
    expect(markup).toMatch(/class="rate-cell night-rate"[^>]*>10%<\/td>/);
    expect(markup.indexOf("morning-heading")).toBeLessThan(markup.indexOf("day-heading"));
    expect(markup.indexOf("day-heading")).toBeLessThan(markup.indexOf("night-heading"));
  });
});
