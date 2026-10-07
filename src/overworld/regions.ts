import rawRegions from "./regions.json";

export interface RegionCell {
  readonly x: number;
  readonly z: number;
  readonly height: number;
  readonly zoneOffset: number;
}

export type RegionMapType = "town" | "road";
export type RegionPoint = readonly [number, number];
export type RegionRing = readonly RegionPoint[];

export interface OverworldRegion {
  readonly areaId: number;
  readonly mapType: RegionMapType;
  readonly cells: readonly RegionCell[];
  readonly polygons: readonly RegionRing[];
}

export interface OverworldRegions {
  readonly version: 1;
  readonly image: {
    readonly width: number;
    readonly height: number;
    readonly tileSize: number;
    readonly maxNativeZoom: number;
    readonly pixelsPerTile: number;
    readonly background: string;
  };
  readonly camera: {
    readonly projection: "orthographic";
    readonly pitchDegrees: number;
    readonly source: string;
  };
  readonly source: {
    readonly roms: readonly {
      readonly hack: "sacred_gold" | "storm_silver";
      readonly sha1: string;
    }[];
    readonly matrix: {
      readonly path: string;
      readonly member: number;
      readonly width: number;
      readonly height: number;
    };
    readonly zoneTable: {
      readonly path: string;
      readonly offset: number;
      readonly recordBytes: number;
    };
  };
  readonly regions: readonly OverworldRegion[];
}

function object(value: unknown, path: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(`${path} must be an object`);
  }
  return value as Record<string, unknown>;
}

function integer(value: unknown, path: string, minimum: number): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < minimum) {
    throw new Error(`${path} must be an integer at least ${String(minimum)}`);
  }
  return value;
}

function array(value: unknown, path: string): readonly unknown[] {
  if (!Array.isArray(value)) throw new Error(`${path} must be an array`);
  return value;
}

function text(value: unknown, path: string): string {
  if (typeof value !== "string" || value.length === 0)
    throw new Error(`${path} must be a non-empty string`);
  return value;
}

export function decodeOverworldRegions(value: unknown): OverworldRegions {
  const root = object(value, "regions");
  if (root["version"] !== 1) throw new Error("regions.version must be 1");
  const imageValue = object(root["image"], "regions.image");
  const image = {
    width: integer(imageValue["width"], "regions.image.width", 1),
    height: integer(imageValue["height"], "regions.image.height", 1),
    tileSize: integer(imageValue["tileSize"], "regions.image.tileSize", 1),
    maxNativeZoom: integer(imageValue["maxNativeZoom"], "regions.image.maxNativeZoom", 0),
    pixelsPerTile: integer(imageValue["pixelsPerTile"], "regions.image.pixelsPerTile", 1),
    background: imageValue["background"],
  };
  text(image.background, "regions.image.background");
  const cameraValue = object(root["camera"], "regions.camera");
  if (cameraValue["projection"] !== "orthographic") {
    throw new Error("regions.camera.projection must be orthographic");
  }
  const pitchDegrees = cameraValue["pitchDegrees"];
  if (typeof pitchDegrees !== "number" || !Number.isFinite(pitchDegrees)) {
    throw new Error("regions.camera.pitchDegrees must be finite");
  }
  const camera = {
    projection: "orthographic" as const,
    pitchDegrees,
    source: text(cameraValue["source"], "regions.camera.source"),
  };
  const sourceValue = object(root["source"], "regions.source");
  const roms: OverworldRegions["source"]["roms"][number][] = array(
    sourceValue["roms"],
    "regions.source.roms",
  ).map((entry, romIndex) => {
    const path = `regions.source.roms[${String(romIndex)}]`;
    const rom = object(entry, path);
    const hack = rom["hack"];
    if (hack !== "sacred_gold" && hack !== "storm_silver") {
      throw new Error(`${path}.hack is unknown`);
    }
    const sha1 = text(rom["sha1"], `${path}.sha1`);
    if (!/^[a-f\d]{40}$/i.test(sha1)) throw new Error(`${path}.sha1 must be a SHA-1 digest`);
    return { hack, sha1 };
  });
  const matrixValue = object(sourceValue["matrix"], "regions.source.matrix");
  const matrix = {
    path: text(matrixValue["path"], "regions.source.matrix.path"),
    member: integer(matrixValue["member"], "regions.source.matrix.member", 0),
    width: integer(matrixValue["width"], "regions.source.matrix.width", 1),
    height: integer(matrixValue["height"], "regions.source.matrix.height", 1),
  };
  const zoneTableValue = object(sourceValue["zoneTable"], "regions.source.zoneTable");
  const source = {
    roms,
    matrix,
    zoneTable: {
      path: text(zoneTableValue["path"], "regions.source.zoneTable.path"),
      offset: integer(zoneTableValue["offset"], "regions.source.zoneTable.offset", 0),
      recordBytes: integer(
        zoneTableValue["recordBytes"],
        "regions.source.zoneTable.recordBytes",
        1,
      ),
    },
  };
  const regionValues = array(root["regions"], "regions.regions");
  const ids = new Set<number>();
  const regions = regionValues.map((entry, regionIndex): OverworldRegion => {
    const path = `regions.regions[${String(regionIndex)}]`;
    const region = object(entry, path);
    const areaId = integer(region["areaId"], `${path}.areaId`, 0);
    if (areaId > 539 || ids.has(areaId))
      throw new Error(`${path}.areaId must be unique and at most 539`);
    ids.add(areaId);
    const mapType = region["mapType"];
    if (mapType !== "town" && mapType !== "road") throw new Error(`${path}.mapType is unknown`);
    const cells = array(region["cells"], `${path}.cells`).map((entryCell, cellIndex) => {
      const cellPath = `${path}.cells[${String(cellIndex)}]`;
      const cell = object(entryCell, cellPath);
      const x = integer(cell["x"], `${cellPath}.x`, 0);
      const z = integer(cell["z"], `${cellPath}.z`, 0);
      if (x >= matrix.width || z >= matrix.height) {
        throw new Error(
          `${cellPath} lies outside the ${String(matrix.width)}×${String(matrix.height)} matrix`,
        );
      }
      const height = integer(cell["height"], `${cellPath}.height`, 0);
      if (height > 0xff) throw new Error(`${cellPath}.height must fit the matrix's height byte`);
      // The matrix member's zone-id array starts after its 8-byte header
      // (width, height, two flags, prefix length, "map") with one u16 per cell.
      const zoneOffset = integer(cell["zoneOffset"], `${cellPath}.zoneOffset`, 0);
      if (zoneOffset !== 8 + 2 * (z * matrix.width + x)) {
        throw new Error(
          `${cellPath}.zoneOffset does not address cell (${String(x)}, ${String(z)})`,
        );
      }
      return { x, z, height, zoneOffset };
    });
    const polygons = array(region["polygons"], `${path}.polygons`).map(
      (entryPolygon, polygonIndex) => {
        const polygon = array(entryPolygon, `${path}.polygons[${String(polygonIndex)}]`);
        return polygon.map((entryPoint, pointIndex): RegionPoint => {
          const pointPath = `${path}.polygons[${String(polygonIndex)}][${String(pointIndex)}]`;
          const point = array(entryPoint, pointPath);
          if (point.length !== 2) throw new Error(`${pointPath} must contain two coordinates`);
          const x = integer(point[0], `${pointPath}[0]`, 0);
          const y = integer(point[1], `${pointPath}[1]`, 0);
          if (x > image.width || y > image.height)
            throw new Error(`${pointPath} is outside the image bounds`);
          return [x, y];
        });
      },
    );
    if (cells.length === 0) throw new Error(`${path}.cells must not be empty`);
    if (polygons.length === 0) throw new Error(`${path}.polygons must not be empty`);
    if (polygons.some((polygon) => polygon.length < 3)) {
      throw new Error(`${path}.polygons rings must contain at least three points`);
    }
    return { areaId, mapType, cells, polygons };
  });
  return {
    version: 1,
    image: { ...image, background: text(image.background, "regions.image.background") },
    camera,
    source,
    regions,
  };
}

export const OVERWORLD_REGIONS = decodeOverworldRegions(rawRegions);
