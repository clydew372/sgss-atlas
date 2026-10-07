import { describe, expect, test } from "bun:test";
import { decodeOverworldRegions } from "./regions";

const document = {
  version: 1,
  image: {
    width: 256,
    height: 256,
    tileSize: 256,
    maxNativeZoom: 0,
    pixelsPerTile: 16,
    background: "#1f2328",
  },
  camera: { projection: "orthographic", pitchDegrees: 48.68, source: "test camera" },
  source: {
    roms: [{ hack: "sacred_gold", sha1: "0123456789abcdef0123456789abcdef01234567" }],
    matrix: { path: "a/0/4/1", member: 0, width: 47, height: 17 },
    zoneTable: { path: "arm9", offset: 0, recordBytes: 24 },
  },
  regions: [
    {
      areaId: 33,
      mapType: "road",
      cells: [{ x: 1, z: 2, height: 0, zoneOffset: 198 }],
      polygons: [
        [
          [1, 2],
          [3, 4],
          [5, 6],
        ],
      ],
    },
  ],
};

describe("overworld region decoder", () => {
  test("rejects a ring with fewer than three points", () => {
    expect(() =>
      decodeOverworldRegions({
        ...document,
        regions: [
          {
            ...document.regions[0],
            polygons: [
              [
                [1, 2],
                [3, 4],
              ],
            ],
          },
        ],
      }),
    ).toThrow("at least three points");
  });

  test("rejects a zone offset that addresses a different matrix cell", () => {
    expect(() =>
      decodeOverworldRegions({
        ...document,
        regions: [{ ...document.regions[0], cells: [{ x: 1, z: 2, height: 0, zoneOffset: 200 }] }],
      }),
    ).toThrow("does not address cell (1, 2)");
  });

  test("rejects a cell beyond the matrix's last column", () => {
    expect(() =>
      decodeOverworldRegions({
        ...document,
        regions: [{ ...document.regions[0], cells: [{ x: 47, z: 0, height: 0, zoneOffset: 102 }] }],
      }),
    ).toThrow("outside the 47×17 matrix");
  });
});
