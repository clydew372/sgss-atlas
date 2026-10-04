import { describe, expect, test } from "bun:test";

import { FALLBACK_FORMAT, orderChartsForLocation, tableFormatFor } from "./tableFormats";

// Page ids and headings come from the pinned Bulbapedia revisions in
// bulbapediaTableFormats.json.
const MT_SILVER_CAVE = { page_id: 295251, revision_id: "4554313" };
const ICE_PATH = { page_id: 17593, revision_id: "4625227" };
const BURNED_TOWER = { page_id: 12911, revision_id: "4561046" };
const JOHTO_SAFARI_ZONE = { page_id: 82447, revision_id: "4630353" };

describe("tableFormatFor", () => {
  test("selects the section's own table when an article mixes themes", () => {
    expect(
      tableFormatFor(MT_SILVER_CAVE, ["Layout", "Generation IV", "Upper mountainside"]),
    ).toMatchObject({
      theme: "snow",
      timeRow: true,
    });
    expect(tableFormatFor(MT_SILVER_CAVE, ["Layout", "Generation IV", "1F"])).toMatchObject({
      theme: "mountain",
      timeRow: false,
    });
  });

  test("matches a floor inside a combined heading but not a floor prefix", () => {
    expect(tableFormatFor(ICE_PATH, ["Layout", "B3F"]).heading).toEqual(["B2F and B3F"]);
    expect(tableFormatFor(ICE_PATH, ["Layout", "B1F"]).heading).toEqual(["1F and B1F"]);
  });

  test("matches a section whose heading qualifies the table's floor", () => {
    expect(tableFormatFor(BURNED_TOWER, ["Layout", "1F before rival battle"])).toMatchObject({
      heading: ["1F"],
      timeRow: false,
    });
    expect(tableFormatFor(BURNED_TOWER, ["Layout", "B1F"])).toMatchObject({
      heading: ["B1F"],
      timeRow: true,
    });
  });

  test("uses the infobox type when an unselected zone's article tables disagree", () => {
    expect(tableFormatFor(JOHTO_SAFARI_ZONE)).toMatchObject({ theme: "land", divs: {} });
    expect(tableFormatFor(JOHTO_SAFARI_ZONE, ["Wetland"]).theme).toBe("water");
  });

  test("does not apply a location's format to a different pinned revision", () => {
    expect(
      tableFormatFor({ ...MT_SILVER_CAVE, revision_id: "4554312" }, ["Upper mountainside"]),
    ).toBe(FALLBACK_FORMAT);
    expect(tableFormatFor({ ...MT_SILVER_CAVE }, ["Upper mountainside"]).theme).toBe("snow");
  });
});

describe("source divider ordering", () => {
  test("puts Mt. Silver 1F special methods before water methods, without disturbing rod order", () => {
    const charts = [
      { method: "cave" },
      { method: "surf" },
      { method: "old_rod" },
      { method: "good_rod" },
      { method: "super_rod" },
      { method: "meridian_sound" },
      { method: "pastoral_sound" },
      { method: "unknown_method" },
    ] as const;
    // Mt. Silver Cave revision 4554313, HGSS 1F: Catch/div cave Special,
    // then water Surfing, then water Fishing.
    expect(orderChartsForLocation(charts, tableFormatFor(MT_SILVER_CAVE, ["1F"]))).toEqual([
      charts[0],
      charts[5],
      charts[6],
      charts[1],
      charts[2],
      charts[3],
      charts[4],
      charts[7],
    ]);
    // Source-specific sorting must not change the caller's chart sequence.
    expect(charts.map(({ method }) => method)).toEqual([
      "cave",
      "surf",
      "old_rod",
      "good_rod",
      "super_rod",
      "meridian_sound",
      "pastoral_sound",
      "unknown_method",
    ]);
  });
});
