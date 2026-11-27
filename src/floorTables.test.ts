import { describe, expect, test } from "bun:test";
import type { AreaDetail } from "./api";
import { groupFloorTables } from "./floorTables";
import {
  detail,
  headbutt,
  sectionGroup,
  sg,
  slot,
  species,
  ss,
  zone,
  zoneGroup,
} from "./fixtures.test";
import type { SectionGroup } from "./locationPages";

type Patch = (member: AreaDetail) => AreaDetail;
const same: Patch = (member) => member;
const slots =
  (...list: Parameters<typeof slot>[0][]): Patch =>
  (member) => ({ ...member, encounters: { slots: list.map(slot) } });
const trees =
  (...args: Parameters<typeof headbutt>): Patch =>
  (member) => ({ ...member, headbutt_encounters: headbutt(...args) });
/** Apply `patch` to every member detail of a section. */
const eachDetail =
  (patch: Patch) =>
  (s: SectionGroup): SectionGroup => ({
    ...s,
    members: s.members.map((group) => ({
      ...group,
      entries: group.entries.map((entry) => ({ ...entry, detail: patch(entry.detail) })),
    })),
  });
const source =
  (encounter_source: AreaDetail["area"]["encounter_source"]): Patch =>
  (member) => ({ ...member, area: { ...member.area, encounter_source } });

/** A Bell Tower floor whose one zone publishes the default slot, changed by `patch`. */
const floor = (leaf: string, patch = same, path = ["Bell Tower", leaf]): SectionGroup =>
  sectionGroup(path, patch(detail(zone(1))));
const labels = (sections: readonly SectionGroup[]) =>
  groupFloorTables(sections).map(({ floorLabel }) => floorLabel);

describe("floor table grouping", () => {
  test("adjacent identical floors merge across wrappers and keep every source section", () => {
    const lower = floor("2F", same, ["Bell Tower", "Outside", "2F"]);
    const upper = floor("3F", same, ["Bell Tower", "Inside", "3F"]);
    const [group, ...rest] = groupFloorTables([lower, upper]);
    expect(rest).toEqual([]);
    expect(group).toMatchObject({
      key: `floor-range:${lower.key}|${upper.key}`,
      heading: "2F–3F",
      floorLabel: "2F–3F",
      members: lower.members,
    });
    expect(group?.sections).toEqual([lower, upper]);
    expect(labels([floor("B1F"), floor("1F")])).toEqual(["B1F–1F"]);
  });

  test("only contiguous runs merge, without bridging gaps or changed floors", () => {
    expect(labels([floor("2F"), floor("4F")])).toEqual(["2F", "4F"]);
    const changed = slots({ rate_bp: 1200 });
    const groups = groupFloorTables([floor("2F"), floor("3F", changed), floor("4F"), floor("5F")]);
    expect(groups.map(({ floorLabel }) => floorLabel)).toEqual(["2F", "3F", "4F–5F"]);
    expect(groups[0]?.key).toBe(floor("2F").key);
  });

  const differing: readonly [string, Patch, Patch][] = [
    ["rate", same, slots({ rate_bp: 1001 })],
    ["time", same, slots({ time_of_day: "day" })],
    ["level range", same, slots({ min_level: 6 })],
    ["form", same, slots({ species: species(25, 1, "Pikachu") })],
    ["method", same, slots({ method: "cave" })],
    ["Headbutt group", same, trees(null, ["a", "Aipom"])],
    [
      "Group C trees",
      trees("The hill trees.", ["c", "Exeggcute"]),
      trees("The fountain trees.", ["c", "Exeggcute"]),
    ],
    [
      "overlay species",
      slots({ method: "cave" }, { method: "swarm", species: species(20) }),
      slots({ method: "cave" }, { method: "swarm", species: species(19) }),
    ],
  ];
  test.each(differing)("a differing %s keeps floors apart", (_, lower, upper) => {
    expect(labels([floor("2F", lower), floor("3F", lower)])).toEqual(["2F–3F"]);
    expect(labels([floor("2F", lower), floor("3F", upper)])).toEqual(["2F", "3F"]);
  });

  test("a member from another hack keeps floors apart", () => {
    const silver = { ...floor("3F"), members: [zoneGroup("ss", [ss, detail(zone(1))])] };
    expect(labels([floor("2F"), silver])).toEqual(["2F", "3F"]);
  });

  const unresolved = { status: "unresolved", reason: "pending" } as const;
  const empty = detail(zone(2), []);
  const incomplete: readonly [string, (section: SectionGroup) => SectionGroup][] = [
    ["an empty table", eachDetail(slots())],
    ["no table", eachDetail(source({ status: "no_table" }))],
    ["an unresolved source", eachDetail(source(unresolved))],
    ["an uninspected table", eachDetail(source({ status: "table", inspection: unresolved }))],
    ["an unverified section", (s) => ({ ...s, section: { ...s.section, coverage: unresolved } })],
    ["no members", (s) => ({ ...s, members: [] })],
    ["a member without entries", (s) => ({ ...s, members: [{ key: "none", entries: [] }] })],
    [
      "one incomplete member",
      (s) => ({ ...s, members: [...s.members, zoneGroup("e", [sg, empty])] }),
    ],
    [
      "one incomplete entry",
      (s) => ({
        ...s,
        members: s.members.map((group) => ({
          ...group,
          entries: [...group.entries, { dataset: ss, detail: empty }],
        })),
      }),
    ],
  ];
  test.each(incomplete)("a floor with %s never merges", (_, change) => {
    expect(labels([change(floor("2F")), change(floor("3F"))])).toEqual(["2F", "3F"]);
  });

  test("a non-floor section is headed by its leading floor or its displayed path", () => {
    const headings = groupFloorTables([
      floor("1F before rival battle", same, ["Burned Tower", "Layout", "1F before rival battle"]),
      floor("Lower room"),
      floor("Upper room"),
    ]).map(({ heading, floorLabel }) => [heading, floorLabel]);
    expect(headings).toEqual([
      ["1F", null],
      ["Bell Tower → Lower room", null],
      ["Bell Tower → Upper room", null],
    ]);
  });
});
