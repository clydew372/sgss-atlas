import { describe, expect, test } from "bun:test";

import { headbuttChartMethod, methodKey, sourceChartMethod } from "./encounterMethods";
import { FALLBACK_FORMAT, orderChartsForLocation, tableFormatFor } from "./tableFormats";

// Page ids and headings come from the pinned Bulbapedia revisions in
// bulbapediaTableFormats.json.
const MT_SILVER_CAVE = { page_id: 295251, revision_id: "4554313" };
const ICE_PATH = { page_id: 17593, revision_id: "4625227" };
const BURNED_TOWER = { page_id: 12911, revision_id: "4561046" };
const JOHTO_SAFARI_ZONE = { page_id: 82447, revision_id: "4630353" };
const VERMILION_CITY = { page_id: 2096, revision_id: "4580932" };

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

  test("uses 1F layout for the section before the rival battle", () => {
    expect(tableFormatFor(BURNED_TOWER, ["Layout", "1F before rival battle"])).toMatchObject({
      heading: ["1F"],
      covers: ["1F"],
      timeRow: false,
    });
  });
  test("keeps the separate B1F layout", () => {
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
  test("places Rock Smash, then Headbutt, between ground and other sections", () => {
    const charts = [
      sourceChartMethod("cave"),
      sourceChartMethod("surf"),
      sourceChartMethod("old_rod"),
      sourceChartMethod("good_rod"),
      sourceChartMethod("super_rod"),
      sourceChartMethod("meridian_sound"),
      sourceChartMethod("pastoral_sound"),
      headbuttChartMethod("a", null, null),
      sourceChartMethod("swarm"),
      sourceChartMethod("rock_smash"),
      sourceChartMethod("unknown_method"),
    ].map((method) => ({ method }));
    expect(
      orderChartsForLocation(charts, FALLBACK_FORMAT).map(({ method }) => methodKey(method)),
    ).toEqual([
      "cave",
      "rock_smash",
      "headbutt_group_a",
      "swarm",
      "surf",
      "old_rod",
      "good_rod",
      "super_rod",
      "meridian_sound",
      "pastoral_sound",
      "unknown_method",
    ]);
    expect(charts.map(({ method }) => methodKey(method))).toEqual([
      "cave",
      "surf",
      "old_rod",
      "good_rod",
      "super_rod",
      "meridian_sound",
      "pastoral_sound",
      "headbutt_group_a",
      "swarm",
      "rock_smash",
      "unknown_method",
    ]);
  });

  test("keeps Rock Smash above Headbutt when the source omits a Rock Smash divider", () => {
    // Vermilion City's pinned table orders Surfing, Fishing, Swarm with no Rock Smash.
    const charts = [
      sourceChartMethod("surf"),
      headbuttChartMethod("a", null, "kanto"),
      headbuttChartMethod("b", null, "kanto"),
      sourceChartMethod("rock_smash"),
      sourceChartMethod("old_rod"),
    ].map((method) => ({ method }));
    expect(
      orderChartsForLocation(charts, tableFormatFor(VERMILION_CITY)).map(({ method }) =>
        methodKey(method),
      ),
    ).toEqual(["rock_smash", "headbutt_group_a", "headbutt_group_b", "surf", "old_rod"]);
  });
});
