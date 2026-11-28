"""Independent binary fixtures for overworld extraction behavior."""

import json
import struct
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from typing import cast
from unittest import mock

from ndspy.rom import NintendoDSRom
from test_floor import bdhc, flat

import extract as ex

EMPTY = ex.EMPTY_MAP_MEMBER
# ARM9 bytes holding the two source-declared range-out member arrays once each.
RANGE_OUT_ARM9 = b"prefix" + struct.pack("<4H", 208, 209, 210, 211) + b"middle" + struct.pack("<3H", 208, 210, 211)


def matrix_bytes(width, height, zones, heights, members):
    return (
        bytes((width, height, 1, 1))
        + b"\x03map"
        + struct.pack(f"<{len(zones)}H", *zones)
        + bytes(heights)
        + struct.pack(f"<{len(members)}H", *members)
    )


# Every tile blocked, and a BDHC section with no plates.
WALLED_ATTRIBUTES = struct.pack("<H", 0x8000) * 1024
NO_FLOOR = b"BDHC" + bytes(12)


def land(*model_ids, position=(0, 0, 0), rotation_x=0, scale=(4096, 4096, 4096), attributes=WALLED_ATTRIBUTES, floor=NO_FLOOR):
    """A land-data member: tile attributes, 48-byte building records (fx32 position, rotation, scale), map model, floor."""
    records = b"".join(struct.pack("<I3i3i3I8x", model_id, *position, rotation_x, 0, 0, *scale) for model_id in model_ids)
    lengths = struct.pack("<4I", len(attributes), len(records), 8, len(floor))
    return lengths + bytes(4) + attributes + records + b"MODEL123" + floor


def world(work, members, area_data_ids, area_animations=(0,)):
    """ROM inputs for a 2x2 matrix whose cell i holds land member members[i] in road zone [2, 1, 3, 4][i].

    Every land member places buildings 7 (in the area's model set), 99 (not in it) and an empty slot;
    zones 0 and 5 are roads with no cells.
    """
    zones = [2, 1, 3, 4]
    archives = {
        ex.MATRIX_PATH: [matrix_bytes(2, 2, zones, [0, 1, 2, 3], members)],
        ex.AREA_DATA_PATH: [
            struct.pack("<3H", 0, 0, ex.NO_GROUND_ANIMATION if animation is None else animation) for animation in area_animations
        ],
        ex.AREA_BUILD_PATH: [struct.pack("<2H", 1, 7)],
        ex.MAP_TEXTURE_PATH: [b"BTX0 map pack"],
        ex.LAND_DATA_PATH: [land(7, 99, ex.EMPTY_BUILDING_MODEL)] * 210,
        ex.BUILDING_MODEL_PATH: [f"building model {model_id}".encode() for model_id in range(8)],
        ex.BUILDING_TEXTURE_PATH: [b"building texture pack"],
        ex.GROUND_ANIMATION_PATH: [b"animation0", b"animation1"],
        ex.TEXTURE_TRANSFER_PATH: [struct.pack("<I", 0)],
    }
    records = [
        {"areaId": area_id, "areaDataId": 0, "matrixId": 0, "mapType": "road", "mapTypeId": 2, "cameraType": 0} for area_id in range(6)
    ]
    for zone_id, area_data_id in zip(zones, area_data_ids, strict=True):
        records[zone_id]["areaDataId"] = area_data_id
    roms = []
    for hack in ("sacred_gold", "storm_silver"):
        path = work / f"{hack}.nds"
        path.write_bytes(hack.encode())
        roms.append((hack, path, SimpleNamespace(getFileByName=lambda _: b"archive bytes")))
    return ex.RomInputs(cast(list[tuple[str, Path, NintendoDSRom]], roms), archives, [RANGE_OUT_ARM9, RANGE_OUT_ARM9], 16, records)


def nns_parsers(matrix_mode=ex.TEXTURE_MATRIX_MODE_MAYA, materials=("water", "extra")):
    """Stand-ins for the NNS file parsers, which the fixtures' placeholder model and texture bytes cannot satisfy."""
    return mock.patch.multiple(
        ex,
        ground_animation_offsets=mock.Mock(return_value={"water": [0.0, 0.0]}),
        texture_entries=mock.Mock(return_value={}),
        map_model_materials=mock.Mock(return_value=(matrix_mode, list(materials))),
    )


class BinaryLayoutTest(unittest.TestCase):
    def test_matrix_decodes_zone_height_and_member_planes(self):
        raw = matrix_bytes(2, 2, [1, 2, 3, 4], [0, 1, 2, 3], [208, 209, 210, EMPTY])
        self.assertEqual(ex.parse_matrix(raw), (2, 2, [1, 2, 3, 4], [0, 1, 2, 3], [208, 209, 210, EMPTY]))
        valid = matrix_bytes(1, 1, [7], [0], [208])
        for malformed, message in (
            (valid[:4] + b"nope" + valid[8:], "signature"),
            (valid[:2] + bytes((2, 1)) + valid[4:], "flags"),
            (valid[:-1], "length"),
            (valid + b"x", "length"),
        ):
            with self.subTest(message=message), self.assertRaisesRegex(ValueError, message):
                ex.parse_matrix(malformed)

    def test_land_record_decodes_fixed_point_and_the_exact_model_slice(self):
        sections = ex.land_sections(land(7, position=(-4096, 8192, 12288), scale=(4096, 8192, 2048), attributes=b"AT", floor=b"FLOOR"))
        self.assertEqual((sections.attributes, sections.model, sections.floor), (b"AT", b"MODEL123", b"FLOOR"))
        self.assertEqual(
            ex.read_buildings(sections.buildings), [{"modelId": 7, "positionTiles": [-1.0, 2.0, 3.0], "scale": [1.0, 2.0, 0.5]}]
        )
        with self.assertRaisesRegex(ValueError, "rotation is non-zero"):
            ex.read_buildings(ex.land_sections(land(7, rotation_x=1)).buildings)
        with self.assertRaisesRegex(ValueError, "floor plates section runs past the end"):
            ex.land_sections(land(7)[:-1])

    def test_zone_record_flags_hold_map_type_then_camera_type(self):
        # regionNo 1, weather 0x7f, map type 2 and camera type 0x3f, then a set bit 18 (followMode).
        flags = 1 | 0x7F << 1 | 2 << ex.MAPTYPE_SHIFT | 0x3F << ex.CAMERA_TYPE_SHIFT | 1 << 18
        arm9 = bytes(ex.ZONE_RECORD_BYTES * ex.ZONE_COUNT)
        arm9 = arm9[:20] + struct.pack("<I", flags) + arm9[24:]
        record = ex.zone_records(arm9, 0)[0]
        self.assertEqual((record["mapTypeId"], record["cameraType"]), (2, 0x3F))

    def test_transfer_advances_before_selecting_and_wraps_on_the_frame_boundaries(self):
        table = [(11, 2), (22, 3)]
        self.assertEqual([ex.transfer_pattern(table, frame) for frame in (0, 2, 3, 5, 6, 8)], [None, None, 22, 22, 11, 22])


class RegionClassificationTest(unittest.TestCase):
    def test_matrix_zero_town_road_include_and_each_exclusion_has_its_reason(self):
        zone_rows = [(0, "nowhere", 0), (0, "town", 1), (0, "road", 2), (1, "town", 1), (0, "cave", 3), (0, "road", 2)]
        records = [
            {"areaId": area_id, "matrixId": matrix_id, "mapType": map_type, "mapTypeId": map_type_id}
            for area_id, (matrix_id, map_type, map_type_id) in enumerate(zone_rows)
        ]
        cell_rows = [(0, 0, 0), (1, 0, 0), (1, 1, 0), (2, 0, 1), (3, 1, 1), (4, 0, 2)]
        cells = [{"zoneId": zone, "x": x, "z": z, "height": i, "mapMember": 208 + i} for i, (zone, x, z) in enumerate(cell_rows)]
        regions, excluded = ex.classify_regions(cells, records, {0, 1, 2, 3, 4})
        self.assertEqual(set(regions), {1, 2})
        self.assertEqual(
            regions[1]["cells"], [{"x": 0, "z": 0, "height": 1, "mapMember": 209}, {"x": 1, "z": 0, "height": 2, "mapMember": 210}]
        )
        self.assertEqual(regions[2]["cells"], [{"x": 0, "z": 1, "height": 3, "mapMember": 211}])
        self.assertIn("placeholder zone", excluded[0])
        self.assertEqual(excluded[3], "zone table matrix id is 1, not 0")
        self.assertEqual(excluded[4], "zone table map type is cave (3), not TOWN/ROAD")
        self.assertEqual(excluded[5], "no cells in matrix 0")


class DefaultCameraTest(unittest.TestCase):
    def test_only_placed_zones_must_use_camera_preset_0(self):
        records = [{"cameraType": camera_type} for camera_type in (0, 4, 0, 1)]
        ex.require_default_camera(records, {0, 2})
        ex.require_default_camera(records, set())
        with self.assertRaisesRegex(ValueError, r"zones \[1, 3\] use a field camera other than preset 0"):
            ex.require_default_camera(records, {0, 1, 2, 3})


class RomParityTest(unittest.TestCase):
    @staticmethod
    def arm9(offset, changed_record=None):
        """A plausible zone table (map type town) at `offset`, surrounded by implausible 0xff filler."""
        record = bytes((0xFF, 0, 0xFF, 0xFF, 0, 0)) + b"\xff" * 14 + struct.pack("<I", 1 << ex.MAPTYPE_SHIFT)
        table = bytearray(record * 540)
        if changed_record is not None:
            struct.pack_into("<I", table, changed_record * 24 + 20, 2 << ex.MAPTYPE_SHIFT)
        return b"\xff" * offset + bytes(table) + b"\xff" * 32

    @staticmethod
    def load(left_arm9, right_arm9, archive_mismatch=False):
        files = {path: f"literal archive {path}".encode() for path in ex.ARCHIVE_PATHS}
        right_files = {**files, ex.ARCHIVE_PATHS[0]: files[ex.ARCHIVE_PATHS[0]] + b"different"} if archive_mismatch else files
        roms = {
            "left.nds": SimpleNamespace(getFileByName=files.get, arm9=b"left"),
            "right.nds": SimpleNamespace(getFileByName=right_files.get, arm9=b"right"),
        }
        with (
            mock.patch.object(ex.NintendoDSRom, "fromFile", side_effect=lambda path: roms[path.name]),
            mock.patch.object(ex, "decompress", side_effect={b"left": left_arm9, b"right": right_arm9}.get),
            mock.patch.object(ex, "narc_members", return_value=[b"matrix member"]),
        ):
            return ex.load_and_verify_roms(Path("left.nds"), Path("right.nds"))

    def test_roms_must_share_archives_and_every_zone_table_byte(self):
        left = self.arm9(16)
        for right, archive_mismatch, message in (
            (left, True, "SGSS archive parity failed"),
            (self.arm9(32), False, "zone table offset differs"),
            (self.arm9(16, changed_record=17), False, "zone-table bytes differ"),
            (self.arm9(16, changed_record=539), False, "zone-table bytes differ"),
        ):
            with self.subTest(message=message), self.assertRaisesRegex(ValueError, message):
                self.load(left, right, archive_mismatch)
        first_trailing_byte_changed = bytearray(left)
        first_trailing_byte_changed[16 + 540 * 24] ^= 1
        self.assertEqual(self.load(left, bytes(first_trailing_byte_changed)).zone_offset, 16)


class ExtractionTest(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.work = Path(directory.name)

    def extract(self, inputs):
        with nns_parsers(), mock.patch.object(ex, "load_and_verify_roms", return_value=inputs):
            ex.run_extraction(Path("sg.nds"), Path("ss.nds"), self.work, 7)

    def read(self, name):
        return json.loads((self.work / name).read_text())

    def test_run_writes_scene_reports_and_sorted_regions(self):
        # Area data 0 has no ground animation and area data 1 has animation 0; both mean the one global animation.
        inputs = world(self.work, [208, 209, 1, EMPTY], [0, 1, 0, 0], area_animations=(None, 0))
        # Land member 1, in cell (0, 1), opens its first tile onto a plate at height 8 and its second with no plate.
        attributes = struct.pack("<2H", 0, 0) + WALLED_ATTRIBUTES[4:]
        inputs.archives[ex.LAND_DATA_PATH][1] = land(7, attributes=attributes, floor=bdhc([flat(-256, -256, -240, -240, 8)], [(0, [0])]))
        self.extract(inputs)
        scene = self.read("scene.json")
        self.assertEqual([(cell["x"], cell["z"], cell["mapMember"]) for cell in scene["cells"]], [(0, 0, 208), (1, 0, 209), (0, 1, 1)])
        self.assertEqual(scene["conversions"], {"maps": [[1, 0, 0], [208, 0, None], [209, 0, 0]], "buildings": [[0, 0], [7, 0]]})
        self.assertEqual([building["modelId"] for building in scene["cells"][0]["buildings"]], [7, 0])
        self.assertEqual((self.work / "inputs/map-models/0208.nsbmd").read_bytes(), b"MODEL123")
        self.assertEqual(
            self.read("building-substitutions.json")[0],
            {"zoneId": 2, "x": 0, "z": 0, "areaDataId": 0, "modelSet": 0, "sourceModelId": 99, "renderedModelId": 0},
        )
        self.assertEqual([zone["areaId"] for zone in self.read("excluded-zones.json")], [0, 4, 5])
        self.assertEqual(self.read("area-textures.json")["1"], {"building": 0, "map": 0, "groundAnimation": 0})
        regions = self.read("regions.json")
        self.assertEqual(regions["source"]["zoneTable"], {"path": "arm9", "offset": 16, "recordBytes": 24})
        self.assertEqual(
            [(region["areaId"], region["cells"][0]["x"], region["cells"][0]["z"]) for region in regions["regions"]],
            [(1, 1, 0), (2, 0, 0), (3, 0, 1)],
        )
        standing = (self.work / "standing-positions.json").read_text()
        self.assertEqual(json.loads(standing), {"unreachablePlatelessTiles": 0, "positions": [[0, 32, 8.0], [1, 32, 8.0]]})
        self.assertIn("\n    [0, 32, 8.0],\n    [1, 32, 8.0]\n", standing)

    def test_animation_checks_fail_in_order_and_write_only_what_preceded_them(self):
        cases = (
            # Two distinct non-null area animations cannot share one render.
            ([0, 1], (0, 1), 0, RANGE_OUT_ARM9, "share exactly one ground animation", True),
            # The transfer table is read first; area 0's out-of-range animation 99 is never reached.
            ([0, 0], (99,), 1, RANGE_OUT_ARM9, "lists 1 animations", False),
            ([0, 0], (0,), 0, b"no declared arrays", "ro_arc_idx_list", True),
        )
        for area_data_ids, area_animations, transfer_count, arm9, message, writes_area_textures in cases:
            with self.subTest(message=message):
                for name in ("area-textures.json", "archive-parity.txt"):
                    (self.work / name).unlink(missing_ok=True)
                inputs = world(self.work, [1, 2, EMPTY, EMPTY], [*area_data_ids, 0, 0], area_animations)
                inputs.archives[ex.TEXTURE_TRANSFER_PATH] = [struct.pack("<I", transfer_count)]
                inputs.arm9s[:] = [arm9, arm9]
                with nns_parsers(), self.assertRaisesRegex(ValueError, message):
                    ex.prepare_animation_inputs(inputs, ex.read_matrix_inputs(inputs), self.work)
                self.assertEqual((self.work / "area-textures.json").exists(), writes_area_textures)
                self.assertFalse((self.work / "archive-parity.txt").exists())
        self.assertEqual(
            (self.work / "area-textures.json").read_text(),
            '{\n  "0": {\n    "building": 0,\n    "map": 0,\n    "groundAnimation": 0\n  }\n}\n',
        )

    def test_binding_requires_maya_mode_and_leading_srt_materials(self):
        for matrix_mode, materials, message in ((1, ["water"], "not Maya"), (0, ["extra", "water"], "do not start with the SRT entries")):
            with self.subTest(message=message), nns_parsers(matrix_mode, materials), self.assertRaisesRegex(ValueError, message):
                ex.require_ground_animation_binding(b"map", 209, ["water"])
        with nns_parsers(0, ["water", "extra"]):
            ex.require_ground_animation_binding(b"map", 209, ["water"])

    def test_a_bad_later_binding_keeps_earlier_member_files_and_skips_its_own(self):
        inputs = world(self.work, [208, 209, EMPTY, EMPTY], [0, 0, 0, 0])
        animation = ex.AnimationInputs([], 0, {"water": [0.0, 0.0]}, 100, 200)
        with nns_parsers(matrix_mode=1, materials=["wrong"]), self.assertRaisesRegex(ValueError, "not Maya"):
            ex.extract_matrix_cells(inputs, ex.read_matrix_inputs(inputs), animation, self.work)
        self.assertEqual((self.work / "inputs/map-models/0208.nsbmd").read_bytes(), b"MODEL123")
        self.assertFalse((self.work / "inputs/map-models/0209.nsbmd").exists())


if __name__ == "__main__":
    unittest.main()
