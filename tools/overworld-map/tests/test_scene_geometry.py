"""Layout facts written to regions.json: outlines, ground height, image extent, glTF placement."""

import json
import math
import struct
import tempfile
import unittest
from collections.abc import Sequence
from pathlib import Path

import numpy as np

import scene_geometry as sg


def _model(triangles: Sequence[Sequence[Sequence[float]]]) -> sg.Model:
    positions = np.array([vertex for triangle in triangles for vertex in triangle], np.float32)
    return sg.Model(
        positions=positions,
        uvs=np.zeros((len(positions), 2), np.float32),
        colors=np.full((len(positions), 3), 255, np.uint8),
        triangles=np.arange(len(positions), dtype=np.uint32).reshape(-1, 3),
        triangle_materials=np.zeros(len(triangles), np.int32),
        materials=(sg.Material(sg.ALPHA_OPAQUE, 0.5, 1.0, False, None, sg.WRAP_REPEAT, sg.WRAP_REPEAT, (0.0, 0.0)),),
        bound_min=positions.min(axis=0),
        bound_max=positions.max(axis=0),
    )


def _flat_square(x: float, y: float, size: float, z: float) -> list[list[tuple[float, float, float]]]:
    """Two counter-clockwise triangles facing +Z."""
    a, b, c, d = (x, y, z), (x + size, y, z), (x + size, y + size, z), (x, y + size, z)
    return [[a, b, c], [a, c, d]]


def _edges(ring):
    return {(tuple(a), tuple(b)) for a, b in zip(ring, ring[1:] + ring[:1], strict=True)}


class RectangleOutlinesTest(unittest.TestCase):
    def test_edge_sharing_cells_with_equal_ground_merge_into_one_ring(self):
        cells = [{"x": 0, "z": 0, "groundY": 0.0}, {"x": 1, "z": 0, "groundY": 0.0}]
        outlines = sg.rectangle_outlines(cells, sg.projected_corners(cells, 0.0))
        self.assertEqual(len(outlines), 1)
        xs = {point[0] for point in outlines[0]}
        self.assertEqual((min(xs), max(xs)), (0, 1024))

    def test_corner_touching_cells_stay_separate(self):
        cells = [{"x": 0, "z": 0, "groundY": 0.0}, {"x": 1, "z": 1, "groundY": 0.0}]
        self.assertEqual(len(sg.rectangle_outlines(cells, sg.projected_corners(cells, 0.0))), 2)

    def test_height_step_merges_without_an_internal_seam(self):
        cells = [{"x": 0, "z": 0, "groundY": 0.0}, {"x": 1, "z": 0, "groundY": 32.0}]
        corners = sg.projected_corners(cells, 100.0)
        outlines = sg.rectangle_outlines(cells, corners)
        self.assertEqual(len(outlines), 1)
        self.assertEqual(
            _edges(outlines[0]),
            _edges([list(corners[point]) for point in ((0, 0), (1, 0), (2, 0), (2, 1), (1, 1), (0, 1))]),
        )

    def test_neighbor_regions_share_the_exact_projected_border(self):
        cells = [{"x": 0, "z": 0, "groundY": 0.0}, {"x": 1, "z": 0, "groundY": 32.0}]
        regions = {"image": {}, "camera": {}, "regions": [{"cells": [cell]} for cell in cells]}
        sg.apply_layout(regions, sg.Layout(1024, 512, 100.0), {(0, 0): 0.0, (1, 0): 32.0})
        left, right = (region["polygons"][0] for region in regions["regions"])
        expected_top = [512, round(100.0 - 16.0 * sg.COSINE)]
        expected_bottom = [512, round(512.0 * sg.SINE + 100.0 - 16.0 * sg.COSINE)]
        self.assertIn((tuple(expected_top), tuple(expected_bottom)), _edges(left))
        self.assertIn((tuple(expected_bottom), tuple(expected_top)), _edges(right))

    def test_concavity_and_hole_are_not_filled_in(self):
        cells = [{"x": x, "z": z, "groundY": 0.0} for z in range(3) for x in range(3) if (x, z) != (1, 1)]
        corners = sg.projected_corners(cells, 0.0)
        outlines = sg.rectangle_outlines(cells, corners)
        self.assertEqual(len(outlines), 2)
        hole = min(outlines, key=len)
        self.assertEqual(_edges(hole), _edges([list(corners[point]) for point in ((1, 1), (1, 2), (2, 2), (2, 1))]))
        l_cells = [{"x": x, "z": z, "groundY": 0.0} for x, z in ((0, 0), (1, 0), (0, 1))]
        l_corners = sg.projected_corners(l_cells, 0.0)
        self.assertEqual(
            _edges(sg.rectangle_outlines(l_cells, l_corners)[0]),
            _edges([list(l_corners[point]) for point in ((0, 0), (1, 0), (2, 0), (2, 1), (1, 1), (1, 2), (0, 2), (0, 1))]),
        )

    def test_hole_touching_outer_boundary_keeps_simple_rings(self):
        cells = [{"x": x, "z": z, "groundY": 0.0} for z in range(3) for x in range(3) if (x, z) not in ((0, 0), (1, 1))]
        corners = sg.projected_corners(cells, 0.0)
        outlines = sg.rectangle_outlines(cells, corners)
        self.assertEqual(len(outlines), 2)
        for ring in outlines:
            self.assertEqual(len({tuple(point) for point in ring}), len(ring))
        hole = min(outlines, key=len)
        self.assertEqual(_edges(hole), _edges([list(corners[point]) for point in ((1, 1), (1, 2), (2, 2), (2, 1))]))


class GroundHeightTest(unittest.TestCase):
    def test_largest_horizontal_area_wins_and_walls_are_ignored(self):
        floor = _flat_square(0, 0, 10, 10.0)
        ledge = _flat_square(20, 0, 5, 20.0)
        # A wall far larger than both floors; its normal is horizontal.
        wall = [[(0, 50, 0), (100, 50, 0), (100, 50, 90)], [(0, 50, 0), (100, 50, 90), (0, 50, 90)]]
        self.assertEqual(sg.ground_height(_model(floor + ledge + wall), np.zeros(3, np.float32)), 10.0)

    def test_heights_are_quantized_to_hundredths_before_voting(self):
        near_ten = _flat_square(0, 0, 6, 10.001) + _flat_square(10, 0, 6, 9.999)
        twelve = _flat_square(30, 0, 7, 12.0)
        self.assertEqual(sg.ground_height(_model(near_ten + twelve), np.zeros(3, np.float32)), 10.0)

    def test_world_offset_moves_the_ground(self):
        model = _model(_flat_square(0, 0, 10, 4.0))
        self.assertEqual(sg.ground_height(model, np.array([512, -512, 16], np.float32)), 20.0)

    def test_cell_without_horizontal_faces_is_rejected(self):
        wall = [[(0, 0, 0), (10, 0, 0), (10, 0, 10)]]
        with self.assertRaises(ValueError):
            sg.ground_height(_model(wall), np.zeros(3, np.float32))


class ImageLayoutTest(unittest.TestCase):
    def test_offset_puts_the_highest_projected_point_on_row_zero(self):
        model = _model(_flat_square(0, -100, 100, 0.0))
        instance = sg.Instance(Path("m"), np.zeros(3, np.float32), (0, 0), True)
        layout = sg.image_layout([instance], {Path("m"): model}, 1)
        # Default field camera: 0x229e DS angle units below horizontal (overlay 1 +0x20B78).
        pitch = math.radians(0x229E * 360 / 65536)
        projections = [-(y * math.sin(pitch) + z * math.cos(pitch)) for _, y, z in model.positions.tolist()]
        self.assertAlmostEqual(min(projections) + layout.y_offset, 0.0, places=4)
        self.assertEqual(layout.image_height, math.ceil(max(projections) - min(projections)))
        self.assertEqual(layout.image_width, sg.CELL_SIZE)

    def test_geometry_left_of_the_image_is_rejected(self):
        model = _model(_flat_square(-5, 0, 10, 0.0))
        instance = sg.Instance(Path("m"), np.zeros(3, np.float32), (0, 0), True)
        with self.assertRaises(ValueError):
            sg.image_layout([instance], {Path("m"): model}, 1)


def _write_gltf(directory: Path, extra: dict, joints: bool) -> Path:
    positions = struct.pack("<9f", 0, 0, 5, 1, 0, 5, 0, 1, 5)
    uvs = struct.pack("<6f", 0, 0, 1, 0, 0, 1)
    indices = struct.pack("<3H", 0, 1, 2) + b"\0\0"
    joint_data = struct.pack("<12B", *([0, 0, 0, 0] * 3))
    weight_data = struct.pack("<12B", *([255, 0, 0, 0] * 3))
    identity = struct.pack("<16f", 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1)
    chunks = [positions, uvs, indices, joint_data, weight_data, identity]
    offsets = [sum(len(c) for c in chunks[:i]) for i in range(len(chunks))]
    (directory / "model.bin").write_bytes(b"".join(chunks))
    views = [{"buffer": 0, "byteOffset": offset, "byteLength": len(chunk)} for offset, chunk in zip(offsets, chunks, strict=True)]
    accessors = [
        {"bufferView": 0, "componentType": 5126, "count": 3, "type": "VEC3"},
        {"bufferView": 1, "componentType": 5126, "count": 3, "type": "VEC2"},
        {"bufferView": 2, "componentType": 5123, "count": 3, "type": "SCALAR"},
        {"bufferView": 3, "componentType": 5121, "count": 3, "type": "VEC4"},
        {"bufferView": 4, "componentType": 5121, "count": 3, "type": "VEC4", "normalized": True},
        {"bufferView": 5, "componentType": 5126, "count": 1, "type": "MAT4"},
    ]
    attributes = {"POSITION": 0, "TEXCOORD_0": 1}
    nodes: list[dict] = [{"mesh": 0}]
    gltf = {
        "asset": {"version": "2.0"},
        "buffers": [{"uri": "model.bin", "byteLength": sum(len(c) for c in chunks)}],
        "bufferViews": views,
        "accessors": accessors,
        "materials": [{"pbrMetallicRoughness": {}, "extensions": {"KHR_materials_unlit": {}}}],
        "meshes": [{"primitives": [{"attributes": attributes, "indices": 2, "material": 0}]}],
        "nodes": nodes,
    }
    if joints:
        attributes.update({"JOINTS_0": 3, "WEIGHTS_0": 4})
        nodes[0]["skin"] = 0
        nodes.append({"translation": [10, 0, 0]})
        gltf["skins"] = [{"joints": [1], "inverseBindMatrices": 5}]
    gltf.update(extra)
    path = directory / "model.gltf"
    path.write_text(json.dumps(gltf))
    return path


class LoadModelTest(unittest.TestCase):
    def test_gltf_y_up_becomes_blender_z_up(self):
        with tempfile.TemporaryDirectory() as directory:
            model = sg.load_model(_write_gltf(Path(directory), {}, joints=False))
        np.testing.assert_array_equal(model.positions[0], [0, -5, 0])
        np.testing.assert_array_equal(model.positions[2], [0, -5, 1])
        # Blender flips V: (u, 1 - v).
        np.testing.assert_array_equal(model.uvs[2], [0, 0])

    def test_skinned_vertices_follow_their_joint(self):
        with tempfile.TemporaryDirectory() as directory:
            model = sg.load_model(_write_gltf(Path(directory), {}, joints=True))
        np.testing.assert_array_equal(model.positions[0], [10, -5, 0])

    def test_animated_conversions_are_rejected(self):
        with tempfile.TemporaryDirectory() as directory:
            path = _write_gltf(Path(directory), {"animations": [{"channels": [], "samplers": []}]}, joints=False)
            with self.assertRaises(sg.UnsupportedGltf):
                sg.load_model(path)


if __name__ == "__main__":
    unittest.main()
