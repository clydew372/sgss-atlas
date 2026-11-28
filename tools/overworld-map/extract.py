"""Extract matrix-0 geometry inputs and auditable region provenance from SGSS ROMs."""

from __future__ import annotations

import hashlib
import json
import struct
from dataclasses import dataclass
from pathlib import Path

from ndspy.codeCompression import decompress
from ndspy.narc import NARC
from ndspy.rom import NintendoDSRom

import floor

ZONE_COUNT = 540
ZONE_RECORD_BYTES = 24
MATRIX_PATH = "a/0/4/1"
AREA_DATA_PATH = "a/0/4/2"
AREA_BUILD_PATH = "a/0/4/3"
MAP_TEXTURE_PATH = "a/0/4/4"
LAND_DATA_PATH = "a/0/6/5"
BUILDING_MODEL_PATH = "a/0/4/0"
BUILDING_TEXTURE_PATH = "a/0/7/0"
# Zone of the matrix's border filler cells (mountains, forest, sea edges).
ZONE_ID_EVERYWHERE = 0
# Matrix map-member value of an empty cell; such cells are skipped (README "Rebuild").
EMPTY_MAP_MEMBER = 0xFFFF
BUILDING_RECORD_BYTES = 48
# Model id of an unused building slot in a land-data record.
EMPTY_BUILDING_MODEL = 0xFFFFFFFF
# Ground SRT animations (ARC_GROUND_ANM, area_ground_anime/ground_anm.narc) and
# VRAM-transfer texture animations (ARC_FIELD_TRANS_ANIME, data/fldtanime.narc).
GROUND_ANIMATION_PATH = "a/1/4/0"
TEXTURE_TRANSFER_PATH = "a/1/3/9"
ARCHIVE_PATHS = (
    MATRIX_PATH,
    LAND_DATA_PATH,
    AREA_DATA_PATH,
    AREA_BUILD_PATH,
    MAP_TEXTURE_PATH,
    BUILDING_MODEL_PATH,
    BUILDING_TEXTURE_PATH,
    GROUND_ANIMATION_PATH,
    TEXTURE_TRANSFER_PATH,
)
# The shoreline is drawn by two field animations that fieldmap.c steps once per
# frame from map setup (FieldAnimeMain, then G3dAnime_Main). Unanimated, the
# swave_p wave strip sits at the identity texture offset, which the game never
# shows, so the render freezes both at one field frame. The frame is an
# aesthetic fit, not a game constant: see FIELD_ANIMATION_BASIS.
FIELD_ANIMATION_FRAME = 27
FIELD_ANIMATION_BASIS = {
    "kind": "aesthetic fit to a reference screenshot, not a game-derived constant",
    "method": "lowest mean absolute RGB error over two shoreline crops after per-channel gain matching",
    "reference": {
        "title": "Cherrygrove City HGSS (vanilla HeartGold/SoulSilver, not SGSS)",
        "url": "https://archives.bulbagarden.net/media/upload/b/bb/Cherrygrove_City_HGSS.png",
        "revision": "2010-01-25T00:25 (oldid 670220)",
        "sha256": "e5444bcfe9ddfe3d874c2c69a1592a7a20ea65b116f10e3fb7aab3bf59d24115",
    },
    "referenceCrops": [{"left": 180, "top": 250, "right": 300, "bottom": 310}, {"left": 370, "top": 95, "right": 480, "bottom": 285}],
    "sweep": {"frames": "0..87 step 3, plus 1, 13, 40, 70, 80", "jointPeriodFrames": 1080},
    "meanAbsoluteError": {"frame27": 14.57, "unanimated": 24.41},
}
# pokemon_gs src/fielddata/land_data/ro_list.dat (conv/make_ro_dat.rb): range-out
# filler land members, and those MPTL_IsNotGroundAnimeMap (map_tool.c) keeps
# unanimated. ro_sea (209) is animated with the loaded area's ground animation.
RANGE_OUT_MEMBERS = (208, 209, 210, 211)
RANGE_OUT_NOT_ANIMATED_MEMBERS = (208, 210, 211)
NO_GROUND_ANIMATION = 0xFFFF
TEXTURE_FORMAT_PALETTE16 = 3
TEXTURE_FORMAT_4X4 = 5
TEXTURE_MATRIX_MODE_MAYA = 0
SRT_ELEMENT_FX16 = 0x10000000
SRT_ELEMENT_CONST = 0x20000000
SRT_ELEMENT_STEP_MASK = 0xC0000000
FX_ONE = 4096
TRANSFER_RECORD_BYTES = 52
TRANSFER_NAME_BYTES = 16
RESOURCE_NAME_BYTES = 16
TRANSFER_TABLE_ENTRIES = 18
TRANSFER_END_CODE = 0xFF
MAPTYPE_SHIFT = 8
MAPTYPE_MASK = 0xF
MAPTYPE_NAMES = {0: "nowhere", 1: "town", 2: "road", 3: "cave", 4: "room", 5: "pokecen", 6: "underground"}
# MapHeader.cameraType (pokeheartgold include/map_header.h): six bits after the map type.
CAMERA_TYPE_SHIFT = 12
CAMERA_TYPE_MASK = 0x3F
# The field camera preset whose pitch, distance and field of view the render and its view mask assume.
DEFAULT_CAMERA_TYPE = 0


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
    """ARM9 offset of the one word-aligned run of ZONE_COUNT plausible zone records."""
    matches = []
    for offset in range(0, len(arm9) - ZONE_COUNT * ZONE_RECORD_BYTES + 1, 4):
        for index in range(ZONE_COUNT):
            base = offset + index * ZONE_RECORD_BYTES
            wild_table_id = arm9[base]
            is_wild_table_valid = wild_table_id == 0xFF or wild_table_id < 142
            if not is_wild_table_valid or arm9[base + 1] >= 106 or u16(arm9, base + 4) >= matrix_member_count:
                break
        else:
            matches.append(offset)
    if len(matches) != 1:
        raise ValueError(f"zone table shape must have one match; found {len(matches)} at {[hex(match) for match in matches]}")
    return matches[0]


def zone_records(arm9: bytes, offset: int) -> list[dict]:
    records = []
    for area_id in range(ZONE_COUNT):
        base = offset + area_id * ZONE_RECORD_BYTES
        flags = u32(arm9, base + 20)
        map_type_id = (flags >> MAPTYPE_SHIFT) & MAPTYPE_MASK
        records.append(
            {
                "areaId": area_id,
                "areaDataId": arm9[base + 1],
                "matrixId": u16(arm9, base + 4),
                "mapTypeId": map_type_id,
                "mapType": MAPTYPE_NAMES.get(map_type_id, "unknown"),
                "cameraType": (flags >> CAMERA_TYPE_SHIFT) & CAMERA_TYPE_MASK,
            }
        )
    return records


def require_default_camera(records: list[dict], placed_zones: set[int]) -> None:
    """Fail unless every zone placed in matrix 0 views the field through camera preset 0."""
    other = sorted(zone_id for zone_id in placed_zones if records[zone_id]["cameraType"] != DEFAULT_CAMERA_TYPE)
    if other:
        raise ValueError(f"matrix-0 zones {other} use a field camera other than preset {DEFAULT_CAMERA_TYPE}")


def sha1_file(path: Path) -> str:
    with path.open("rb") as source:
        return hashlib.file_digest(source, "sha1").hexdigest()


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


@dataclass(frozen=True)
class LandSections:
    """A land-data member's tables: tile attributes, building records, map model and BDHC floor plates."""

    attributes: bytes
    buildings: bytes
    model: bytes
    floor: bytes


def land_sections(land: bytes) -> LandSections:
    if len(land) < 16:
        raise ValueError("land-data member shorter than four length fields")
    lengths = struct.unpack_from("<4I", land, 0)
    bgs_len = u16(land, 18) + 4 if len(land) >= 20 else 0
    sections = []
    at = 16 + bgs_len
    for name, length in zip(("tile attributes", "building table", "map model", "floor plates"), lengths, strict=True):
        section = land[at : at + length]
        if len(section) != length:
            raise ValueError(f"land-data {name} section runs past the end of the member")
        sections.append(section)
        at += length
    return LandSections(*sections)


def read_buildings(table: bytes) -> list[dict]:
    """Decode a land member's building records (fx32 position and scale; rotation must be zero)."""
    buildings = []
    if len(table) % BUILDING_RECORD_BYTES != 0:
        raise ValueError(f"building table length {len(table)} is not a multiple of {BUILDING_RECORD_BYTES}")
    for index in range(len(table) // BUILDING_RECORD_BYTES):
        record = table[index * BUILDING_RECORD_BYTES : (index + 1) * BUILDING_RECORD_BYTES]
        model_id = u32(record, 0)
        position = [struct.unpack_from("<i", record, offset)[0] / FX_ONE for offset in (4, 8, 12)]
        rotations = [struct.unpack_from("<i", record, offset)[0] for offset in (16, 20, 24)]
        if any(rotations):
            raise ValueError(f"building record {index}: land-data rotation is non-zero {rotations}; map3d_object.c sets RotateFlg FALSE")
        scales = [u32(record, offset) / FX_ONE for offset in (28, 32, 36)]
        buildings.append({"modelId": model_id, "positionTiles": position, "scale": scales})
    return buildings


def locate_u16_array(arm9: bytes, values: tuple[int, ...], label: str) -> int:
    """ARM9 offset of the one occurrence of a source-declared u16 array; fails unless it is unique."""
    pattern = struct.pack(f"<{len(values)}H", *values)
    matches = []
    start = arm9.find(pattern)
    while start != -1:
        matches.append(start)
        start = arm9.find(pattern, start + 1)
    if len(matches) != 1:
        raise ValueError(f"{label} {list(values)} must occur once in ARM9; found {[hex(match) for match in matches]}")
    return matches[0]


def nitro_dict(data: bytes, base: int) -> list[tuple[str, int]]:
    """Return (name, entry offset) pairs of an NNSG3dResDict at `base`."""
    count, entries_at = data[base + 1], base + u16(data, base + 6)
    entry_bytes, names_at = u16(data, entries_at), entries_at + u16(data, entries_at + 2)
    entries = []
    for index in range(count):
        name_at = names_at + index * RESOURCE_NAME_BYTES
        name = data[name_at : name_at + RESOURCE_NAME_BYTES].rstrip(b"\0").decode("ascii")
        entries.append((name, entries_at + 4 + index * entry_bytes))
    return entries


def map_model_materials(nsbmd: bytes, label: str) -> tuple[int, list[str]]:
    """Texture-matrix mode (NNSG3dResMdlInfo.texMtxMode) and material names, in index order, of a single-model BMD0."""
    if nsbmd[:4] != b"BMD0":
        raise ValueError(f"{label}: not a BMD0 file")
    block = u32(nsbmd, 16)
    if nsbmd[block : block + 4] != b"MDL0":
        raise ValueError(f"{label}: first block is not MDL0")
    models = nitro_dict(nsbmd, block + 8)
    if len(models) != 1:
        raise ValueError(f"{label}: expected one model, found {len(models)}")
    model = block + u32(nsbmd, models[0][1])
    texture_matrix_mode = nsbmd[model + 0x16]
    materials_at = model + u32(nsbmd, model + 8)
    return texture_matrix_mode, [name for name, _ in nitro_dict(nsbmd, materials_at + 4)]


def texture_entries(btx: bytes, label: str) -> dict[str, dict]:
    """Texel offset, size, and format of each texture in a BTX0 TEX0 block (NNSG3dResTex)."""
    if btx[:4] != b"BTX0":
        raise ValueError(f"{label}: not a BTX0 file")
    block = u32(btx, 16)
    if btx[block : block + 4] != b"TEX0":
        raise ValueError(f"{label}: first block is not TEX0")
    texel_base = block + u32(btx, block + 20)
    textures = {}
    for name, entry in nitro_dict(btx, block + u16(btx, block + 14)):
        image_param = u32(btx, entry)
        texture_format = (image_param >> 26) & 7
        # 4x4-compressed texels live under tex4x4Info, not texInfo.ofsTex; no caller needs them.
        offset = None if texture_format == TEXTURE_FORMAT_4X4 else texel_base + ((image_param & 0xFFFF) << 3)
        textures[name] = {
            "name": name,
            "offset": offset,
            "width": 8 << ((image_param >> 20) & 7),
            "height": 8 << ((image_param >> 23) & 7),
            "format": texture_format,
        }
    return textures


def transfer_pattern(table: list[tuple[int, int]], frame: int) -> int | None:
    """Pattern shown after `frame` FieldAnimeMain calls (field_anime.c), or None while the map texture is untouched."""
    point, wait, pattern = 0, 0, None
    for _ in range(frame):
        if table[point][1] <= wait:
            wait = 1
            point += 1
            # The end code that follows the last pattern sends FieldAnimeMain back to entry 0.
            if point == len(table):
                point = 0
            pattern = table[point][0]
        else:
            wait += 1
    return pattern


def texture_transfers(members: list[bytes], frame: int) -> list[dict]:
    """Decode tanime.bin (FIELD_ANIME_SHEET) and resolve each animated texture's pattern at `frame`."""
    table_bin = members[0]
    count = u32(table_bin, 0)
    if len(members) != count + 1:
        raise ValueError(
            f"{TEXTURE_TRANSFER_PATH}: tanime.bin lists {count} animations but the archive has {len(members) - 1} texture members"
        )
    transfers = []
    for index in range(count):
        record = 4 + index * TRANSFER_RECORD_BYTES
        name = table_bin[record : record + TRANSFER_NAME_BYTES].rstrip(b"\0").decode("ascii")
        table = []
        for step in range(TRANSFER_TABLE_ENTRIES):
            pattern, wait = table_bin[record + TRANSFER_NAME_BYTES + 2 * step], table_bin[record + TRANSFER_NAME_BYTES + 2 * step + 1]
            if pattern == TRANSFER_END_CODE:
                break
            table.append((pattern, wait))
        # FieldAnimeMain wraps only on the end code; a table without one would make it read past AnmTbl.
        if not table or len(table) == TRANSFER_TABLE_ENTRIES:
            raise ValueError(
                f"{TEXTURE_TRANSFER_PATH}: animation {name} needs 1 to {TRANSFER_TABLE_ENTRIES - 1} patterns before its 0xff end code"
            )
        pattern = transfer_pattern(table, frame)
        if pattern is None:
            continue
        frames = list(texture_entries(members[index + 1], f"{TEXTURE_TRANSFER_PATH} member {index + 1}").values())
        if pattern >= len(frames):
            raise ValueError(f"{TEXTURE_TRANSFER_PATH}: animation {name} pattern {pattern} exceeds its {len(frames)} textures")
        transfers.append({"texture": name, "member": index + 1, "pattern": pattern, "source": frames[pattern]})
    return transfers


def apply_texture_transfers(pack: bytes, pack_id: int, members: list[bytes], transfers: list[dict]) -> bytes:
    """Overwrite texels as the VRAM transfer does: same-named texture, same size, palette untouched."""
    patched = bytearray(pack)
    textures = texture_entries(pack, f"{MAP_TEXTURE_PATH} member {pack_id}")
    for transfer in transfers:
        target = textures.get(transfer["texture"])
        if target is None:
            continue
        source = transfer["source"]
        same_shape = all(target[key] == source[key] for key in ("width", "height", "format"))
        if not same_shape or target["format"] != TEXTURE_FORMAT_PALETTE16:
            raise ValueError(
                f"{MAP_TEXTURE_PATH} member {pack_id}: {transfer['texture']} does not match transfer texture {source['name']} "
                "as a same-size palette16 texture"
            )
        size = target["width"] * target["height"] // 2
        patched[target["offset"] : target["offset"] + size] = members[transfer["member"]][source["offset"] : source["offset"] + size]
    return bytes(patched)


def srt_value(data: bytes, animation: int, element: int, frame: int, label: str) -> int:
    """Signed fx value of one NNSG3dResDictTexSRTAnmData element at `frame` (step-1 sampled or constant)."""
    flags, extra = u32(data, element), struct.unpack_from("<i", data, element + 4)[0]
    if flags & SRT_ELEMENT_CONST:
        return extra
    if flags & SRT_ELEMENT_STEP_MASK:
        raise ValueError(f"{label}: frame-stepped SRT data is not supported")
    if flags & SRT_ELEMENT_FX16:
        return struct.unpack_from("<h", data, animation + extra + 2 * frame)[0]
    return struct.unpack_from("<i", data, animation + extra + 4 * frame)[0]


def ground_animation_offsets(nsbta: bytes, member_id: int, frame: int) -> dict[str, list[float]]:
    """glTF KHR_texture_transform offsets for each material of a texture-SRT animation at `frame`.

    NitroSystem cgtool/maya.c (scale 1, rotation 0) sets the texture matrix translation to
    (-transS * width, +transT * height) texels; apicula writes glTF v = t / height, so the
    glTF offset is (-transS, +transT)."""
    label = f"{GROUND_ANIMATION_PATH} member {member_id}"
    if nsbta[:4] != b"BTA0":
        raise ValueError(f"{label}: not a BTA0 file")
    block = u32(nsbta, 16)
    if nsbta[block : block + 4] != b"SRT0":
        raise ValueError(f"{label}: first block is not SRT0")
    animations = nitro_dict(nsbta, block + 8)
    if len(animations) != 1:
        raise ValueError(f"{label}: expected one texture-SRT animation, found {len(animations)}")
    animation = block + u32(nsbta, animations[0][1])
    frames = u16(nsbta, animation + 4)
    if nsbta[animation : animation + 4] != b"M\0AT" or nsbta[animation + 7] != TEXTURE_MATRIX_MODE_MAYA:
        raise ValueError(f"{label}: expected a Maya-mode texture-SRT animation")
    sample = frame % frames
    offsets = {}
    for material, entry in nitro_dict(nsbta, animation + 8):
        scale_s, scale_t, rotation, translate_s, translate_t = (
            srt_value(nsbta, animation, entry + 8 * index, sample, f"{label} {material}") for index in range(5)
        )
        if scale_s != FX_ONE or scale_t != FX_ONE or rotation != FX_ONE << 16:
            raise ValueError(f"{label} {material}: only translation SRT animation is supported")
        offsets[material] = [-translate_s / FX_ONE, translate_t / FX_ONE]
    return offsets


def placed_zone_ids(zones: list[int], map_members: list[int]) -> set[int]:
    """Zone ids of every non-empty matrix cell."""
    return {zones[index] for index, member_id in enumerate(map_members) if member_id != EMPTY_MAP_MEMBER}


def classify_regions(scene_cells: list[dict], records: list[dict], placed_zones: set[int]) -> tuple[dict[int, dict], dict[int, str]]:
    """Split matrix-0 zones into TOWN/ROAD region cells and excluded-zone reasons."""
    regions: dict[int, dict] = {}
    excluded: dict[int, str] = {}
    for cell in scene_cells:
        zone_id = cell["zoneId"]
        zone = records[zone_id]
        if zone_id == ZONE_ID_EVERYWHERE:
            excluded[zone_id] = (
                "zone 0 is ZONE_ID_EVERYWHERE (pokemon_gs zone_id.h), the placeholder zone of border filler cells, not a location"
            )
        elif zone["matrixId"] == 0 and zone["mapType"] in ("town", "road"):
            region = regions.setdefault(zone_id, {"areaId": zone_id, "mapType": zone["mapType"], "cells": []})
            region["cells"].append({"x": cell["x"], "z": cell["z"], "height": cell["height"], "mapMember": cell["mapMember"]})
        elif zone["matrixId"] != 0:
            excluded[zone_id] = f"zone table matrix id is {zone['matrixId']}, not 0"
        else:
            excluded[zone_id] = f"zone table map type is {zone['mapType']} ({zone['mapTypeId']}), not TOWN/ROAD"
    for zone in records:
        if zone["matrixId"] == 0 and zone["areaId"] not in placed_zones:
            excluded[zone["areaId"]] = "no cells in matrix 0"
    return regions, excluded


@dataclass(frozen=True)
class RomInputs:
    roms: list[tuple[str, Path, NintendoDSRom]]
    archives: dict[str, list[bytes]]
    arm9s: list[bytes]
    zone_offset: int
    records: list[dict]


@dataclass(frozen=True)
class MatrixInputs:
    width: int
    height: int
    zones: list[int]
    heights: list[int]
    map_members: list[int]
    placed_zones: set[int]


@dataclass(frozen=True)
class AnimationInputs:
    transfers: list[dict]
    ground_animation: int
    # glTF texture offset per material name at FIELD_ANIMATION_FRAME.
    ground_offsets: dict[str, list[float]]
    range_out_offset: int
    not_animated_offset: int


@dataclass(frozen=True)
class CellExtraction:
    scene_cells: list[dict]
    building_pairs: set[tuple[int, int]]
    conversion_keys: set[tuple[int, int, int | None]]
    substitutions: list[dict]
    floors: dict[tuple[int, int], list[list[float] | None]]


def load_and_verify_roms(sacred_gold: Path, storm_silver: Path) -> RomInputs:
    rom_paths = [("sacred_gold", sacred_gold), ("storm_silver", storm_silver)]
    roms = [(hack, path, NintendoDSRom.fromFile(path)) for hack, path in rom_paths]
    archives: dict[str, list[bytes]] = {}
    for archive_path in ARCHIVE_PATHS:
        left = roms[0][2].getFileByName(archive_path)
        right = roms[1][2].getFileByName(archive_path)
        if left is None or right is None or left != right:
            raise ValueError(f"SGSS archive parity failed for {archive_path}")
        archives[archive_path] = narc_members(roms[0][2], archive_path)
    arm9s = [decompress(rom.arm9) for _, _, rom in roms]
    zone_offsets = [locate_zone_table(arm9, len(archives[MATRIX_PATH])) for arm9 in arm9s]
    if zone_offsets[0] != zone_offsets[1]:
        raise ValueError(f"zone table offset differs between ROMs: {zone_offsets}")
    table_size = ZONE_COUNT * ZONE_RECORD_BYTES
    if arm9s[0][zone_offsets[0] : zone_offsets[0] + table_size] != arm9s[1][zone_offsets[1] : zone_offsets[1] + table_size]:
        raise ValueError("SGSS zone-table bytes differ")
    records = zone_records(arm9s[0], zone_offsets[0])
    return RomInputs(roms, archives, arm9s, zone_offsets[0], records)


def read_matrix_inputs(inputs: RomInputs) -> MatrixInputs:
    matrix_members = inputs.archives[MATRIX_PATH]
    if not matrix_members:
        raise ValueError("matrix archive has no member 0")
    width, height, zones, heights, map_members = parse_matrix(matrix_members[0])
    return MatrixInputs(width, height, zones, heights, map_members, placed_zone_ids(zones, map_members))


def write_archive_parity(inputs: RomInputs, work: Path) -> None:
    table_size = ZONE_COUNT * ZONE_RECORD_BYTES
    parity_lines = [f"{path} sha256={hashlib.sha256(inputs.roms[0][2].getFileByName(path)).hexdigest()}" for path in ARCHIVE_PATHS]
    zone_table_digest = hashlib.sha256(inputs.arm9s[0][inputs.zone_offset : inputs.zone_offset + table_size]).hexdigest()
    parity_lines.append(f"arm9-zone-table offset=0x{inputs.zone_offset:x} sha256={zone_table_digest}")
    (work / "archive-parity.txt").write_text("\n".join(parity_lines) + "\n")


def prepare_animation_inputs(inputs: RomInputs, matrix: MatrixInputs, work: Path) -> AnimationInputs:
    area_members = inputs.archives[AREA_DATA_PATH]
    ground_members = inputs.archives[GROUND_ANIMATION_PATH]
    transfer_members = inputs.archives[TEXTURE_TRANSFER_PATH]
    transfers = texture_transfers(transfer_members, FIELD_ANIMATION_FRAME)
    texture_packs: dict[str, dict[str, int | None]] = {}
    for area_data_id, area_record in enumerate(area_members):
        ground_animation = u16(area_record, 4)
        if ground_animation != NO_GROUND_ANIMATION and ground_animation >= len(ground_members):
            raise ValueError(f"area data {area_data_id}: ground animation {ground_animation} is out of range")
        texture_packs[str(area_data_id)] = {
            "building": u16(area_record, 0),
            "map": u16(area_record, 2),
            "groundAnimation": None if ground_animation == NO_GROUND_ANIMATION else ground_animation,
        }
    (work / "area-textures.json").write_text(json.dumps(texture_packs, indent=2) + "\n")
    range_out_offsets = [locate_u16_array(arm9, RANGE_OUT_MEMBERS, "ro_arc_idx_list") for arm9 in inputs.arm9s]
    not_animated_offsets = [locate_u16_array(arm9, RANGE_OUT_NOT_ANIMATED_MEMBERS, "ro_arc_idx_not_anm_list") for arm9 in inputs.arm9s]
    if len(set(range_out_offsets)) != 1 or len(set(not_animated_offsets)) != 1:
        raise ValueError(f"range-out list offsets differ between ROMs: {range_out_offsets}, {not_animated_offsets}")
    for zone_id in matrix.placed_zones:
        if zone_id >= len(inputs.records):
            raise ValueError(f"matrix 0 places invalid zone id {zone_id}")
    # The game binds one ground animation, the loaded area's, to every visible block except the
    # non-animated range-out members (div_map.c, MPTL_IsNotGroundAnimeMap). One render needs one.
    referenced = {texture_packs[str(inputs.records[zone_id]["areaDataId"])]["groundAnimation"] for zone_id in matrix.placed_zones}
    matrix_ground_animations = sorted(animation for animation in referenced if animation is not None)
    if len(matrix_ground_animations) != 1:
        raise ValueError(f"matrix-0 areas must share exactly one ground animation; found {matrix_ground_animations}")
    ground_animation = matrix_ground_animations[0]
    offsets = ground_animation_offsets(ground_members[ground_animation], ground_animation, FIELD_ANIMATION_FRAME)
    write_archive_parity(inputs, work)
    return AnimationInputs(transfers, ground_animation, offsets, range_out_offsets[0], not_animated_offsets[0])


def require_ground_animation_binding(map_model: bytes, member_id: int, srt_materials: list[str]) -> None:
    label = f"{LAND_DATA_PATH} member {member_id}"
    matrix_mode, materials = map_model_materials(map_model, f"{label} map model")
    if matrix_mode != TEXTURE_MATRIX_MODE_MAYA:
        raise ValueError(f"{label}: model texMtxMode {matrix_mode} is not Maya; the SRT offset mapping assumes Maya")
    # CSTM_NNS_G3dAnmObjInit (ground_anime.c) binds SRT entry i to material i, not by name.
    if materials[: len(srt_materials)] != srt_materials:
        raise ValueError(f"{label}: materials {materials[: len(srt_materials)]} do not start with the SRT entries {srt_materials}")


def extract_building_specs(
    buildings: list[dict], cell: dict, inputs: RomInputs, area_models: dict[int, set[int]], extracted: Path
) -> tuple[list[dict], set[tuple[int, int]], list[dict]]:
    archives = inputs.archives
    area_data_id = cell["areaDataId"]
    model_set = u16(archives[AREA_DATA_PATH][area_data_id], 0)
    # An area's building textures share its model-set id.
    building_pack_id = model_set
    member_id = cell["mapMember"]
    allowed_models = area_models[model_set]
    building_pairs = set()
    substitutions = []
    building_specs = []
    for building in buildings:
        source_model_id = building["modelId"]
        if source_model_id == EMPTY_BUILDING_MODEL:
            continue
        model_id = source_model_id if source_model_id in allowed_models else 0
        if model_id != source_model_id:
            substitutions.append(
                {
                    "zoneId": cell["zoneId"],
                    "x": cell["x"],
                    "z": cell["z"],
                    "areaDataId": area_data_id,
                    "modelSet": model_set,
                    "sourceModelId": source_model_id,
                    "renderedModelId": model_id,
                }
            )
        if model_id >= len(archives[BUILDING_MODEL_PATH]):
            raise ValueError(f"land member {member_id}: invalid building model {model_id}")
        building_model_path = write_member(extracted / "building-models", model_id, archives[BUILDING_MODEL_PATH][model_id], ".nsbmd")
        building_texture_path = write_member(
            extracted / "building-textures", building_pack_id, archives[BUILDING_TEXTURE_PATH][building_pack_id], ".nsbtx"
        )
        building_pairs.add((model_id, building_pack_id))
        building_specs.append(
            {
                **building,
                "modelId": model_id,
                "sourceModelId": source_model_id,
                "modelPath": building_model_path,
                "texturePath": building_texture_path,
            }
        )
    return building_specs, building_pairs, substitutions


def extract_matrix_cells(inputs: RomInputs, matrix: MatrixInputs, animation: AnimationInputs, work: Path) -> CellExtraction:
    archives = inputs.archives
    area_members = archives[AREA_DATA_PATH]
    area_build_members = archives[AREA_BUILD_PATH]
    map_textures = archives[MAP_TEXTURE_PATH]
    building_textures = archives[BUILDING_TEXTURE_PATH]
    land_members = archives[LAND_DATA_PATH]
    transfer_members = archives[TEXTURE_TRANSFER_PATH]
    extracted = work / "inputs"
    scene_cells: list[dict] = []
    building_pairs: set[tuple[int, int]] = set()
    conversion_keys: set[tuple[int, int, int | None]] = set()
    substitutions: list[dict] = []
    area_models: dict[int, set[int]] = {}
    animated_packs: dict[int, bytes] = {}
    floors: dict[tuple[int, int], list[list[float] | None]] = {}

    for z in range(matrix.height):
        for x in range(matrix.width):
            cell_index = z * matrix.width + x
            zone_id = matrix.zones[cell_index]
            member_id = matrix.map_members[cell_index]
            if member_id == EMPTY_MAP_MEMBER:
                continue
            zone = inputs.records[zone_id]
            area_data_id = zone["areaDataId"]
            area_record = area_members[area_data_id]
            model_set, map_pack_id = u16(area_record, 0), u16(area_record, 2)
            if model_set >= len(area_build_members):
                raise ValueError(f"zone {zone_id}: area model-set id {model_set} is out of range")
            if model_set not in area_models:
                area_models[model_set] = parse_area_build_models(area_build_members[model_set], model_set)
            building_pack_id = model_set
            if map_pack_id >= len(map_textures) or building_pack_id >= len(building_textures):
                raise ValueError(f"zone {zone_id}: texture pack id out of range")
            ground_animation = None if member_id in RANGE_OUT_NOT_ANIMATED_MEMBERS else animation.ground_animation
            conversion_keys.add((member_id, map_pack_id, ground_animation))
            sections = land_sections(land_members[member_id])
            buildings, map_model = read_buildings(sections.buildings), sections.model
            floors[(x, z)] = floor.block_floors(sections.attributes, sections.floor)
            if ground_animation is not None:
                require_ground_animation_binding(map_model, member_id, list(animation.ground_offsets))
            model_path = write_member(extracted / "map-models", member_id, map_model, ".nsbmd")
            if map_pack_id not in animated_packs:
                animated_packs[map_pack_id] = apply_texture_transfers(
                    map_textures[map_pack_id], map_pack_id, transfer_members, animation.transfers
                )
            texture_path = write_member(extracted / "map-textures", map_pack_id, animated_packs[map_pack_id], ".nsbtx")
            cell = {
                "x": x,
                "z": z,
                "zoneId": zone_id,
                "height": matrix.heights[cell_index],
                "mapMember": member_id,
                "areaDataId": area_data_id,
                "groundAnimation": ground_animation,
                "mapType": zone["mapType"],
                "mapModelPath": model_path,
                "mapTexturePath": texture_path,
            }
            building_specs, cell_pairs, cell_substitutions = extract_building_specs(buildings, cell, inputs, area_models, extracted)
            cell["buildings"] = building_specs
            building_pairs.update(cell_pairs)
            substitutions.extend(cell_substitutions)
            scene_cells.append(cell)
    return CellExtraction(scene_cells, building_pairs, conversion_keys, substitutions, floors)


def field_animation_manifest(animation: AnimationInputs) -> dict:
    return {
        "frame": FIELD_ANIMATION_FRAME,
        "frameBasis": FIELD_ANIMATION_BASIS,
        "textureTransfers": [
            {
                "archive": TEXTURE_TRANSFER_PATH,
                "member": transfer["member"],
                "texture": transfer["texture"],
                "pattern": transfer["pattern"],
                "sourceTexture": transfer["source"]["name"],
            }
            for transfer in animation.transfers
        ],
        "groundAnimations": {
            str(animation.ground_animation): {
                "archive": GROUND_ANIMATION_PATH,
                "member": animation.ground_animation,
                "textureOffsets": animation.ground_offsets,
            }
        },
        "groundAnimationBinding": {
            "rule": "every cell gets the matrix areas' single ground animation except range-out members "
            "MPTL_IsNotGroundAnimeMap excludes (pokemon_gs div_map.c, map_tool.c)",
            "rangeOutMembers": {"arm9Offset": animation.range_out_offset, "values": list(RANGE_OUT_MEMBERS)},
            "notAnimatedRangeOutMembers": {"arm9Offset": animation.not_animated_offset, "values": list(RANGE_OUT_NOT_ANIMATED_MEMBERS)},
        },
    }


def write_scene_json(work: Path, matrix: MatrixInputs, cells: CellExtraction, animation: AnimationInputs) -> None:
    conversion_order = sorted(cells.conversion_keys, key=lambda key: (key[0], key[1], -1 if key[2] is None else key[2]))
    (work / "scene.json").write_text(
        json.dumps(
            {
                "matrix": {"width": matrix.width, "height": matrix.height},
                "cells": cells.scene_cells,
                "fieldAnimation": field_animation_manifest(animation),
                "conversions": {
                    "maps": [list(key) for key in conversion_order],
                    "buildings": [list(pair) for pair in sorted(cells.building_pairs)],
                },
            },
            indent=2,
        )
        + "\n"
    )


def write_standing_positions(work: Path, standing: floor.StandingPositions) -> None:
    """One [tile x, tile z, height] per line: the field-camera targets the view mask is drawn from."""
    rows = ",\n".join(f"    {json.dumps(list(position))}" for position in standing.positions)
    (work / "standing-positions.json").write_text(
        f'{{\n  "unreachablePlatelessTiles": {standing.unreachable_plateless_tiles},\n  "positions": [\n{rows}\n  ]\n}}\n'
    )


def write_extraction_reports(work: Path, excluded: dict[int, str], substitutions: list[dict]) -> None:
    (work / "excluded-zones.json").write_text(
        json.dumps([{"areaId": area_id, "reason": reason} for area_id, reason in sorted(excluded.items())], indent=2) + "\n"
    )
    (work / "building-substitutions.json").write_text(json.dumps(substitutions, indent=2) + "\n")


def ordered_regions(regions: dict[int, dict]) -> list[dict]:
    """Regions by area id, each with its cells in row-major matrix order."""
    ordered = []
    for area_id in sorted(regions):
        region = regions[area_id]
        region["cells"].sort(key=lambda cell: (cell["z"], cell["x"]))
        ordered.append(region)
    return ordered


def write_regions_json(work: Path, inputs: RomInputs, matrix: MatrixInputs, regions: list[dict], max_native_zoom: int) -> None:
    source = {
        "roms": [{"hack": hack, "sha1": sha1_file(path)} for hack, path, _ in inputs.roms],
        "matrix": {"path": MATRIX_PATH, "member": 0, "width": matrix.width, "height": matrix.height},
        "zoneTable": {"path": "arm9", "offset": inputs.zone_offset, "recordBytes": ZONE_RECORD_BYTES},
    }
    (work / "regions.json").write_text(
        json.dumps(
            {
                "image": {"width": 0, "height": 0, "tileSize": 256, "maxNativeZoom": max_native_zoom},
                "camera": {
                    "projection": "orthographic",
                    "pitchDegrees": 0x229E * 360 / 65536,
                    "source": "ROM overlay 1 +0x20B78 (angle -0x229e); pokemon_gs src/field/field_camera.dat preset 0",
                },
                "source": source,
                "regions": regions,
            },
            indent=2,
        )
        + "\n"
    )


def run_extraction(sacred_gold: Path, storm_silver: Path, work: Path, max_native_zoom: int) -> None:
    inputs = load_and_verify_roms(sacred_gold, storm_silver)
    matrix = read_matrix_inputs(inputs)
    animation = prepare_animation_inputs(inputs, matrix, work)
    require_default_camera(inputs.records, matrix.placed_zones)
    cells = extract_matrix_cells(inputs, matrix, animation, work)
    regions, excluded = classify_regions(cells.scene_cells, inputs.records, matrix.placed_zones)
    write_scene_json(work, matrix, cells, animation)
    write_extraction_reports(work, excluded, cells.substitutions)
    write_standing_positions(work, floor.standing_positions(cells.floors))
    write_regions_json(work, inputs, matrix, ordered_regions(regions), max_native_zoom)
