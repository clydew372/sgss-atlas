import { describe, expect, test } from "bun:test";
import type {
  AreaDetail,
  DatasetIdentity,
  EncounterSlot,
  LocationAreaSummary,
  LocationIndex,
  LocationPageDetail,
  LocationSectionDetail,
  LocationSummary,
} from "./api";
import { ApiError } from "./api";
import { buildLocationChoices, buildRegionTargets, groupLocationDetails } from "./locationPages";

const dataset = (hack: "sacred_gold" | "storm_silver", id: string = hack): DatasetIdentity => ({
  id,
  schema_version: "9.0.0",
  producer: { name: "test", version: "1" },
  game: {
    hack,
    hack_version: "1.0",
    rom_title: hack,
    game_code: "TEST",
  },
});

const sg = dataset("sacred_gold");
const ss = dataset("storm_silver");
const coverage = { status: "verified" as const };
const map = { matrix_member: 1, event_member: 2 };

function page(overrides: Partial<LocationSummary> = {}): LocationSummary {
  return {
    page_id: 10,
    revision_id: "18446744073709551615",
    canonical_title: "Route 2",
    permalink: "https://bulbapedia.bulbagarden.net/wiki/Route_2",
    role: "location_article",
    coverage: { status: "unresolved", reason: "partial mapping" },
    area_ids: [],
    sections: [],
    ...overrides,
  };
}

function area(
  id: number,
  options: {
    name?: string;
    identity?: LocationAreaSummary["location_identity"];
    encounterSource?: LocationAreaSummary["encounter_source"];
    hasEncounters?: boolean;
    matrix?: number;
    event?: number;
  } = {},
): LocationAreaSummary {
  return {
    id,
    rom_name: options.name ?? `Route ${id}`,
    region: "johto",
    rom_map: {
      matrix_member: options.matrix ?? map.matrix_member,
      event_member: options.event ?? map.event_member,
    },
    location_identity: options.identity ?? { status: "mapped", page_id: 10, section_ids: [] },
    encounter_source: options.encounterSource ?? {
      status: "table",
      member: 1,
      inspection: { status: "complete" },
    },
    has_encounters: options.hasEncounters ?? true,
  };
}

const section = (
  id: number,
  path: readonly string[],
  areaIds: readonly number[],
): LocationSectionDetail => ({
  section_id: id,
  heading_path: path,
  coverage,
  guide_scope: { status: "in_scope" },
  area_ids: areaIds,
  provenance: [],
});

const slot = (rate_bp: number): EncounterSlot => ({
  slot: 0,
  method: "grass",
  time_of_day: "morning",
  rate_bp,
  species: { id: 25, form: 0, name: "Pikachu", provenance: [] },
  min_level: 5,
  max_level: 5,
});

function detail(
  areaSummary: LocationAreaSummary,
  slots: readonly EncounterSlot[] = [slot(1000)],
): AreaDetail {
  return {
    area: { ...areaSummary, provenance: [] },
    encounters: { provenance: [], slots },
    headbutt_encounters: null,
  };
}

function pageDetail(
  datasetAreas: readonly LocationAreaSummary[],
  sections: readonly LocationSectionDetail[],
  pageValue = page({ area_ids: datasetAreas.map(({ id }) => id), sections }),
): LocationPageDetail {
  return {
    page: {
      ...pageValue,
      namespace: 0,
      source_kind: "media_wiki_revision_json",
      source_path: "source.json",
      source_sha256: "a".repeat(64),
      readable_path: "readable.md",
      readable_sha256: "b".repeat(64),
      provenance: [],
      sections,
    },
    areas: datasetAreas.map((item) => detail(item)),
  };
}

function index(
  pages: readonly LocationSummary[],
  areas: readonly LocationAreaSummary[],
): LocationIndex {
  return { pages, areas };
}

describe("canonical location projection", () => {
  test("keeps eligible page revisions distinct", () => {
    const firstPage = page({ area_ids: [1] });
    const secondRevision = page({ revision_id: "18446744073709551614", area_ids: [2] });
    const goldArea = area(1);
    const silverArea = area(2);
    const choices = buildLocationChoices([
      { dataset: ss, index: index([secondRevision], [silverArea]) },
      { dataset: sg, index: index([firstPage], [goldArea]) },
    ]);
    expect(
      choices.flatMap((choice) =>
        choice.kind === "page"
          ? [[choice.kind, choice.page.revision_id, choice.datasets.map(({ game }) => game.hack)]]
          : [],
      ),
    ).toEqual([
      ["page", "18446744073709551614", ["storm_silver"]],
      ["page", "18446744073709551615", ["sacred_gold"]],
    ]);
  });

  test("retains a matching-page owner even when its members have no slots", () => {
    const choices = buildLocationChoices([
      { dataset: sg, index: index([page({ area_ids: [1] })], [area(1)]) },
      { dataset: ss, index: index([page({ area_ids: [2] })], [area(2, { hasEncounters: false })]) },
    ]);
    expect(choices.map((choice) => choice.datasets.map(({ game }) => game.hack))).toEqual([
      ["sacred_gold", "storm_silver"],
    ]);
  });
  test("deduplicates choice owners by dataset ID but rejects duplicate page-detail hacks", () => {
    const sharedPage = page({ area_ids: [1] });
    const sharedArea = area(1);
    const duplicateIndex = {
      dataset: sg,
      index: index([sharedPage], [sharedArea]),
    };
    const choices = buildLocationChoices([duplicateIndex, duplicateIndex]);
    const pageChoice = choices.find((choice) => choice.kind === "page");
    expect(pageChoice?.datasets.map(({ id }) => id)).toEqual([sg.id]);

    const otherGold = dataset("sacred_gold", "sacred-gold-second");
    const sameHackChoices = buildLocationChoices([
      duplicateIndex,
      { dataset: otherGold, index: index([sharedPage], [sharedArea]) },
    ]);
    expect(sameHackChoices[0]?.datasets.map(({ id }) => id)).toEqual([sg.id, otherGold.id]);

    const sharedRawZone = area(20, {
      identity: { status: "unresolved", reason: "unmapped" },
    });
    const rawChoices = buildLocationChoices([
      { dataset: sg, index: index([], [sharedRawZone]) },
      { dataset: sg, index: index([], [sharedRawZone]) },
    ]);
    expect(rawChoices[0]?.datasets.map(({ id }) => id)).toEqual([sg.id]);
    const sameHackRawChoices = buildLocationChoices([
      { dataset: sg, index: index([], [sharedRawZone]) },
      { dataset: otherGold, index: index([], [sharedRawZone]) },
    ]);
    expect(sameHackRawChoices[0]?.datasets.map(({ id }) => id)).toEqual([sg.id, otherGold.id]);

    const pageDetailValue = pageDetail([sharedArea], []);
    expect(() =>
      groupLocationDetails([
        { dataset: sg, detail: pageDetailValue },
        { dataset: otherGold, detail: pageDetailValue },
      ]),
    ).toThrow("Duplicate page detail for sacred_gold");
  });

  test("includes mapped slot-bearing pages despite unresolved page coverage and preserves exact title", () => {
    const selectedPage = page({ canonical_title: "Mt. Silver Cave", area_ids: [8] });
    const choices = buildLocationChoices([
      { dataset: sg, index: index([selectedPage], [area(8)]) },
    ]);
    expect(choices).toHaveLength(1);
    expect(choices[0]).toMatchObject({
      kind: "page",
      page: { canonical_title: "Mt. Silver Cave" },
    });
  });

  test("retains slot-bearing unresolved and not-applicable zones without canonicalizing them", () => {
    const unresolved = area(20, {
      name: "Lake of Rage",
      identity: { status: "unresolved", reason: "no article binding" },
    });
    const inapplicable = area(21, {
      name: "Unused",
      identity: { status: "not_applicable", reason: "no geography" },
    });
    const absent = area(22, {
      name: "No slots",
      identity: { status: "unresolved", reason: "unknown" },
      hasEncounters: false,
    });
    const choices = buildLocationChoices([
      { dataset: sg, index: index([], [unresolved, inapplicable, absent]) },
    ]);
    expect(
      choices.flatMap((choice) =>
        choice.kind === "zone"
          ? [[choice.kind, choice.area.id, choice.area.location_identity.status]]
          : [],
      ),
    ).toEqual([
      ["zone", 20, "unresolved"],
      ["zone", 21, "not_applicable"],
    ]);
  });

  test("keeps distinct raw facts as separate hack-owned selections", () => {
    const goldZone = area(88, {
      name: "Lake",
      identity: { status: "unresolved", reason: "unresolved" },
    });
    const silverZone = area(88, {
      name: "Lake",
      matrix: 9,
      identity: { status: "unresolved", reason: "unresolved" },
    });
    const choices = buildLocationChoices([
      { dataset: ss, index: index([], [silverZone]) },
      { dataset: sg, index: index([], [goldZone]) },
    ]);
    expect(choices).toHaveLength(2);
    expect(
      choices.flatMap((choice) =>
        choice.kind === "zone"
          ? [[choice.area.rom_map.matrix_member, choice.datasets.map(({ game }) => game.hack)]]
          : [],
      ),
    ).toEqual([
      [1, ["sacred_gold"]],
      [9, ["storm_silver"]],
    ]);
  });

  test("rejects missing mapped page and section references instead of guessing", () => {
    const mappedToMissing = area(1, {
      identity: { status: "mapped", page_id: 99, section_ids: [] },
    });
    expect(() =>
      buildLocationChoices([{ dataset: sg, index: index([], [mappedToMissing]) }]),
    ).toThrow(ApiError);

    const badPage = page({ area_ids: [1], sections: [section(4, ["Johto", "Route 2"], [])] });
    const badArea = area(1, { identity: { status: "mapped", page_id: 10, section_ids: [5] } });
    expect(() =>
      buildLocationChoices([{ dataset: sg, index: index([badPage], [badArea]) }]),
    ).toThrow(ApiError);
  });

  test("rejects nonexistent reverse memberships even on ineligible pages", () => {
    const invalid = page({ sections: [section(4, ["Cave"], [99])] });
    expect(() => buildLocationChoices([{ dataset: sg, index: index([invalid], []) }])).toThrow(
      ApiError,
    );
  });

  test("rejects section membership not reciprocated by a mapped zone", () => {
    const invalid = page({ area_ids: [1], sections: [section(4, ["Cave"], [1])] });
    expect(() =>
      buildLocationChoices([{ dataset: sg, index: index([invalid], [area(1)]) }]),
    ).toThrow(ApiError);
  });

  test("rejects conflicting canonical titles for one page revision", () => {
    const first = page({ area_ids: [1] });
    const second = page({ canonical_title: "Different title", area_ids: [2] });
    expect(() =>
      buildLocationChoices([
        { dataset: sg, index: index([first], [area(1)]) },
        { dataset: ss, index: index([second], [area(2)]) },
      ]),
    ).toThrow(ApiError);
  });
});

describe("page encounter grouping", () => {
  test("keeps same-species tables from two zones independent at 1000 and 5000", () => {
    const sharedSection = section(4, ["Johto", "Route 2"], [1, 2]);
    const firstArea = area(1, { identity: { status: "mapped", page_id: 10, section_ids: [4] } });
    const secondArea = area(2, { identity: { status: "mapped", page_id: 10, section_ids: [4] } });
    const page = pageDetail([firstArea, secondArea], [sharedSection]);
    const grouped = groupLocationDetails([
      {
        dataset: sg,
        detail: {
          ...page,
          areas: [detail(firstArea, [slot(1000)]), detail(secondArea, [slot(5000)])],
        },
      },
    ]);
    expect(
      grouped.sections[0]?.members.map(({ entries }) => [
        entries[0]?.detail.area.id,
        entries[0]?.detail.encounters?.slots[0]?.species.id,
        entries[0]?.detail.encounters?.slots[0]?.rate_bp,
      ]),
    ).toEqual([
      [1, 25, 1000],
      [2, 25, 5000],
    ]);
    expect(grouped.sections[0]?.members).toHaveLength(2);
  });

  test("keeps mapped Headbutt-only page and section members in their owner groups", () => {
    const headbuttArea: NonNullable<AreaDetail["headbutt_encounters"]> = {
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
              rate_bp: 5000,
              species: { id: 190, name: "Aipom", provenance: [] },
              min_level: 10,
              max_level: 12,
            },
          ],
        },
      ],
    };
    const pageLevelArea = area(95, {
      encounterSource: { status: "no_table", member: 255 },
    });
    const sectionArea = area(96, {
      encounterSource: { status: "no_table", member: 255 },
      identity: { status: "mapped", page_id: 10, section_ids: [4] },
    });
    const sourceSection = section(4, ["Bell Tower", "1F"], [96]);
    const selectedPage = page({
      area_ids: [95, 96],
      sections: [sourceSection],
    });
    const response = pageDetail([pageLevelArea, sectionArea], [sourceSection], selectedPage);
    const grouped = groupLocationDetails([
      {
        dataset: sg,
        detail: {
          ...response,
          areas: [pageLevelArea, sectionArea].map((summary) => ({
            ...detail(summary, []),
            encounters: null,
            headbutt_encounters: headbuttArea,
          })),
        },
      },
    ]);

    expect(
      grouped.pageLevel.map(({ entries }) => [
        entries[0]?.detail.area.id,
        entries[0]?.detail.headbutt_encounters?.groups[0]?.group,
      ]),
    ).toEqual([[95, "a"]]);
    expect(
      grouped.sections[0]?.members.map(({ entries }) => [
        entries[0]?.detail.area.id,
        entries[0]?.detail.headbutt_encounters?.groups[0]?.group,
      ]),
    ).toEqual([[96, "a"]]);
  });

  test("preserves repeated authoritative memberships without duplicating or summing table facts", () => {
    const first = section(4, ["Johto", "Routes"], [1]);
    const second = section(5, ["Johto", "Routes", "Route 2"], [1]);
    const mappedArea = area(1, {
      identity: { status: "mapped", page_id: 10, section_ids: [4, 5] },
    });
    const grouped = groupLocationDetails([
      { dataset: sg, detail: pageDetail([mappedArea], [first, second]) },
    ]);
    expect(
      grouped.sections.map(
        ({ members }) => members[0]?.entries[0]?.detail.encounters?.slots[0]?.rate_bp,
      ),
    ).toEqual([1000, 1000]);
    expect(grouped.sections.every(({ members }) => members.length === 1)).toBe(true);
  });

  test("separates equal opaque section IDs and leaf labels by full heading path", () => {
    const north = section(4, ["Johto", "North", "Cave"], [1]);
    const south = section(4, ["Johto", "South", "Cave"], [2]);
    const firstArea = area(1, { identity: { status: "mapped", page_id: 10, section_ids: [4] } });
    const secondArea = area(2, { identity: { status: "mapped", page_id: 10, section_ids: [4] } });
    const grouped = groupLocationDetails([
      { dataset: sg, detail: pageDetail([firstArea], [north]) },
      { dataset: ss, detail: pageDetail([secondArea], [south]) },
    ]);
    expect(
      grouped.sections.map(({ section: item, datasets, members }) => [
        item.heading_path,
        datasets.map(({ game }) => game.hack),
        members.map(({ entries }) => entries[0]?.detail.area.id),
      ]),
    ).toEqual([
      [["Johto", "North", "Cave"], ["sacred_gold"], [1]],
      [["Johto", "South", "Cave"], ["storm_silver"], [2]],
    ]);
  });
  test("keeps identical section IDs isolated across page revisions", () => {
    const firstArea = area(1, { identity: { status: "mapped", page_id: 10, section_ids: [4] } });
    const secondArea = area(1, { identity: { status: "mapped", page_id: 10, section_ids: [4] } });
    const firstPage = page({ area_ids: [1], sections: [section(4, ["Johto", "Cave"], [1])] });
    const secondPage = page({
      revision_id: "42",
      area_ids: [1],
      sections: [section(4, ["Johto", "Cave"], [1])],
    });
    const grouped = groupLocationDetails([
      {
        dataset: sg,
        detail: pageDetail([firstArea], [section(4, ["Johto", "Cave"], [1])], firstPage),
      },
      {
        dataset: ss,
        detail: pageDetail([secondArea], [section(4, ["Johto", "Cave"], [1])], secondPage),
      },
    ]);
    expect(grouped.sections).toHaveLength(2);
    expect(grouped.sections[0]?.datasets.map(({ game }) => game.hack)).toEqual(["sacred_gold"]);
    expect(grouped.sections[1]?.datasets.map(({ game }) => game.hack)).toEqual(["storm_silver"]);
  });

  test("keeps page-level areas and paired counterparts while retaining absent counterparts", () => {
    const firstArea = area(90);
    const secondArea = area(90);
    const absentArea = area(91, { hasEncounters: false });
    const grouped = groupLocationDetails([
      { dataset: ss, detail: pageDetail([secondArea], []) },
      { dataset: sg, detail: pageDetail([firstArea, absentArea], []) },
    ]);
    expect(grouped.pageLevel).toHaveLength(2);
    expect(grouped.pageLevel[0]?.entries.map(({ dataset }) => dataset.game.hack)).toEqual([
      "sacred_gold",
      "storm_silver",
    ]);
    expect(
      grouped.pageLevel[0]?.entries[0]?.detail.encounters?.slots.map(({ rate_bp }) => rate_bp),
    ).toEqual([1000]);
    expect(grouped.pageLevel[1]?.entries.map(({ dataset }) => dataset.game.hack)).toEqual([
      "sacred_gold",
    ]);
  });

  test("omits explicit no-table members but retains unresolved and listed-empty sources", () => {
    const noTable = area(1, {
      identity: { status: "mapped", page_id: 10, section_ids: [4] },
      encounterSource: { status: "no_table", member: 255 },
    });
    const unresolved = area(2, {
      identity: { status: "mapped", page_id: 10, section_ids: [4] },
      encounterSource: { status: "unresolved", reason: "missing source mapping" },
    });
    const emptyTable = area(3, {
      identity: { status: "mapped", page_id: 10, section_ids: [4] },
      hasEncounters: false,
    });
    const emptyDetail = detail(emptyTable, []);
    const grouped = groupLocationDetails([
      {
        dataset: sg,
        detail: {
          ...pageDetail(
            [noTable, unresolved, emptyTable],
            [section(4, ["Johto", "Route 2"], [1, 2, 3])],
          ),
          areas: [detail(noTable), detail(unresolved), emptyDetail],
        },
      },
    ]);

    expect(grouped.sections[0]?.members.map(({ entries }) => entries[0]?.detail.area.id)).toEqual([
      2, 3,
    ]);
  });

  test("rejects missing section-to-area references", () => {
    const misplaced = section(4, ["Johto", "Route 2"], [99]);
    const mappedArea = area(1, { identity: { status: "mapped", page_id: 10, section_ids: [4] } });
    expect(() =>
      groupLocationDetails([{ dataset: sg, detail: pageDetail([mappedArea], [misplaced]) }]),
    ).toThrow(ApiError);
  });
  test("rejects a member zone that claims a section not listing it", () => {
    const member = area(1, {
      identity: { status: "mapped", page_id: 10, section_ids: [4] },
    });
    const detail = pageDetail([member], [section(4, ["Johto", "Route 2"], [])]);
    expect(() => groupLocationDetails([{ dataset: sg, detail }])).toThrow(ApiError);
  });

  test("rejects duplicate section IDs within one page detail", () => {
    const member = area(1, {
      identity: { status: "mapped", page_id: 10, section_ids: [4] },
    });
    const detail = pageDetail(
      [member],
      [section(4, ["Cave"], [1]), section(4, ["Cave", "B1F"], [1])],
    );
    expect(() => groupLocationDetails([{ dataset: sg, detail }])).toThrow(ApiError);
  });
});
describe("overworld region targets", () => {
  test("maps eligible pages and encounter-bearing unmapped zones to selector keys", () => {
    const routePage = page({ area_ids: [41] });
    const mapped = area(41, { identity: { status: "mapped", page_id: 10, section_ids: [] } });
    const wildZone = area(42, {
      name: "Hidden Grove",
      identity: { status: "unresolved", reason: "no mapping" },
    });
    const quietPage = page({ page_id: 11, canonical_title: "Quiet Route", area_ids: [43] });
    const quietMapped = area(43, {
      name: "Quiet Route",
      identity: { status: "mapped", page_id: 11, section_ids: [] },
      hasEncounters: false,
      encounterSource: { status: "no_table", member: 255 },
    });
    const quietUnmapped = area(44, {
      name: "Unmapped Woods",
      identity: { status: "unresolved", reason: "no mapping" },
      hasEncounters: false,
      encounterSource: { status: "no_table", member: 255 },
    });
    const lists = [
      {
        dataset: sg,
        index: index([routePage, quietPage], [mapped, wildZone, quietMapped, quietUnmapped]),
      },
    ];
    const choices = buildLocationChoices(lists);
    const pageChoice = choices.find((choice) => choice.kind === "page");
    const zoneChoice = choices.find((choice) => choice.kind === "zone");
    if (pageChoice?.kind !== "page" || zoneChoice?.kind !== "zone") {
      throw new Error("Expected both an eligible page choice and an unmapped zone choice");
    }
    const targets = buildRegionTargets(lists, choices);
    expect(targets).toEqual([
      { areaId: 41, label: "Route 2", choiceKey: pageChoice.key },
      { areaId: 42, label: "Hidden Grove", choiceKey: zoneChoice.key },
      { areaId: 43, label: "Quiet Route", choiceKey: null },
      { areaId: 44, label: "Unmapped Woods", choiceKey: null },
    ]);
  });

  test("uses the first hack in canonical hack order for duplicate area labels", () => {
    const goldArea = area(46, {
      name: "Gold Name",
      identity: { status: "unresolved", reason: "no mapping" },
      hasEncounters: false,
      encounterSource: { status: "no_table", member: 255 },
    });
    const silverArea = area(46, {
      name: "Silver Name",
      identity: { status: "unresolved", reason: "no mapping" },
      hasEncounters: false,
      encounterSource: { status: "no_table", member: 255 },
    });
    const lists = [
      { dataset: ss, index: index([], [silverArea]) },
      { dataset: sg, index: index([], [goldArea]) },
    ];
    expect(buildRegionTargets(lists, buildLocationChoices(lists))).toEqual([
      { areaId: 46, label: "Gold Name", choiceKey: null },
    ]);
  });

  test("adds the final heading to section-level region labels", () => {
    const routePage = page({
      canonical_title: "Johto Route 2",
      area_ids: [45],
      sections: [
        {
          section_id: 7,
          heading_path: ["Routes", "Northern path"],
          coverage,
          guide_scope: { status: "in_scope" },
          area_ids: [45],
        },
      ],
    });
    const sectionArea = area(45, {
      identity: { status: "mapped", page_id: 10, section_ids: [7] },
    });
    const lists = [{ dataset: sg, index: index([routePage], [sectionArea]) }];
    const choices = buildLocationChoices(lists);
    const pageChoice = choices.find((choice) => choice.kind === "page");
    if (pageChoice?.kind !== "page") throw new Error("Expected an eligible page choice");
    expect(buildRegionTargets(lists, choices)).toEqual([
      { areaId: 45, label: "Johto Route 2 — Northern path", choiceKey: pageChoice.key },
    ]);
  });
});
