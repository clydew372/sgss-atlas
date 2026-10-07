import { afterEach, describe, expect, mock, spyOn, test } from "bun:test";
import type { DatasetIdentity } from "./api";
import { ApiError, decodeAreaDetail, fetchLocation, fetchLocations } from "./api";

type Path = readonly (string | number)[];

interface Bound {
  readonly field: string;
  readonly path: Path;
  readonly accepted: readonly number[];
  readonly rejected: readonly number[];
}

const U32_MAX = 4_294_967_295;

const sg: DatasetIdentity = {
  id: "sacred-gold-dataset",
  schema_version: "11.0.0",
  producer: { name: "test", version: "1" },
  game: { hack: "sacred_gold", hack_version: "1.05", rom_title: "POKEMON HG", game_code: "IPKE" },
};

const zone = {
  id: 7,
  rom_name: "Route 7",
  region: "johto",
  rom_map: { matrix_member: 1, event_member: 2 },
  location_identity: { status: "mapped", page_id: 10, section_ids: [3] },
  encounter_source: { status: "table", member: 7, inspection: { status: "complete" } },
};

const areaDetail = {
  area: { ...zone, provenance: [] },
  encounters: {
    provenance: [],
    slots: [
      {
        slot: 0,
        method: "grass",
        time_of_day: "morning",
        rate_bp: 2000,
        species: { id: 25, form: 0, name: "Pikachu", provenance: [] },
        min_level: 5,
        max_level: 6,
      },
    ],
  },
  headbutt_encounters: {
    normal_tree_count: 2,
    special_tree_count: 1,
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
  },
};

const page = {
  page_id: 10,
  revision_id: "1",
  canonical_title: "Route 7",
  permalink: "https://bulbapedia.bulbagarden.net/w/index.php?title=Route_7&oldid=1",
  role: "location_article",
  coverage: { status: "verified" },
  area_ids: [7],
  sections: [
    {
      section_id: 3,
      heading_path: ["Route 7"],
      coverage: { status: "verified" },
      guide_scope: { status: "in_scope" },
      area_ids: [7],
    },
  ],
};

const locationIndex = { pages: [page], areas: [{ ...zone, has_encounters: true }] };

const locationDetail = {
  page: {
    ...page,
    area_ids: [],
    sections: [],
    namespace: 0,
    source_kind: "raw_html",
    source_path: "route-7.html",
    source_sha256: "a".repeat(64),
    readable_path: "route-7.md",
    readable_sha256: "b".repeat(64),
    provenance: [],
  },
  areas: [],
};

function child(value: unknown, key: string | number): object {
  const next: unknown =
    typeof value === "object" && value !== null ? Reflect.get(value, key) : undefined;
  if (typeof next !== "object" || next === null) {
    throw new Error(`fixture has no object at ${String(key)}`);
  }
  return next;
}

function valueAt(value: unknown, path: Path): unknown {
  const parent = path.slice(0, -1).reduce<unknown>(child, value);
  const last = path.at(-1);
  if (typeof parent !== "object" || parent === null || last === undefined) {
    throw new Error("empty fixture path");
  }
  return Reflect.get(parent, last);
}

function withValue(body: unknown, path: Path, value: unknown): unknown {
  const copy = structuredClone(body);
  const parent = path.slice(0, -1).reduce<unknown>(child, copy);
  const last = path.at(-1);
  if (typeof parent !== "object" || parent === null || last === undefined) {
    throw new Error("empty fixture path");
  }
  Reflect.set(parent, last, value);
  return copy;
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

const areaDetailBounds: readonly Bound[] = [
  { field: "area id", path: ["area", "id"], accepted: [0, 65_535], rejected: [-1, 65_536] },
  {
    field: "ROM matrix member",
    path: ["area", "rom_map", "matrix_member"],
    accepted: [0, 65_535],
    rejected: [-1, 65_536],
  },
  {
    field: "ROM event member",
    path: ["area", "rom_map", "event_member"],
    accepted: [0, 65_535],
    rejected: [-1, 65_536],
  },
  {
    field: "mapped page id",
    path: ["area", "location_identity", "page_id"],
    accepted: [1, U32_MAX],
    rejected: [0, U32_MAX + 1],
  },
  {
    field: "mapped section id",
    path: ["area", "location_identity", "section_ids", 0],
    accepted: [1, U32_MAX],
    rejected: [0, U32_MAX + 1],
  },
  {
    field: "encounter table member",
    path: ["area", "encounter_source", "member"],
    accepted: [0, 254],
    rejected: [-1, 255],
  },
  {
    field: "slot index",
    path: ["encounters", "slots", 0, "slot"],
    accepted: [0, 255],
    rejected: [-1, 256],
  },
  {
    field: "slot rate",
    path: ["encounters", "slots", 0, "rate_bp"],
    accepted: [0, 10_000],
    rejected: [-1, 10_001, 1.5],
  },
  {
    field: "slot species id",
    path: ["encounters", "slots", 0, "species", "id"],
    accepted: [1, 493],
    rejected: [0, 494],
  },
  {
    field: "slot form id",
    path: ["encounters", "slots", 0, "species", "form"],
    accepted: [0, 31],
    rejected: [-1, 32],
  },
  {
    field: "slot minimum level",
    path: ["encounters", "slots", 0, "min_level"],
    accepted: [1, 100],
    rejected: [0, 101],
  },
  {
    field: "slot maximum level",
    path: ["encounters", "slots", 0, "max_level"],
    accepted: [1, 100],
    rejected: [0, 101],
  },
  {
    field: "Headbutt normal tree count",
    path: ["headbutt_encounters", "normal_tree_count"],
    accepted: [0, 65_535],
    rejected: [-1, 65_536],
  },
  {
    field: "Headbutt special tree count",
    path: ["headbutt_encounters", "special_tree_count"],
    accepted: [0, 65_535],
    rejected: [-1, 65_536],
  },
  {
    field: "Headbutt slot index",
    path: ["headbutt_encounters", "groups", 0, "slots", 0, "slot"],
    accepted: [0, 5],
    rejected: [-1, 6],
  },
  {
    field: "Headbutt slot rate",
    path: ["headbutt_encounters", "groups", 0, "slots", 0, "rate_bp"],
    accepted: [0, 10_000],
    rejected: [-1, 10_001],
  },
  {
    field: "Headbutt species id",
    path: ["headbutt_encounters", "groups", 0, "slots", 0, "species", "id"],
    accepted: [1, 493],
    rejected: [0, 494],
  },
  {
    field: "Headbutt minimum level",
    path: ["headbutt_encounters", "groups", 0, "slots", 0, "min_level"],
    accepted: [1, 100],
    rejected: [0, 101],
  },
  {
    field: "Headbutt maximum level",
    path: ["headbutt_encounters", "groups", 0, "slots", 0, "max_level"],
    accepted: [1, 100],
    rejected: [0, 101],
  },
];

describe("area detail scalar ranges", () => {
  for (const { field, path, accepted, rejected } of areaDetailBounds) {
    test(`${field} keeps its on-points and rejects its off-points`, () => {
      for (const value of accepted) {
        expect(valueAt(decodeAreaDetail(withValue(areaDetail, path, value), "area"), path)).toBe(
          value,
        );
      }
      for (const value of rejected) {
        expect(() => decodeAreaDetail(withValue(areaDetail, path, value), "area")).toThrow(
          ApiError,
        );
      }
    });
  }
});

describe("special-tree location domain", () => {
  const path = ["headbutt_encounters", "special_tree_location"];
  /** Astral-plane characters: a UTF-16 length check rejects this on-point. */
  const longest = "😀".repeat(256);

  test("keeps null, bounded locations, and valid interior characters for areas with special trees", () => {
    for (const value of [
      null,
      "x",
      longest,
      "Five trees at top of the hill.",
      "north south",
      "north~south",
      "north\u00a0south",
      "north\u200bsouth",
    ]) {
      expect(valueAt(decodeAreaDetail(withValue(areaDetail, path, value), "area"), path)).toBe(
        value,
      );
    }
  });

  test("rejects empty, padded, overlong, non-text, and missing locations", () => {
    for (const value of ["", " x", "x ", "\ufeffx", "x\ufeff", `${longest}😀`, 7, undefined]) {
      expect(() => decodeAreaDetail(withValue(areaDetail, path, value), "area")).toThrow(ApiError);
    }
  });

  test.each(["\u0000", "\u0007", "\u000a", "\u001f", "\u007f", "\u0080", "\u0085", "\u009f"])(
    "rejects control character %j in a location",
    (control) => {
      expect(() =>
        decodeAreaDetail(withValue(areaDetail, path, `north${control}south`), "area"),
      ).toThrow(ApiError);
    },
  );

  test("rejects a location for an area without special trees", () => {
    const withoutSpecialTrees = withValue(
      areaDetail,
      ["headbutt_encounters", "special_tree_count"],
      0,
    );
    expect(
      valueAt(decodeAreaDetail(withValue(withoutSpecialTrees, path, null), "area"), path),
    ).toBe(null);
    expect(() =>
      decodeAreaDetail(withValue(withoutSpecialTrees, path, "The four trees."), "area"),
    ).toThrow(ApiError);
  });
});

const locationIndexBounds: readonly Bound[] = [
  {
    field: "page id",
    path: ["pages", 0, "page_id"],
    accepted: [1, U32_MAX],
    rejected: [0, U32_MAX + 1],
  },
  {
    field: "page member area id",
    path: ["pages", 0, "area_ids", 0],
    accepted: [0, 65_535],
    rejected: [-1, 65_536],
  },
  {
    field: "section id",
    path: ["pages", 0, "sections", 0, "section_id"],
    accepted: [1, U32_MAX],
    rejected: [0, U32_MAX + 1],
  },
  {
    field: "section member area id",
    path: ["pages", 0, "sections", 0, "area_ids", 0],
    accepted: [0, 65_535],
    rejected: [-1, 65_536],
  },
  { field: "raw zone id", path: ["areas", 0, "id"], accepted: [0, 65_535], rejected: [-1, 65_536] },
];

describe("location index scalar ranges", () => {
  for (const { field, path, accepted, rejected } of locationIndexBounds) {
    test(`${field} keeps its on-points and rejects its off-points`, async () => {
      for (const value of accepted) {
        respondWith(withValue(locationIndex, path, value));
        expect(valueAt(await fetchLocations(sg), path)).toBe(value);
        mock.restore();
      }
      for (const value of rejected) {
        respondWith(withValue(locationIndex, path, value));
        await expectApiError(fetchLocations(sg));
        mock.restore();
      }
    });
  }
});

describe("location detail scalar ranges", () => {
  test("page namespace keeps its on-points and rejects its off-points", async () => {
    const path = ["page", "namespace"];
    for (const value of [0, 65_535]) {
      respondWith(withValue(locationDetail, path, value));
      expect((await fetchLocation(page, sg)).page.namespace).toBe(value);
      mock.restore();
    }
    for (const value of [-1, 65_536]) {
      respondWith(withValue(locationDetail, path, value));
      await expectApiError(fetchLocation(page, sg));
      mock.restore();
    }
  });

  test("a requested page id outside 1..u32 is rejected before any request", async () => {
    const fetchSpy = spyOn(globalThis, "fetch");
    for (const pageId of [0, U32_MAX + 1]) {
      await expectApiError(fetchLocation({ ...page, page_id: pageId }, sg));
    }
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
