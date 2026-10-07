#!/usr/bin/env python3
"""Extract matrix-0 geometry inputs and auditable region provenance from SGSS ROMs."""
from __future__ import annotations

import argparse
import hashlib
import json
import struct
import sys
from pathlib import Path

from ndspy.codeCompression import decompress
from ndspy.narc import NARC
from ndspy.rom import NintendoDSRom

ZONE_COUNT = 540
ZONE_RECORD_BYTES = 24
MATRIX_PATH = "a/0/4/1"
AREA_BUILD_PATH = "a/0/4/3"
# Zone of the matrix's border filler cells (mountains, forest, sea edges).
ZONE_ID_EVERYWHERE = 0
ARCHIVE_PATHS = ("a/0/4/1", "a/0/6/5", "a/0/4/2", "a/0/4/3", "a/0/4/4", "a/0/4/0", "a/0/7/0")
MAPTYPE_SHIFT = 8
MAPTYPE_MASK = 0xF
MAPTYPE_NAMES = {0: "nowhere", 1: "town", 2: "road", 3: "cave", 4: "room", 5: "pokecen", 6: "underground"}


def u16(data: bytes, offset: int) -> int:
    return struct.unpack_from("<H", data, offset)[0]


def u32(data: bytes, offset: int) -> int:
    return struct.unpack_from("<I", data, offset)[0]


def narc_members(rom: NintendoDSRom, path: str) -> list[bytes]:
    raw = rom.getFileByName(path)
    if raw is None:
        raise ValueError(f"ROM is missing archive {path}")
    return NARC(raw).files


def locate_zone_table(arm9: bytes, matrix_member_count: int) -> int:
    matches = []
    for offset in range(0, len(arm9) - ZONE_COUNT * ZONE_RECORD_BYTES + 1, 4):
        plausible = True
        for index in range(ZONE_COUNT):
            base = offset + index * ZONE_RECORD_BYTES
            wild_table_id = arm9[base]
            if (wild_table_id != 0xFF and wild_table_id >= 142) or arm9[base + 1] >= 106 or u16(arm9, base + 4) >= matrix_member_count:
                plausible = False
                break
        if plausible:
            matches.append(offset)
    if len(matches) != 1:
        raise ValueError(f"zone table shape must have one match; found {len(matches)} at {[hex(v) for v in matches]}")
    return matches[0]


def zone_records(arm9: bytes, offset: int) -> list[dict]:
    records = []
    for area_id in range(ZONE_COUNT):
        base = offset + area_id * ZONE_RECORD_BYTES
        flags = u32(arm9, base + 20)
        records.append({"areaId": area_id, "areaDataId": arm9[base + 1], "matrixId": u16(arm9, base + 4), "mapTypeId": (flags >> MAPTYPE_SHIFT) & MAPTYPE_MASK, "mapType": MAPTYPE_NAMES.get((flags >> MAPTYPE_SHIFT) & MAPTYPE_MASK, "unknown")})
    return records


def sha1_file(path: Path) -> str:
    digest = hashlib.sha1()
    with path.open("rb") as source:
        for block in iter(lambda: source.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def parse_matrix(raw: bytes) -> tuple[int, int, list[int], list[int], list[int]]:
    if len(raw) < 8 or raw[4:8] != b"\x03map":
        raise ValueError("matrix 0 header is not the expected 3-byte 'map' signature")
    if raw[2] != 1 or raw[3] != 1:
        raise ValueError(f"matrix 0 requires zone/height flags 1/1, got {raw[2]}/{raw[3]}")
    width, height = raw[0], raw[1]
    cells = width * height
    expected_length = 8 + 5 * cells
    if len(raw) != expected_length:
        raise ValueError(f"matrix 0 length {len(raw)} does not match expected {expected_length}")
    zones_at = 8
    heights_at = zones_at + cells * 2
    members_at = heights_at + cells
    zones = list(struct.unpack_from(f"<{cells}H", raw, zones_at))
    heights = list(raw[heights_at:members_at])
    members = list(struct.unpack_from(f"<{cells}H", raw, members_at))
    return width, height, zones, heights, members


def parse_area_build_models(raw: bytes, area_data_id: int) -> set[int]:
    if len(raw) < 2:
        raise ValueError(f"area {area_data_id}: build-model list is shorter than its u16 count")
    count = u16(raw, 0)
    expected_length = 2 + count * 2
    if len(raw) != expected_length:
        raise ValueError(f"area {area_data_id}: build-model list length {len(raw)} does not match count {count}")
    return set(struct.unpack_from(f"<{count}H", raw, 2))


def write_member(directory: Path, member_id: int, data: bytes, suffix: str) -> str:
    directory.mkdir(parents=True, exist_ok=True)
    path = directory / f"{member_id:04d}{suffix}"
    path.write_bytes(data)
    return str(path)


def read_land(land: bytes) -> tuple[list[dict], bytes]:
    if len(land) < 16:
        raise ValueError("land-data member shorter than four length fields")
    permissions_len, buildings_len, model_len, bdhc_len = struct.unpack_from("<4I", land, 0)
    bgs_len = u16(land, 18) + 4 if len(land) >= 20 else 0
    model_at = 16 + bgs_len + permissions_len + buildings_len
    model = land[model_at:model_at + model_len]
    if len(model) != model_len:
        raise ValueError("land-data map model exceeds member bounds")
    building_at = 16 + bgs_len + permissions_len
    buildings = []
    if buildings_len % 48 != 0:
        raise ValueError(f"building table length {buildings_len} is not a multiple of 48")
    for index in range(buildings_len // 48):
        record = land[building_at + index * 48:building_at + (index + 1) * 48]
        model_id = u32(record, 0)
        x = struct.unpack_from("<i", record, 4)[0] / 4096
        y = struct.unpack_from("<i", record, 8)[0] / 4096
        z = struct.unpack_from("<i", record, 12)[0] / 4096
        rotations = [struct.unpack_from("<i", record, offset)[0] for offset in (16, 20, 24)]
        if any(rotations):
            raise ValueError(f"building record {index}: land-data rotation is non-zero {rotations}; map3d_object.c sets RotateFlg FALSE")
        scales = [u32(record, offset) / 4096.0 for offset in (28, 32, 36)]
        buildings.append({"modelId": model_id, "positionTiles": [x, y, z], "scale": scales})
    return buildings, model


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--sacred-gold", type=Path, required=True)
    parser.add_argument("--storm-silver", type=Path, required=True)
    parser.add_argument("--work", type=Path, required=True)
    parser.add_argument("--regions", type=Path, required=True)
    parser.add_argument("--max-native-zoom", type=int, default=7)
    args = parser.parse_args()
    args.work.mkdir(parents=True, exist_ok=True)
    roms = [("sacred_gold", args.sacred_gold), ("storm_silver", args.storm_silver)]
    loaded = [(hack, path, NintendoDSRom.fromFile(path)) for hack, path in roms]
    archives: dict[str, list[bytes]] = {}
    for archive_path in ARCHIVE_PATHS:
        left = loaded[0][2].getFileByName(archive_path)
        right = loaded[1][2].getFileByName(archive_path)
        if left is None or right is None or left != right:
            raise ValueError(f"SGSS archive parity failed for {archive_path}")
        archives[archive_path] = narc_members(loaded[0][2], archive_path)
    arm9s = [decompress(rom.arm9) for _, _, rom in loaded]
    zone_offsets = [locate_zone_table(arm9, len(archives[MATRIX_PATH])) for arm9 in arm9s]
    if zone_offsets[0] != zone_offsets[1]:
        raise ValueError(f"zone table offset differs between ROMs: {zone_offsets}")
    table_size = ZONE_COUNT * ZONE_RECORD_BYTES
    if arm9s[0][zone_offsets[0]:zone_offsets[0] + table_size] != arm9s[1][zone_offsets[1]:zone_offsets[1] + table_size]:
        raise ValueError("SGSS zone-table bytes differ")
    records = zone_records(arm9s[0], zone_offsets[0])
    matrix_members = archives[MATRIX_PATH]
    if not matrix_members:
        raise ValueError("matrix archive has no member 0")
    width, height, zones, heights, map_members = parse_matrix(matrix_members[0])
    print(f"Zone table: arm9+0x{zone_offsets[0]:x}, {ZONE_COUNT} records x {ZONE_RECORD_BYTES} bytes; map type flags word +0x14 bits 8..11 (sgss-data/crates/extract/src/areas.rs:87-103; DSPRE ROMFiles/MapHeader.cs HeaderHGSS)")
    empty_zone_values = sorted({zones[index] for index, member_id in enumerate(map_members) if member_id == 0xFFFF})
    print(f"Matrix 0: {width}x{height}; empty map-member encoding is 0xffff; empty-cell zone values are {empty_zone_values}")
    nonzero_heights = sorted(set(value for value in heights if value != 0))
    print(f"Matrix heights: {len(nonzero_heights)} distinct non-zero values {nonzero_heights}; worldmap.c stores one byte per cell and div_map.c applies height * HARF_GRID_SIZE where ONE_GRID_SIZE=16, so height levels are 8 world units each")

    area_members = archives["a/0/4/2"]
    area_build_members = archives[AREA_BUILD_PATH]
    map_textures = archives["a/0/4/4"]
    building_textures = archives["a/0/7/0"]
    land_members = archives["a/0/6/5"]
    texture_packs = {}
    for area_data_id, area_record in enumerate(area_members):
        texture_packs[str(area_data_id)] = {"building": u16(area_record, 0), "map": u16(area_record, 2)}
    (args.work / "area-textures.json").write_text(json.dumps(texture_packs, indent=2) + "\n")
    parity_lines = []
    for archive_path in ARCHIVE_PATHS:
        parity_lines.append(f"{archive_path} sha256={hashlib.sha256(loaded[0][2].getFileByName(archive_path)).hexdigest()}")
    parity_lines.append(f"arm9-zone-table offset=0x{zone_offsets[0]:x} sha256={hashlib.sha256(arm9s[0][zone_offsets[0]:zone_offsets[0] + ZONE_COUNT * ZONE_RECORD_BYTES]).hexdigest()}")
    (args.work / "archive-parity.txt").write_text("\n".join(parity_lines) + "\n")
    extracted = args.work / "inputs"
    scene_cells = []
    regions: dict[int, dict] = {}
    excluded: dict[int, str] = {}
    building_pairs: set[tuple[int, int]] = set()
    conversion_pairs: set[tuple[int, int]] = set()
    substitutions = []
    area_models = {}

    for z in range(height):
        for x in range(width):
            i = z * width + x
            zone_id = zones[i]
            member_id = map_members[i]
            if member_id == 0xFFFF:
                continue
            zone = records[zone_id] if zone_id < len(records) else None
            if zone is None:
                raise ValueError(f"matrix cell ({x},{z}) has invalid zone id {zone_id}")
            area_data_id = zone["areaDataId"]
            area_record = area_members[area_data_id]
            model_set, map_pack_id = u16(area_record, 0), u16(area_record, 2)
            if model_set >= len(area_build_members):
                raise ValueError(f"zone {zone_id}: area model-set id {model_set} is out of range")
            if model_set not in area_models:
                area_models[model_set] = parse_area_build_models(area_build_members[model_set], model_set)
            allowed_models = area_models[model_set]
            building_pack_id = model_set
            if map_pack_id >= len(map_textures) or building_pack_id >= len(building_textures):
                raise ValueError(f"zone {zone_id}: texture pack id out of range")
            map_pair = (member_id, map_pack_id)
            conversion_pairs.add(map_pair)
            map_path = write_member(extracted / "maps", member_id, land_members[member_id], ".land")
            _, map_model = read_land(land_members[member_id])
            model_path = write_member(extracted / "map-models", member_id, map_model, ".nsbmd")
            texture_path = write_member(extracted / "map-textures", map_pack_id, map_textures[map_pack_id], ".nsbtx")
            buildings, _ = read_land(land_members[member_id])
            building_specs = []
            for building in buildings:
                source_model_id = building["modelId"]
                if source_model_id == 0xFFFFFFFF:
                    continue
                model_id = source_model_id if source_model_id in allowed_models else 0
                if model_id != source_model_id:
                    substitutions.append({"zoneId": zone_id, "x": x, "z": z, "areaDataId": area_data_id, "modelSet": model_set, "sourceModelId": source_model_id, "renderedModelId": model_id})
                if model_id >= len(archives["a/0/4/0"]):
                    raise ValueError(f"land member {member_id}: invalid building model {model_id}")
                building_model = archives["a/0/4/0"][model_id]
                building_model_path = write_member(extracted / "building-models", model_id, building_model, ".nsbmd")
                building_texture_path = write_member(extracted / "building-textures", building_pack_id, building_textures[building_pack_id], ".nsbtx")
                building_pairs.add((model_id, building_pack_id))
                building_specs.append({**building, "modelId": model_id, "sourceModelId": source_model_id, "modelPath": building_model_path, "texturePath": building_texture_path})
            cell = {"x": x, "z": z, "zoneId": zone_id, "height": heights[i], "mapMember": member_id, "areaDataId": area_data_id, "mapType": zone["mapType"], "mapModelPath": model_path, "mapTexturePath": texture_path, "buildings": building_specs}
            scene_cells.append(cell)
            if zone_id == ZONE_ID_EVERYWHERE:
                excluded[zone_id] = "zone 0 is ZONE_ID_EVERYWHERE (pokemon_gs zone_id.h), the placeholder zone of border filler cells, not a location"
            elif zone["matrixId"] == 0 and zone["mapType"] in ("town", "road"):
                region = regions.setdefault(zone_id, {"areaId": zone_id, "mapType": zone["mapType"], "cells": []})
                region["cells"].append({"x": x, "z": z, "height": heights[i], "mapMember": member_id, "zoneOffset": 8 + i * 2})
            else:
                if zone["matrixId"] != 0:
                    reason = f"zone table matrix id is {zone['matrixId']}, not 0"
                else:
                    reason = f"zone table map type is {zone['mapType']} ({zone['mapTypeId']}), not TOWN/ROAD"
                excluded[zone_id] = reason
    placed_zones = set(zones[index] for index, member_id in enumerate(map_members) if member_id != 0xFFFF)
    for zone in records:
        if zone["matrixId"] == 0 and zone["areaId"] not in placed_zones:
            excluded[zone["areaId"]] = "no cells in matrix 0"
    for area_id, reason in sorted(excluded.items()):
        print(f"Excluded matrix-0 zone {area_id}: {reason}")

    for member_id, pack_id in sorted(conversion_pairs):
        print(f"Map conversion required: member={member_id} texturePack={pack_id}")
    for model_id, pack_id in sorted(building_pairs):
        print(f"Building conversion required: model={model_id} texturePack={pack_id}")
    (args.work / "scene.json").write_text(json.dumps({"matrix": {"width": width, "height": height}, "cells": scene_cells, "conversions": {"maps": [list(p) for p in sorted(conversion_pairs)], "buildings": [list(p) for p in sorted(building_pairs)]}}, indent=2) + "\n")
    regions_out = []
    for area_id in sorted(regions):
        region = regions[area_id]
        region["cells"].sort(key=lambda cell: (cell["z"], cell["x"]))
        regions_out.append(region)
    (args.work / "excluded-zones.json").write_text(json.dumps([{"areaId": area_id, "reason": reason} for area_id, reason in sorted(excluded.items())], indent=2) + "\n")
    (args.work / "building-substitutions.json").write_text(json.dumps(substitutions, indent=2) + "\n")
    args.regions.parent.mkdir(parents=True, exist_ok=True)
    source = {"roms": [{"hack": hack, "sha1": sha1_file(path)} for hack, path, _ in loaded], "matrix": {"path": MATRIX_PATH, "member": 0, "width": width, "height": height}, "zoneTable": {"path": "arm9", "offset": zone_offsets[0], "recordBytes": ZONE_RECORD_BYTES}}
    args.regions.write_text(json.dumps({"version": 1, "image": {"width": 0, "height": 0, "tileSize": 256, "maxNativeZoom": args.max_native_zoom, "pixelsPerTile": 16, "background": "#1f2328"}, "camera": {"projection": "orthographic", "pitchDegrees": 0x229e * 360 / 65536, "source": "ROM overlay 1 +0x20B78 (angle -0x229e); pokemon_gs src/field/field_camera.dat preset 0"}, "source": source, "regions": regions_out}, indent=2) + "\n")
    print(f"Scene cells: {len(scene_cells)}; regions: {len(regions_out)}; excluded zones: {len(excluded)}")


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        print(f"extract.py: {error}", file=sys.stderr)
        raise
