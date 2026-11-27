import { afterEach, describe, expect, mock, spyOn, test } from "bun:test";
import type { DatasetIdentity, LocationAreaSummary, LocationSummary } from "./api";
import { ApiError } from "./api";
import type { LocationChoice } from "./locationPages";
import { failureMessage, loadPairedDetail } from "./pairedLoads";

const sg: DatasetIdentity = {
  id: "sacred-gold-dataset",
  game: { hack: "sacred_gold", hack_version: "1" },
};

const zone: LocationAreaSummary = {
  id: 7,
  rom_name: "Route 7",
  region: "johto",
  rom_map: { matrix_member: 1, event_member: 2 },
  location_identity: { status: "unresolved", reason: "no canonical page" },
  encounter_source: { status: "table", inspection: { status: "complete" } },
  has_encounters: true,
};

const zoneChoice: LocationChoice = { kind: "zone", key: "zone-7", area: zone, datasets: [sg] };

const place: LocationSummary = {
  page_id: 10,
  revision_id: "123",
  canonical_title: "Route 2",
  permalink: "https://bulbapedia.bulbagarden.net/wiki/Route_2",
  area_ids: [],
  sections: [],
};

const pageChoice: LocationChoice = { kind: "page", key: "page-10", page: place, datasets: [sg] };

function respondWith(body: unknown, status = 200): void {
  spyOn(globalThis, "fetch").mockResolvedValue(Response.json(body, { status }));
}

afterEach(() => {
  mock.restore();
});

describe("paired detail loads", () => {
  test("loads a zone into one group", async () => {
    respondWith({ area: zone, encounters: null, headbutt_encounters: null });
    const paired = await loadPairedDetail(zoneChoice);
    expect(paired.kind).toBe("zone");
    if (paired.kind === "zone") {
      expect(paired.group.entries.map(({ detail }) => detail.area.id)).toEqual([7]);
    }
  });

  test("loads a page into grouped sections", async () => {
    respondWith({ page: place, areas: [] });
    const paired = await loadPairedDetail(pageChoice);
    expect(paired.kind).toBe("page");
  });

  test("a failure names the hack it came from", async () => {
    respondWith({ error: "page not found" }, 404);
    const error = await loadPairedDetail(pageChoice).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ApiError);
    expect(failureMessage(error)).toBe("Sacred Gold: page not found");
    expect(failureMessage(new TypeError("offline"))).toBe("The request could not be completed.");
  });
});
