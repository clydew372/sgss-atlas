import { describe, expect, test } from "bun:test";
import type { AreaDetail, DatasetIdentity } from "./api";
import { memberFeedback, pageEncounterSections } from "./encounterSections";
import {
  detail,
  headbutt,
  page,
  sectionGroup,
  sg,
  slot,
  ss,
  zone,
  zoneGroup,
} from "./fixtures.test";
import type { LocationPageGroups, SectionGroup } from "./locationPages";

const bell = page({ canonical_title: "Bell Tower" });
const floor = (leaf: string, ...members: readonly AreaDetail[]) =>
  sectionGroup(["Bell Tower", leaf], ...members);
const headed = (heading: string | undefined) => (heading === undefined ? {} : { heading });
const tables = (
  groups: Partial<LocationPageGroups>,
  datasets: readonly DatasetIdentity[] = [sg],
  withFeedback = false,
) =>
  pageEncounterSections({ pageLevel: [], sections: [], ...groups }, bell, datasets).map(
    ({ label, heading, sections }) => ({
      label,
      ...headed(heading),
      sections: sections.map((member) => ({
        label: member.label,
        ...headed(member.heading),
        ...(withFeedback ? { feedback: member.feedback } : {}),
      })),
    }),
  );

describe("page encounter tables", () => {
  test("page-level members come first, then one headed table per floor or merged floor range", () => {
    const floors: SectionGroup[] = [
      floor("B1F", detail(zone(11))),
      floor("1F", detail(zone(12))),
      floor("2F", detail(zone(13), [slot({ rate_bp: 2500 })])),
    ];
    expect(
      tables({ pageLevel: [zoneGroup("zone-7", [sg, detail(zone(7))])], sections: floors }),
    ).toEqual([
      { label: "Bell Tower", sections: [{ label: "Bell Tower · Zone 7" }] },
      {
        label: "Bell Tower · B1F–1F",
        heading: "B1F–1F",
        sections: [{ label: "Bell Tower · Bell Tower → B1F | Bell Tower → 1F · Zones 11, 12" }],
      },
      {
        label: "Bell Tower · 2F",
        heading: "2F",
        sections: [{ label: "Bell Tower · Bell Tower → 2F · Zone 13" }],
      },
    ]);
  });

  test("a lone member names no zone; a lone table has no heading", () => {
    const den = sectionGroup(["Dragon's Den", "In the games", "Main room"], detail(zone(8)));
    expect(tables({ sections: [den] })).toEqual([
      {
        label: "Bell Tower · Dragon's Den → In the games → Main room",
        sections: [{ label: "Bell Tower · Dragon's Den → In the games → Main room" }],
      },
    ]);
  });

  test("a room's members get zone headings; only the first reports a hack missing the section", () => {
    const room = sectionGroup(
      ["Bell Tower", "Layout", "Lower room"],
      detail(zone(21)),
      detail(zone(22)),
    );
    const path = "Bell Tower → Lower room";
    const missing = (id: number) =>
      `Bell Tower · ${path} · Zone ${id} · Storm Silver: This zone is not published for this place in the selected dataset.`;
    expect(tables({ sections: [room] }, [sg, ss], true)).toEqual([
      {
        label: `Bell Tower · ${path}`,
        sections: [
          {
            label: `Bell Tower · ${path} · Zone 21`,
            heading: "Zones 21",
            feedback: [
              `${path} · ${path} · Storm Silver: This section is not published in the selected dataset.`,
              missing(21),
            ],
          },
          { label: `Bell Tower · ${path} · Zone 22`, heading: "Zones 22", feedback: [missing(22)] },
        ],
      },
    ]);
  });

  test("members and tables with nothing to show are omitted", () => {
    const noTable = zone(1, { encounter_source: { status: "no_table" } });
    const bare = detail(noTable, null);
    const emptyTrees = {
      ...bare,
      headbutt_encounters: {
        special_tree_location: null,
        groups: [{ group: "a" as const, slots: [] }],
      },
    };
    const zeroTrees = detail(noTable, null, headbutt(null, ["a", "Aipom", 0]));
    expect(
      tables({
        pageLevel: [
          zoneGroup("bare", [sg, bare]),
          zoneGroup("no-groups", [sg, { ...bare, headbutt_encounters: headbutt(null) }]),
        ],
        sections: [
          floor("1F", bare),
          floor("2F", emptyTrees),
          floor("3F", zeroTrees),
          floor("4F", bare, detail(zone(2))),
        ],
      }),
    ).toEqual([
      {
        label: "Bell Tower · 3F",
        heading: "3F",
        sections: [{ label: "Bell Tower · Bell Tower → 3F · Zone 1" }],
      },
      {
        label: "Bell Tower · 4F",
        heading: "4F",
        sections: [{ label: "Bell Tower · Bell Tower → 4F · Zone 2", heading: "Zones 2" }],
      },
    ]);
  });
});

describe("member feedback", () => {
  const unresolved = { status: "unresolved", reason: "pending" } as const;
  const states: readonly [string, AreaDetail, string | null][] = [
    ["a complete table", detail(zone(1)), null],
    ["no table", detail(zone(1, { encounter_source: { status: "no_table" } }), null), null],
    [
      "an unresolved source",
      detail(zone(1, { encounter_source: unresolved })),
      "Wild encounter source unresolved.",
    ],
    [
      "an uninspected table",
      detail(zone(1, { encounter_source: { status: "table", inspection: unresolved } })),
      "Encounter table inspection unresolved.",
    ],
    ["an unpublished table", detail(zone(1), null), "No encounter data published for this table."],
    ["an empty table", detail(zone(1), []), "Published encounter table is empty."],
  ];
  test.each(states)("%s", (_, member, message) => {
    const group = zoneGroup("z", [sg, member], [ss, detail(zone(1))]);
    expect(memberFeedback(group, "Route 1", [sg, ss])).toEqual(
      message === null ? [] : [`Route 1 · Sacred Gold: ${message}`],
    );
  });

  test("a hack without the zone, or without a dataset, is named", () => {
    const group = zoneGroup("z", [ss, detail(zone(1))]);
    expect(memberFeedback(group, "Route 1", [sg, ss])).toEqual([
      "Route 1 · Sacred Gold: This zone is not published for this place in the selected dataset.",
    ]);
    expect(memberFeedback(group, "Route 1", [ss])).toEqual([
      "Route 1 · Sacred Gold: No published dataset is available.",
    ]);
  });
});
