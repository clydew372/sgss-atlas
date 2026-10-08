"""Independent binary fixtures for overworld extraction behavior."""

import json
import struct
import tempfile
import unittest
from contextlib import nullcontext
from pathlib import Path
from typing import cast
from unittest import mock

from ndspy.rom import NintendoDSRom

import extract as ex


class MatrixFixtureTest(unittest.TestCase):
    def test_literal_matrix_decodes_zone_height_and_member_planes(self):
        raw = (
            bytes((2, 2, 1, 1))
            + b"\x03map"
            + struct.pack("<4H", 1, 2, 3, 4)
            + bytes((0, 1, 2, 3))
            + struct.pack("<4H", 208, 209, 210, 0xFFFF)
        )
        self.assertEqual(ex.parse_matrix(raw), (2, 2, [1, 2, 3, 4], [0, 1, 2, 3], [208, 209, 210, 0xFFFF]))

    def test_bad_signature_flags_truncation_and_trailing_bytes_are_rejected(self):
        valid = bytes((1, 1, 1, 1)) + b"\x03map" + struct.pack("<H", 7) + bytes((0,)) + struct.pack("<H", 208)
        for malformed, message in (
            (valid[:4] + b"nope" + valid[8:], "signature"),
            (valid[:2] + bytes((2, 1)) + valid[4:], "flags"),
            (valid[:-1], "length"),
            (valid + b"x", "length"),
        ):
            with self.subTest(message=message), self.assertRaisesRegex(ValueError, message):
                ex.parse_matrix(malformed)


class LandFixtureTest(unittest.TestCase):
    @staticmethod
    def literal_land(rotation_x=0):
        record = bytearray(48)
        struct.pack_into("<I", record, 0, 7)
        struct.pack_into("<3i", record, 4, -4096, 8192, 12288)
        struct.pack_into("<3i", record, 16, rotation_x, 0, 0)
        struct.pack_into("<3I", record, 28, 4096, 8192, 2048)
        header = struct.pack("<4I", 0, len(record), 8, 0)
        return header + b"\0\0\0\0" + bytes(record) + b"MODEL123"

    def test_literal_land_record_decodes_fixed_point_and_exact_model_slice(self):
        buildings, model = ex.read_land(self.literal_land())
        self.assertEqual(buildings, [{"modelId": 7, "positionTiles": [-1.0, 2.0, 3.0], "scale": [1.0, 2.0, 0.5]}])
        self.assertEqual(model, b"MODEL123")

    def test_nonzero_building_rotation_is_not_discarded(self):
        with self.assertRaisesRegex(ValueError, "rotation is non-zero"):
            ex.read_land(self.literal_land(rotation_x=1))


class TransferTimingTest(unittest.TestCase):
    def test_advancement_precedes_selection_and_wraps_on_the_literal_frame_boundaries(self):
        table = [(11, 2), (22, 3)]
        self.assertEqual(ex.transfer_pattern(table, 0), None)
        self.assertEqual(ex.transfer_pattern(table, 2), None)
        self.assertEqual(ex.transfer_pattern(table, 3), 22)
        self.assertEqual(ex.transfer_pattern(table, 5), 22)
        self.assertEqual(ex.transfer_pattern(table, 6), 11)
        self.assertEqual(ex.transfer_pattern(table, 8), 22)


class RegionClassificationTest(unittest.TestCase):
    def test_matrix_zero_town_road_include_and_each_exclusion_has_its_reason(self):
        records = [
            {"areaId": 0, "matrixId": 0, "mapType": "nowhere", "mapTypeId": 0},
            {"areaId": 1, "matrixId": 0, "mapType": "town", "mapTypeId": 1},
            {"areaId": 2, "matrixId": 0, "mapType": "road", "mapTypeId": 2},
            {"areaId": 3, "matrixId": 1, "mapType": "town", "mapTypeId": 1},
            {"areaId": 4, "matrixId": 0, "mapType": "cave", "mapTypeId": 3},
            {"areaId": 5, "matrixId": 0, "mapType": "road", "mapTypeId": 2},
        ]
        scene_cells = [
            {"zoneId": 0, "x": 0, "z": 0, "height": 0, "mapMember": 208},
            {"zoneId": 1, "x": 0, "z": 0, "height": 1, "mapMember": 209},
            {"zoneId": 1, "x": 1, "z": 0, "height": 2, "mapMember": 210},
            {"zoneId": 2, "x": 0, "z": 1, "height": 3, "mapMember": 211},
            {"zoneId": 3, "x": 1, "z": 1, "height": 4, "mapMember": 212},
            {"zoneId": 4, "x": 0, "z": 2, "height": 5, "mapMember": 213},
        ]
        regions, excluded = ex.classify_regions(scene_cells, records, {0, 1, 2, 3, 4}, 2)
        self.assertEqual(set(regions), {1, 2})
        self.assertEqual(
            regions[1]["cells"],
            [
                {"x": 0, "z": 0, "height": 1, "mapMember": 209, "zoneOffset": 8},
                {"x": 1, "z": 0, "height": 2, "mapMember": 210, "zoneOffset": 10},
            ],
        )
        self.assertEqual(
            regions[2]["cells"],
            [{"x": 0, "z": 1, "height": 3, "mapMember": 211, "zoneOffset": 12}],
        )
        self.assertIn("placeholder zone", excluded[0])
        self.assertEqual(excluded[3], "zone table matrix id is 1, not 0")
        self.assertEqual(excluded[4], "zone table map type is cave (3), not TOWN/ROAD")
        self.assertEqual(excluded[5], "no cells in matrix 0")


class RomParityTest(unittest.TestCase):
    @staticmethod
    def literal_arm9(offset, changed_record=None):
        zone_count, record_bytes = 540, 24
        table = bytearray(b"\xff" * (zone_count * record_bytes))
        for area_id in range(zone_count):
            base = area_id * record_bytes
            table[base] = 0xFF
            table[base + 1] = 0
            struct.pack_into("<H", table, base + 4, 0)
            struct.pack_into("<H", table, base + 8, 0xFFFF)
            struct.pack_into("<I", table, base + 20, 1 << ex.MAPTYPE_SHIFT)
        if changed_record is not None:
            struct.pack_into(
                "<I",
                table,
                changed_record * record_bytes + 20,
                2 << ex.MAPTYPE_SHIFT,
            )
        arm9 = bytearray(b"\xff" * (offset + len(table) + 32))
        arm9[offset : offset + len(table)] = table
        return bytes(arm9)

    @staticmethod
    def run_loader(left_arm9, right_arm9, archive_mismatch=False):
        raw_archives = {path: f"literal archive {path}".encode() for path in ex.ARCHIVE_PATHS}
        left_files = dict(raw_archives)
        right_files = dict(raw_archives)
        if archive_mismatch:
            right_files[ex.ARCHIVE_PATHS[0]] += b"different"

        class Rom:
            def __init__(self, files, arm9):
                self.files = files
                self.arm9 = arm9

            def getFileByName(self, path):
                return self.files.get(path)

        roms = {
            "left.nds": Rom(left_files, b"left-compressed"),
            "right.nds": Rom(right_files, b"right-compressed"),
        }
        with (
            mock.patch.object(ex.NintendoDSRom, "fromFile", side_effect=lambda path: roms[path.name]),
            mock.patch.object(
                ex,
                "decompress",
                side_effect=lambda data: {
                    b"left-compressed": left_arm9,
                    b"right-compressed": right_arm9,
                }[data],
            ),
            mock.patch.object(ex, "narc_members", side_effect=lambda rom, path: [b"matrix member"]),
        ):
            return ex.load_and_verify_roms(Path("left.nds"), Path("right.nds"))

    def test_archive_mismatch_is_rejected_using_literal_archive_bytes(self):
        left = self.literal_arm9(16)
        with self.assertRaisesRegex(ValueError, "SGSS archive parity failed"):
            self.run_loader(left, left, archive_mismatch=True)

    def test_zone_table_offsets_are_located_from_literal_arm9_bytes(self):
        with self.assertRaisesRegex(ValueError, "zone table offset differs"):
            self.run_loader(self.literal_arm9(16), self.literal_arm9(32))

    def test_equal_offset_but_different_zone_table_bytes_are_rejected(self):
        left = self.literal_arm9(16)
        right = self.literal_arm9(16, changed_record=17)
        with self.assertRaisesRegex(ValueError, "zone-table bytes differ"):
            self.run_loader(left, right)

    def test_final_zone_record_differs_but_first_trailing_arm9_byte_is_outside_parity(self):
        left = self.literal_arm9(16)
        with self.assertRaisesRegex(ValueError, "zone-table bytes differ"):
            self.run_loader(left, self.literal_arm9(16, changed_record=539))

        right = bytearray(left)
        right[16 + 540 * 24] ^= 1
        inputs = self.run_loader(left, bytes(right))
        self.assertEqual(inputs.zone_offset, 16)


def _land_with_buildings(model_ids):
    building_records = bytearray()
    for model_id in model_ids:
        record = bytearray(48)
        struct.pack_into("<I", record, 0, model_id)
        struct.pack_into("<3i", record, 4, 0, 0, 0)
        struct.pack_into("<3I", record, 28, 4096, 4096, 4096)
        building_records.extend(record)
    return struct.pack("<4I", 0, len(building_records), 8, 0) + b"\0\0\0\0" + bytes(building_records) + b"MODEL123"


def _rom_inputs_for_cells(map_members, area_data_ids, ground_animations=None):
    area_data_ids = list(area_data_ids)
    ground_animations = ground_animations or [0] * (max(area_data_ids, default=0) + 1)
    area_members = [
        struct.pack("<HHH", 0, 0, ex.NO_GROUND_ANIMATION if animation is None else animation) for animation in ground_animations
    ]
    archives = {path: [b"unused"] for path in ex.ARCHIVE_PATHS}
    archives[ex.MATRIX_PATH] = [b"matrix fixture"]
    archives["a/0/4/2"] = area_members
    archives[ex.AREA_BUILD_PATH] = [struct.pack("<2H", 1, 7)]
    archives["a/0/4/4"] = [b"BTX0 map pack"]
    land_member_ids = set(map_members) - {ex.EMPTY_MAP_MEMBER}
    archives["a/0/6/5"] = [b""] * (max(land_member_ids, default=-1) + 1)
    for member_id in land_member_ids:
        archives["a/0/6/5"][member_id] = _land_with_buildings([7, 99, 0xFFFFFFFF])
    archives["a/0/4/0"] = [f"building model {model_id}".encode() for model_id in range(8)]
    archives["a/0/7/0"] = [b"building texture pack"]
    archives[ex.GROUND_ANIMATION_PATH] = [b"ground animation"] * max(1, len(ground_animations))
    archives[ex.TEXTURE_TRANSFER_PATH] = [struct.pack("<I", 0)]
    zones = [index + 1 for index in range(4)]
    records = [{"areaId": area_id, "areaDataId": 0, "matrixId": 0, "mapType": "road", "mapTypeId": 2} for area_id in range(5)]
    for zone_id, area_data_id in zip(zones, area_data_ids, strict=False):
        records[zone_id]["areaDataId"] = area_data_id
    matrix = ex.MatrixInputs(
        2,
        2,
        zones,
        [0, 1, 2, 3],
        list(map_members),
        {zones[index] for index, member_id in enumerate(map_members) if member_id != ex.EMPTY_MAP_MEMBER},
    )
    inputs = ex.RomInputs([], archives, [], 0, records)
    animation = ex.AnimationInputs({}, [], 0, {0: {"water": [0.0, 0.0]}}, ["water"], 100, 200)
    return inputs, matrix, animation


class AnimationAndCellPhaseTest(unittest.TestCase):
    def test_cells_keep_row_order_animation_binding_substitution_and_sentinel_rules(self):
        inputs, matrix, animation = _rom_inputs_for_cells([208, 209, 210, ex.EMPTY_MAP_MEMBER], [0, 0, 0, 0])
        with (
            tempfile.TemporaryDirectory() as directory,
            mock.patch.object(ex, "texture_entries", return_value={}),
            mock.patch.object(
                ex,
                "map_model_materials",
                return_value=(ex.TEXTURE_MATRIX_MODE_MAYA, ["water", "extra"]),
            ),
        ):
            cells = ex.extract_matrix_cells(inputs, matrix, animation, Path(directory))
            self.assertEqual(
                [(cell["x"], cell["z"], cell["mapMember"]) for cell in cells.scene_cells],
                [(0, 0, 208), (1, 0, 209), (0, 1, 210)],
            )
            self.assertEqual(cells.conversion_keys, {(208, 0, None), (209, 0, 0), (210, 0, None)})
            self.assertEqual(cells.building_pairs, {(7, 0), (0, 0)})
            self.assertEqual(
                [building["modelId"] for building in cells.scene_cells[0]["buildings"]],
                [7, 0],
            )
            self.assertEqual(
                cells.substitutions[0],
                {
                    "zoneId": 1,
                    "x": 0,
                    "z": 0,
                    "areaDataId": 0,
                    "modelSet": 0,
                    "sourceModelId": 99,
                    "renderedModelId": 0,
                },
            )
            self.assertEqual(
                (Path(directory) / "inputs/map-models/0208.nsbmd").read_bytes(),
                b"MODEL123",
            )

    def test_binding_requires_maya_mode_and_leading_srt_materials(self):
        with (
            mock.patch.object(ex, "map_model_materials", return_value=(1, ["water"])),
            self.assertRaisesRegex(ValueError, "not Maya"),
        ):
            ex.require_ground_animation_binding(b"map", 209, ["water"])
        with (
            mock.patch.object(ex, "map_model_materials", return_value=(0, ["extra", "water"])),
            self.assertRaisesRegex(ValueError, "do not start with the SRT entries"),
        ):
            ex.require_ground_animation_binding(b"map", 209, ["water"])
        with mock.patch.object(ex, "map_model_materials", return_value=(0, ["water", "extra"])):
            ex.require_ground_animation_binding(b"map", 209, ["water"])

    @staticmethod
    def preparation_inputs(area_animation_ids, arm9=None, transfer_members=None):
        area_members = [struct.pack("<HHH", 0, 0, ex.NO_GROUND_ANIMATION if value is None else value) for value in area_animation_ids]
        archives = {path: [b"unused"] for path in ex.ARCHIVE_PATHS}
        archives["a/0/4/2"] = area_members
        archives[ex.TEXTURE_TRANSFER_PATH] = transfer_members or [struct.pack("<I", 0)]
        archives[ex.GROUND_ANIMATION_PATH] = [b"animation0", b"animation1"]
        records = [
            {"areaId": 0, "areaDataId": 0, "matrixId": 0, "mapType": "nowhere"},
            {"areaId": 1, "areaDataId": 0, "matrixId": 0, "mapType": "road"},
            {"areaId": 2, "areaDataId": 1, "matrixId": 0, "mapType": "road"},
        ]
        rom = type("Rom", (), {"getFileByName": lambda self, path: b"archive bytes"})()
        roms = cast(
            list[tuple[str, Path, NintendoDSRom]],
            [("sacred_gold", Path("sg.nds"), rom), ("storm_silver", Path("ss.nds"), rom)],
        )
        if arm9 is None:
            arm9 = b"prefix" + struct.pack("<4H", 208, 209, 210, 211) + b"middle" + struct.pack("<3H", 208, 210, 211)
        inputs = ex.RomInputs(roms, archives, [arm9, arm9], 16, records)
        matrix = ex.MatrixInputs(2, 1, [1, 2], [0, 0], [1, 2], {1, 2})
        return inputs, matrix

    def test_none_and_zero_references_share_the_global_animation_in_scene_output(self):
        inputs, matrix, _ = _rom_inputs_for_cells(
            [1, 2, ex.EMPTY_MAP_MEMBER, ex.EMPTY_MAP_MEMBER],
            [0, 1, 0, 0],
            [None, 0],
        )
        preparation_inputs, _ = self.preparation_inputs([None, 0])
        preparation_inputs.archives.update(inputs.archives)
        preparation_inputs.records[:] = inputs.records
        inputs = preparation_inputs
        with (
            tempfile.TemporaryDirectory() as directory,
            mock.patch.object(ex, "ground_animation_offsets", return_value={"water": [0.0, 0.0]}),
            mock.patch.object(ex, "texture_entries", return_value={}),
            mock.patch.object(ex, "map_model_materials", return_value=(0, ["water"])),
        ):
            work = Path(directory)
            animation = ex.prepare_animation_inputs(inputs, matrix, work)
            cells = ex.extract_matrix_cells(inputs, matrix, animation, work)
            conversion_order = ex.report_conversion_requirements({}, cells)
            ex.write_scene_json(work, matrix, cells, ex.field_animation_manifest(animation), conversion_order)
            scene = json.loads((work / "scene.json").read_text())
            self.assertEqual(conversion_order, [(1, 0, 0), (2, 0, 0)])
            self.assertEqual(scene["conversions"]["maps"], [[1, 0, 0], [2, 0, 0]])

    def test_two_distinct_non_null_area_animations_are_rejected(self):
        inputs, matrix = self.preparation_inputs([0, 1])
        with (
            tempfile.TemporaryDirectory() as directory,
            mock.patch.object(ex, "ground_animation_offsets", return_value={"water": [0.0, 0.0]}),
            self.assertRaisesRegex(ValueError, "share exactly one ground animation"),
        ):
            ex.prepare_animation_inputs(inputs, matrix, Path(directory))

    def test_transfer_table_failure_precedes_area_validation_and_writes_nothing(self):
        inputs, matrix = self.preparation_inputs([99], transfer_members=[struct.pack("<I", 1)])
        with tempfile.TemporaryDirectory() as directory:
            work = Path(directory)
            with self.assertRaisesRegex(ValueError, "lists 1 animations"):
                ex.prepare_animation_inputs(inputs, matrix, work)
            self.assertFalse((work / "area-textures.json").exists())
            self.assertFalse((work / "archive-parity.txt").exists())

    def test_area_texture_file_precedes_missing_range_out_failure(self):
        inputs, matrix = self.preparation_inputs([0], arm9=b"no declared arrays")
        with (
            tempfile.TemporaryDirectory() as directory,
            mock.patch.object(ex, "ground_animation_offsets", return_value={"water": [0.0, 0.0]}),
        ):
            work = Path(directory)
            with self.assertRaisesRegex(ValueError, "ro_arc_idx_list"):
                ex.prepare_animation_inputs(inputs, matrix, work)
            self.assertEqual(
                (work / "area-textures.json").read_text(),
                '{\n  "0": {\n    "building": 0,\n    "map": 0,\n    "groundAnimation": 0\n  }\n}\n',
            )
            self.assertFalse((work / "archive-parity.txt").exists())
            self.assertFalse((work / "scene.json").exists())

    def test_bad_later_binding_preserves_earlier_files_and_skips_bad_member_file(self):
        inputs, matrix, animation = _rom_inputs_for_cells([208, 209, ex.EMPTY_MAP_MEMBER, ex.EMPTY_MAP_MEMBER], [0, 0, 0, 0])
        with (
            tempfile.TemporaryDirectory() as directory,
            mock.patch.object(ex, "texture_entries", return_value={}),
            mock.patch.object(ex, "map_model_materials", return_value=(1, ["wrong"])),
        ):
            work = Path(directory)
            with self.assertRaisesRegex(ValueError, "not Maya"):
                ex.extract_matrix_cells(inputs, matrix, animation, work)
            self.assertEqual((work / "inputs/map-models/0208.nsbmd").read_bytes(), b"MODEL123")
            self.assertFalse((work / "inputs/map-models/0209.nsbmd").exists())


class ExtractionPipelineTest(unittest.TestCase):
    @staticmethod
    def fixture(directory):
        roms = []
        for hack, name, content in (
            ("sacred_gold", "sg.nds", b"literal sacred gold"),
            ("storm_silver", "ss.nds", b"literal storm silver"),
        ):
            path = Path(directory) / name
            path.write_bytes(content)
            roms.append((hack, path, cast(NintendoDSRom, object())))
        inputs = ex.RomInputs(
            roms,
            {},
            [],
            16,
            [{"areaId": 1, "areaDataId": 0, "matrixId": 0, "mapType": "town", "mapTypeId": 1}],
        )
        matrix = ex.MatrixInputs(2, 1, [1, 1], [0, 1], [208, 209], {1})
        animation = ex.AnimationInputs({}, [], 0, {}, [], 8, 10)
        cells = ex.CellExtraction(
            [
                {"zoneId": 1, "x": 1, "z": 0, "height": 1, "mapMember": 208},
                {"zoneId": 1, "x": 0, "z": 0, "height": 0, "mapMember": 209},
            ],
            {(7, 0)},
            {(208, 2, None), (209, 3, 0)},
            [{"zoneId": 1, "sourceModelId": 99, "renderedModelId": 0}],
        )
        regions = {
            1: {
                "areaId": 1,
                "mapType": "town",
                "cells": [
                    {"x": 1, "z": 0, "height": 1, "mapMember": 208, "zoneOffset": 8},
                    {"x": 0, "z": 0, "height": 0, "mapMember": 209, "zoneOffset": 8},
                ],
            }
        }
        return inputs, matrix, animation, cells, regions, {9: "no cells in matrix 0"}

    def run_pipeline(self, work: Path, region_path: Path, *, fail_reports: bool = False) -> None:
        inputs, matrix, animation, cells, regions, excluded = self.fixture(work.parent)
        report_patch = (
            mock.patch.object(
                ex,
                "write_extraction_reports",
                side_effect=OSError("report storage unavailable"),
            )
            if fail_reports
            else nullcontext()
        )
        with (
            mock.patch.object(ex, "load_and_verify_roms", return_value=inputs),
            mock.patch.object(ex, "read_matrix_inputs", return_value=matrix),
            mock.patch.object(ex, "prepare_animation_inputs", return_value=animation),
            mock.patch.object(ex, "extract_matrix_cells", return_value=cells),
            mock.patch.object(ex, "classify_regions", return_value=(regions, excluded)),
            mock.patch.object(ex, "report_matrix_facts"),
            mock.patch.object(ex, "report_field_animation"),
            report_patch,
        ):
            ex.run_extraction(
                Path("sg.nds"),
                Path("ss.nds"),
                ex.OutputPaths(work, region_path, 7),
            )

    def test_pipeline_writes_scene_reports_and_sorted_region_output(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            work = root / "work"
            work.mkdir()
            region_path = root / "regions.json"
            self.run_pipeline(work, region_path)

            scene = json.loads((work / "scene.json").read_text())
            self.assertEqual(scene["conversions"]["maps"], [[208, 2, None], [209, 3, 0]])
            self.assertEqual(json.loads((work / "excluded-zones.json").read_text()), [{"areaId": 9, "reason": "no cells in matrix 0"}])
            self.assertEqual(json.loads((work / "building-substitutions.json").read_text())[0]["renderedModelId"], 0)
            regions = json.loads(region_path.read_text())
            self.assertEqual([region["areaId"] for region in regions["regions"]], [1])
            self.assertEqual([(cell["z"], cell["x"]) for cell in regions["regions"][0]["cells"]], [(0, 0), (0, 1)])

    def test_report_write_failure_leaves_scene_but_does_not_publish_regions(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            work = root / "work"
            work.mkdir()
            region_path = root / "regions.json"
            with self.assertRaisesRegex(OSError, "report storage unavailable"):
                self.run_pipeline(work, region_path, fail_reports=True)
            self.assertTrue((work / "scene.json").is_file())
            self.assertFalse((work / "excluded-zones.json").exists())
            self.assertFalse(region_path.exists())


if __name__ == "__main__":
    unittest.main()
