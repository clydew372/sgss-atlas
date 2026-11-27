import { describe, expect, test } from "bun:test";
import type { DatasetIdentity, LocationAreaSummary, LocationIndex, LocationSummary } from "./api";
import { dataset, detail, headbutt, page, section, sg, slot, ss, zone } from "./fixtures.test";
import {
  buildLocationChoices,
  buildRegionTargets,
  groupLocationDetails,
  type LocationChoice,
  type ZoneGroup,
} from "./locationPages";

const sg2 = dataset("sacred_gold", "sg-second");
const unmapped = { status: "unresolved", reason: "no mapping" } as const;
const mapped = (page_id: number, ...section_ids: number[]) =>
  ({ status: "mapped", page_id, section_ids }) as const;
const indexes = (...lists: readonly [DatasetIdentity, LocationIndex][]) =>
  lists.map(([owner, index]) => ({ dataset: owner, index }));
const index = (pages: readonly LocationSummary[], areas: readonly LocationAreaSummary[]) => ({
  pages,
  areas,
});
const owners = ({ datasets }: { readonly datasets: readonly DatasetIdentity[] }) =>
  datasets.map(({ id }) => id).join("+");
const summary = (choices: readonly LocationChoice[]) =>
  choices.map((choice) =>
    choice.kind === "page"
      ? [choice.kind, choice.page.canonical_title, choice.page.revision_id, owners(choice)]
      : [choice.kind, choice.area.rom_name, choice.area.rom_map.matrix_member, owners(choice)],
  );

describe("location choices", () => {
  test("page revisions stay distinct; owners are deduplicated by dataset id", () => {
    const current = page({ area_ids: [1] });
    const older = page({ revision_id: "1", area_ids: [1] });
    const lists = indexes(
      [sg, index([current], [zone(1)])],
      [sg2, index([current], [zone(1)])],
      [sg, index([current], [zone(1)])],
      [ss, index([older], [zone(1)])],
    );
    expect(summary(buildLocationChoices(lists))).toEqual([
      ["page", "Route 2", "1", "storm_silver"],
      ["page", "Route 2", "18446744073709551615", "sacred_gold+sg-second"],
    ]);
  });

  test("a page is offered when any owner's member has slots, under its exact title", () => {
    const cave = page({ canonical_title: "Mt. Silver Cave", area_ids: [1] });
    const quiet = page({ page_id: 11, canonical_title: "Quiet", area_ids: [3] });
    const lists = indexes(
      [
        sg,
        index(
          [cave, quiet],
          [zone(1), zone(3, { location_identity: mapped(11), has_encounters: false })],
        ),
      ],
      [ss, index([cave], [zone(2, { has_encounters: false })])],
    );
    expect(summary(buildLocationChoices(lists))).toEqual([
      ["page", "Mt. Silver Cave", "18446744073709551615", "sacred_gold+storm_silver"],
    ]);
  });

  test("unmapped slot-bearing zones are choices, shared only on equal ROM facts", () => {
    const raw = (id: number, rom_name: string, overrides: Partial<LocationAreaSummary> = {}) =>
      zone(id, { rom_name, location_identity: unmapped, ...overrides });
    const lake = raw(88, "Lake");
    const lists = indexes(
      [ss, index([], [raw(88, "Lake", { rom_map: { matrix_member: 9, event_member: 2 } })])],
      [
        sg,
        index([], [lake, raw(21, "Unused", { location_identity: { status: "not_applicable" } })]),
      ],
      [sg2, index([], [lake, raw(22, "No slots", { has_encounters: false }), raw(23, "Lake 10")])],
      [sg, index([], [lake, raw(24, "Lake 9")])],
    );
    expect(summary(buildLocationChoices(lists))).toEqual([
      ["zone", "Lake", 1, "sacred_gold+sg-second"],
      ["zone", "Lake", 9, "storm_silver"],
      ["zone", "Lake 9", 1, "sacred_gold"],
      ["zone", "Lake 10", 1, "sg-second"],
      ["zone", "Unused", 1, "sacred_gold"],
    ]);
  });
});

test("region targets label each area and link it to its choice", () => {
  const route = page({
    area_ids: [41, 45, 47],
    sections: [
      section(1, ["Routes", "Listed only"], [45]),
      section(7, ["Routes", "Northern path"], [45]),
      section(8, ["Route 2"], [47]),
    ],
  });
  const quiet = page({ page_id: 11, canonical_title: "Quiet Route", area_ids: [43] });
  const lists = indexes(
    [
      ss,
      index(
        [],
        [zone(46, { rom_name: "Silver Name", location_identity: unmapped, has_encounters: false })],
      ),
    ],
    [
      sg,
      index(
        [route, quiet],
        [
          zone(41),
          zone(42, { rom_name: "Hidden Grove", location_identity: unmapped }),
          zone(43, { location_identity: mapped(11), has_encounters: false }),
          zone(44, { rom_name: "Woods", location_identity: unmapped, has_encounters: false }),
          zone(45, { location_identity: mapped(10, 7) }),
          zone(46, { rom_name: "Gold Name", location_identity: unmapped, has_encounters: false }),
          zone(47, { location_identity: mapped(10, 8) }),
          zone(48, { rom_name: "Lost page", location_identity: mapped(99) }),
        ],
      ),
    ],
  );
  const choices = buildLocationChoices(lists);
  const key = (label: string) => summary(choices).findIndex(([, title]) => title === label);
  expect(
    buildRegionTargets(lists, choices).map(({ areaId, label, choiceKey }) => [
      areaId,
      label,
      choiceKey === null ? null : choices.findIndex((choice) => choice.key === choiceKey),
    ]),
  ).toEqual([
    [41, "Route 2", key("Route 2")],
    [42, "Hidden Grove", key("Hidden Grove")],
    [43, "Quiet Route", null],
    [44, "Woods", null],
    [45, "Route 2 — Northern path", key("Route 2")],
    [46, "Gold Name", null],
    [47, "Route 2", key("Route 2")],
    [48, "Lost page", null],
  ]);
});

describe("page detail grouping", () => {
  const ids = (groups: readonly ZoneGroup[]) =>
    groups.map(({ entries }) => [
      entries.map(({ detail: { area } }) => area.id).join(),
      entries.map(({ dataset: owner }) => owner.id).join("+"),
    ]);

  test("each zone is its own member in area order, in every section that lists it", () => {
    const first = zone(1, { location_identity: mapped(10, 4, 5) });
    const second = zone(2, { location_identity: mapped(10, 4) });
    const sections = [section(4, ["Route 2"], [2, 1]), section(5, ["Route 2", "North"], [1])];
    const grouped = groupLocationDetails([
      {
        dataset: sg,
        detail: {
          page: page({ sections }),
          areas: [detail(first), detail(second, [slot({ rate_bp: 5000 })])],
        },
      },
    ]);
    expect(
      grouped.sections.map(({ members }) =>
        members.map(({ entries }) => [
          entries[0]?.detail.area.id,
          entries[0]?.detail.encounters?.slots[0]?.rate_bp,
        ]),
      ),
    ).toEqual([
      [
        [1, 1000],
        [2, 5000],
      ],
      [[1, 1000]],
    ]);
  });

  test("sections stay apart by heading path and by page revision", () => {
    const cave = (path: string, revision_id = page().revision_id) =>
      page({ revision_id, sections: [section(4, ["Johto", path, "Cave"], [1])] });
    const member = detail(zone(1, { location_identity: mapped(10, 4) }));
    const grouped = groupLocationDetails([
      { dataset: ss, detail: { page: cave("South"), areas: [member] } },
      { dataset: sg, detail: { page: cave("North"), areas: [member] } },
      { dataset: ss, detail: { page: cave("North", "42"), areas: [member] } },
    ]);
    expect(grouped.sections.map((group) => [group.section.heading_path[1], owners(group)])).toEqual(
      [
        ["North", "sacred_gold"],
        ["South", "storm_silver"],
        ["North", "storm_silver"],
      ],
    );
  });

  test("zones pair across hacks only on equal ROM facts; members with nothing to show are dropped", () => {
    const noTable = { encounter_source: { status: "no_table" } } as const;
    const inSection = { location_identity: mapped(10, 4) };
    const trees = headbutt(null, ["a", "Aipom"]);
    const sections = [section(4, ["Route 2"], [93, 94, 95, 96])];
    const grouped = groupLocationDetails([
      {
        dataset: ss,
        detail: {
          page: page(),
          areas: [detail(zone(90)), detail(zone(91, { rom_name: "Other" }))],
        },
      },
      {
        dataset: sg,
        detail: {
          page: page({ sections }),
          areas: [
            detail(zone(90)),
            detail(zone(91, noTable), null, trees),
            detail(zone(92, noTable), null),
            detail(
              zone(93, {
                ...inSection,
                encounter_source: { status: "unresolved", reason: "missing" },
              }),
            ),
            detail(zone(94, inSection), []),
            detail(zone(95, { ...inSection, ...noTable }), null),
            detail(zone(96, { ...inSection, ...noTable }), null, trees),
          ],
        },
      },
    ]);
    expect(ids(grouped.pageLevel)).toEqual([
      ["90,90", "sacred_gold+storm_silver"],
      ["91", "storm_silver"],
      ["91", "sacred_gold"],
    ]);
    expect(grouped.sections.map(({ members }) => ids(members))).toEqual([
      [
        ["93", "sacred_gold"],
        ["94", "sacred_gold"],
        ["96", "sacred_gold"],
      ],
    ]);
  });
});
