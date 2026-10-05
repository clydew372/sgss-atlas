import { afterEach, describe, expect, mock, spyOn, test } from "bun:test";
import type { DatasetIdentity, LocationAreaSummary, LocationSummary } from "./api";
import { ApiError } from "./api";
import type { LocationChoice } from "./locationPages";
import { loadPairedDetail } from "./pairedLoads";

const sg: DatasetIdentity = {
  id: "sacred-gold-dataset",
  schema_version: "9.0.0",
  producer: { name: "test", version: "1" },
  game: {
    hack: "sacred_gold",
    hack_version: "1",
    rom_title: "SACRED GOLD",
    game_code: "IPKE",
  },
};

const zone: LocationAreaSummary = {
  id: 7,
  rom_name: "Route 7",
  region: "johto",
  rom_map: { matrix_member: 1, event_member: 2 },
  location_identity: { status: "unresolved", reason: "no canonical page" },
  encounter_source: { status: "table", member: 1, inspection: { status: "complete" } },
  has_encounters: true,
};

const zoneChoice: LocationChoice = { kind: "zone", key: "zone-7", area: zone, datasets: [sg] };

const place: LocationSummary = {
  page_id: 10,
  revision_id: "123",
  canonical_title: "Route 2",
  permalink: "https://bulbapedia.bulbagarden.net/wiki/Route_2",
  role: "location_article",
  coverage: { status: "verified" },
  area_ids: [],
  sections: [],
};

const pageChoice: LocationChoice = { kind: "page", key: "page-10", page: place, datasets: [sg] };

function zoneResponse(overrides: Record<string, unknown>): unknown {
  return {
    area: {
      id: zone.id,
      rom_name: zone.rom_name,
      region: zone.region,
      rom_map: zone.rom_map,
      location_identity: zone.location_identity,
      encounter_source: zone.encounter_source,
      provenance: [],
      ...overrides,
    },
    encounters: null,
    headbutt_encounters: null,
  };
}

function pageResponse(overrides: Record<string, unknown>): unknown {
  return {
    page: {
      ...place,
      namespace: 0,
      source_kind: "raw_html",
      source_path: "route-2.html",
      source_sha256: "a".repeat(64),
      readable_path: "route-2.md",
      readable_sha256: "b".repeat(64),
      provenance: [],
      ...overrides,
    },
    areas: [],
  };
}

function respondWith(body: unknown): void {
  spyOn(globalThis, "fetch").mockResolvedValue(Response.json(body));
}

async function expectApiError(promise: Promise<unknown>): Promise<void> {
  const result = await promise.catch((error: unknown) => error);
  expect(result).toBeInstanceOf(ApiError);
}

afterEach(() => {
  mock.restore();
});

describe("paired detail identity checks", () => {
  test("accepts a returned zone with the selected identity", async () => {
    respondWith(zoneResponse({}));
    const paired = await loadPairedDetail(zoneChoice, "k");
    expect(paired.kind).toBe("zone");
    if (paired.kind === "zone") {
      expect(paired.group.entries.map(({ detail }) => detail.area.id)).toEqual([7]);
    }
  });

  const zoneMismatches: [string, Record<string, unknown>][] = [
    ["id", { id: 8 }],
    ["rom name", { rom_name: "Route 8" }],
    ["region", { region: "kanto" }],
    ["matrix member", { rom_map: { matrix_member: 3, event_member: 2 } }],
    ["event member", { rom_map: { matrix_member: 1, event_member: 3 } }],
    [
      "identity status",
      { location_identity: { status: "not_applicable", reason: "outside the guide" } },
    ],
  ];

  test.each(zoneMismatches)(
    "rejects a returned zone whose %s differs",
    async (_field, overrides) => {
      respondWith(zoneResponse(overrides));
      await expectApiError(loadPairedDetail(zoneChoice, "k"));
    },
  );

  test("accepts a returned page with the selected title and permalink", async () => {
    respondWith(pageResponse({}));
    const paired = await loadPairedDetail(pageChoice, "k");
    expect(paired.kind).toBe("page");
  });

  test("rejects a returned page whose title differs", async () => {
    respondWith(pageResponse({ canonical_title: "Route 3" }));
    await expectApiError(loadPairedDetail(pageChoice, "k"));
  });

  test("rejects a returned page whose permalink differs", async () => {
    respondWith(pageResponse({ permalink: "https://bulbapedia.bulbagarden.net/wiki/Route_3" }));
    await expectApiError(loadPairedDetail(pageChoice, "k"));
  });
});
