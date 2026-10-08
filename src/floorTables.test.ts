import { describe, expect, test } from "bun:test";
import type { AreaDetail, DatasetIdentity, EncounterSlot, LocationSummary } from "./api";
import type { SectionGroup, ZoneGroup } from "./locationPages";
import { groupFloorTables, type FloorTableGroup } from "./floorTables";
import { buildCombinedEncounterCharts } from "./encounterCharts";
import { sourceChartSlot } from "./encounterCharts";

function fixtureEntry(group: SectionGroup): ZoneGroup["entries"][number] {
  const entry = group.members[0]?.entries[0];
  if (entry === undefined) throw new Error("Missing test fixture entry");
  return entry;
}

const page: Pick<LocationSummary, "page_id" | "revision_id"> = {
  page_id: 900001,
  revision_id: "1",
};

function dataset(hack: DatasetIdentity["game"]["hack"] = "sacred_gold"): DatasetIdentity {
  return {
    id: hack,
    schema_version: "9.0.0",
    producer: { name: "test", version: "1" },
    game: { hack, hack_version: "1", rom_title: hack, game_code: "TEST" },
  };
}

function slot(overrides: Partial<EncounterSlot> = {}): EncounterSlot {
  return {
    slot: 0,
    method: "grass",
    time_of_day: "morning",
    rate_bp: 1000,
    species: { id: 25, form: 0, name: "Pikachu", provenance: [] },
    min_level: 5,
    max_level: 5,
    ...overrides,
  };
}

function section(
  floor: string,
  slots: readonly EncounterSlot[] = [slot()],
  options: { path?: readonly string[]; guideScope?: SectionGroup["section"]["guide_scope"] } = {},
): SectionGroup {
  const owner = dataset();
  const areaId = Number(floor.replace(/\D/g, "")) + 1;
  const areaDetail: AreaDetail = {
    area: {
      id: areaId,
      rom_name: floor,
      region: "johto",
      rom_map: { matrix_member: 1, event_member: 2 },
      location_identity: { status: "mapped", page_id: page.page_id, section_ids: [areaId] },
      encounter_source: { status: "table", member: areaId, inspection: { status: "complete" } },
      provenance: [],
    },
    encounters: { provenance: [], slots },
    headbutt_encounters: null,
  };
  const member: ZoneGroup = {
    key: `zone-${floor}`,
    entries: [{ dataset: owner, detail: areaDetail }],
  };
  const headingPath = options.path ?? ["Bell Tower", floor];
  return {
    key: `section-${floor}`,
    section: {
      section_id: areaId,
      heading_path: headingPath,
      coverage: { status: "verified" },
      guide_scope: options.guideScope ?? {
        status: "unresolved",
        reason: "No exact guide occurrence.",
      },
      area_ids: [areaId],
    },
    datasets: [owner],
    members: [member],
  };
}

const labels = (groups: readonly FloorTableGroup[]): readonly (string | null)[] =>
  groups.map(({ floorLabel }) => floorLabel);

describe("floor encounter table presentation groups", () => {
  test("combines equal charts across differing hierarchy wrappers, without pooling areas", () => {
    const lower = section("2F", [slot()], { path: ["Bell Tower", "Outside", "2F"] });
    const upper = section("3F", [slot()], { path: ["Bell Tower", "Inside", "3F"] });
    const groups = groupFloorTables([lower, upper], page);

    expect(groups).toHaveLength(1);
    expect(groups[0]).toMatchObject({ floorLabel: "2F–3F", heading: "2F–3F" });
    expect(groups[0]?.sections.flatMap(({ section }) => section.area_ids)).toEqual([3, 4]);
    const charts = buildCombinedEncounterCharts(
      (groups[0]?.members[0]?.entries ?? []).map(({ dataset, detail }) => ({
        hack: dataset.game.hack,
        slots: (detail.encounters?.slots ?? []).map(sourceChartSlot),
      })),
    );
    expect(charts[0]?.rows[0]?.cells["morning"]?.rateBp).toBe(1000);
  });

  test("Group C notes and tree regions remain part of visible floor equality", () => {
    const withGroupC = (floor: string, note: string, region: "johto" | "kanto"): SectionGroup => {
      const group = section(floor);
      const member = group.members[0];
      if (member === undefined) throw new Error("Missing floor member fixture");
      const entry = member.entries[0];
      if (entry === undefined) throw new Error("Missing floor detail fixture");
      return {
        ...group,
        members: [
          {
            ...member,
            entries: [
              {
                ...entry,
                detail: {
                  ...entry.detail,
                  area: { ...entry.detail.area, region },
                  headbutt_encounters: {
                    normal_tree_count: 0,
                    special_tree_count: 1,
                    special_tree_location: note,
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
                },
              },
            ],
          },
        ],
      };
    };
    const lower = withGroupC("2F", "The hill trees.", "johto");
    const upper = withGroupC("3F", "The hill trees.", "johto");

    expect(labels(groupFloorTables([lower, upper], page))).toEqual(["2F–3F"]);
    expect(
      labels(groupFloorTables([lower, withGroupC("3F", "The fountain trees.", "johto")], page)),
    ).toEqual(["2F", "3F"]);
    expect(
      labels(groupFloorTables([lower, withGroupC("3F", "The hill trees.", "kanto")], page)),
    ).toEqual(["2F", "3F"]);
  });

  test("combines B1F with 1F at the basement-to-ground boundary", () => {
    expect(labels(groupFloorTables([section("B1F"), section("1F")], page))).toEqual(["B1F–1F"]);
  });
  test("a section leaf that starts with a floor is headed by that floor", () => {
    const groups = groupFloorTables(
      [
        section("1F before rival battle", [slot()], {
          path: ["Burned Tower", "Layout", "1F before rival battle"],
        }),
      ],
      page,
    );
    expect(groups.map(({ heading, floorLabel }) => [heading, floorLabel])).toEqual([["1F", null]]);
  });

  test("does not bridge missing floor numbers or claim a wider range", () => {
    const groups = groupFloorTables([section("2F"), section("4F")], page);
    expect(labels(groups)).toEqual(["2F", "4F"]);
  });

  test("a different middle table splits equal outer floors into actual contiguous ranges", () => {
    const groups = groupFloorTables(
      [section("2F"), section("3F", [slot({ rate_bp: 1200 })]), section("4F")],
      page,
    );
    expect(labels(groups)).toEqual(["2F", "3F", "4F"]);
    expect(groups.map(({ sections }) => sections.length)).toEqual([1, 1, 1]);
  });

  test("identical charts keep floor groups separate when article table formats differ", () => {
    const mtSilver = { page_id: 295251, revision_id: "4554313" };
    const groups = groupFloorTables(
      [
        section("1F", [slot()], { path: ["Layout", "1F"] }),
        section("2F", [slot()], { path: ["Layout", "2F"] }),
      ],
      mtSilver,
    );
    expect(labels(groups)).toEqual(["1F", "2F"]);
    expect(groups[0]?.format.divs).not.toEqual(groups[1]?.format.divs);
  });

  test("each display fact participates in equality, including time, levels, forms and methods", () => {
    const base = slot();
    const variants = [
      slot({ rate_bp: 1001 }),
      slot({ time_of_day: "day" }),
      slot({ min_level: 6 }),
      slot({ species: { ...base.species, form: 1 } }),
      slot({ method: "cave" }),
    ];
    for (const variant of variants) {
      const groups = groupFloorTables([section("2F"), section("3F", [variant])], page);
      expect(labels(groups)).toEqual(["2F", "3F"]);
    }

    const towerWalkingAndSound = [
      slot({ method: "cave" }),
      slot({ method: "meridian_sound" }),
      slot({
        method: "swarm",
        species: { id: 20, form: 0, name: "Raticate", provenance: [] },
        min_level: 42,
        max_level: 43,
      }),
    ];
    const towerSixthFloor = [
      ...towerWalkingAndSound.slice(0, 2),
      slot({
        method: "swarm",
        species: { id: 19, form: 0, name: "Rattata", provenance: [] },
        min_level: 42,
        max_level: 43,
      }),
    ];
    expect(
      labels(
        groupFloorTables(
          [section("5F", towerWalkingAndSound), section("6F", towerSixthFloor)],
          page,
        ),
      ),
    ).toEqual(["5F", "6F"]);

    const anotherHack: ZoneGroup = {
      key: "storm-silver-zone",
      entries: [
        {
          dataset: dataset("storm_silver"),
          detail: {
            ...fixtureEntry(section("3F")).detail,
            area: {
              ...fixtureEntry(section("3F")).detail.area,
              encounter_source: { status: "table", member: 3, inspection: { status: "complete" } },
            },
          },
        },
      ],
    };
    const noSecondHack = section("2F");
    const withSecondHack = { ...section("3F"), members: [anotherHack] };
    expect(labels(groupFloorTables([noSecondHack, withSecondHack], page))).toEqual(["2F", "3F"]);
    const headbuttBase = section("B1F");
    const headbuttNext = section("1F");
    const headbuttNextMember = headbuttNext.members[0];
    const headbuttNextEntry = headbuttNextMember?.entries[0];
    if (headbuttNextMember === undefined || headbuttNextEntry === undefined) {
      throw new Error("Missing Headbutt fixture entry");
    }
    const headbuttChanged: SectionGroup = {
      ...headbuttNext,
      members: [
        {
          ...headbuttNextMember,
          entries: [
            {
              ...headbuttNextEntry,
              detail: {
                ...headbuttNextEntry.detail,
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
                          rate_bp: 1000,
                          species: { id: 190, name: "Aipom", provenance: [] },
                          min_level: 4,
                          max_level: 4,
                        },
                      ],
                    },
                  ],
                },
              },
            },
          ],
        },
      ],
    };
    expect(labels(groupFloorTables([headbuttBase, headbuttChanged], page))).toEqual(["B1F", "1F"]);
  });

  test("empty, uninspected and non-floor sections cannot collapse despite identical rows", () => {
    expect(labels(groupFloorTables([section("2F", []), section("3F", [])], page))).toEqual([
      "2F",
      "3F",
    ]);
    const unresolved = ["2F", "3F"].map((floor): SectionGroup => {
      const source = section(floor);
      const entry = fixtureEntry(source);
      return {
        ...source,
        members: [
          {
            key: floor,
            entries: [
              {
                ...entry,
                detail: {
                  ...entry.detail,
                  area: {
                    ...entry.detail.area,
                    encounter_source: {
                      status: "table",
                      member: 3,
                      inspection: { status: "unresolved", reason: "Inspection pending" },
                    },
                  },
                },
              },
            ],
          },
        ],
      };
    });
    expect(labels(groupFloorTables(unresolved, page))).toEqual(["2F", "3F"]);
    const rooms = ["Lower room", "Upper room"].map((room) =>
      section(room, [slot()], { path: ["Bell Tower", room] }),
    );
    expect(groupFloorTables(rooms, page).map(({ heading }) => heading)).toEqual([
      "Bell Tower → Lower room",
      "Bell Tower → Upper room",
    ]);
  });

  test("absent source table and a present zero-rate slot stay separate", () => {
    const absent = section("2F");
    const absentMember = absent.members[0];
    if (absentMember === undefined) throw new Error("Missing test fixture member");
    const absentEntry = fixtureEntry(absent);
    const absentDetail = absentEntry.detail;
    const noTable: AreaDetail = {
      ...absentDetail,
      area: { ...absentDetail.area, encounter_source: { status: "no_table", member: 255 } },
      encounters: null,
    };
    const sectionWithoutTable = {
      ...absent,
      members: [
        {
          ...absentMember,
          entries: [{ ...absentEntry, detail: noTable }],
        },
      ],
    };
    const zeroRate = section("3F", [slot({ rate_bp: 0 })]);
    const groups = groupFloorTables([sectionWithoutTable, zeroRate], page);
    expect(labels(groups)).toEqual(["2F", "3F"]);
  });
});
