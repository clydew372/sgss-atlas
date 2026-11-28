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


def _grid_without(*missing):
    return [(x, z) for z in range(3) for x in range(3) if (x, z) not in missing]


OUTER_3X3 = [(0, 0), (3, 0), (3, 3), (0, 3)]
HOLE_AT_1_1 = [(1, 1), (1, 2), (2, 2), (2, 1)]
# Name, cells (x, z), groundY by cell (default 0), expected rings as the matrix corners where the
# projected outline turns, in emitted order.
OUTLINE_CASES = (
    ("edge-sharing cells merge", [(0, 0), (1, 0)], {}, [[(0, 0), (2, 0), (2, 1), (0, 1)]]),
    # Projected y: the top edge rounds to 100, 89, 79 and bends; the bottom edge, 463, 474, 485, runs straight.
    ("a height step leaves no seam", [(0, 0), (1, 0)], {(1, 0): 32.0}, [[(0, 0), (1, 0), (2, 0), (2, 1), (0, 1)]]),
    # A 1200-unit ground step folds the sides back (y 100, 88, 77, then 461); the fold vertices stay.
    ("a fold-back is kept", [(0, 0), (0, 1), (0, 2)], {(0, 1): 1200.0, (0, 2): 1200.0}, [[(0, 0), (1, 0), (1, 2), (1, 3), (0, 3), (0, 2)]]),
    ("corner-touching cells stay apart", [(0, 0), (1, 1)], {}, [[(0, 0), (1, 0), (1, 1), (0, 1)], [(1, 1), (2, 1), (2, 2), (1, 2)]]),
    ("concavity is kept", [(0, 0), (1, 0), (0, 1)], {}, [[(0, 0), (2, 0), (2, 1), (1, 1), (1, 2), (0, 2)]]),
    ("a hole is its own ring", _grid_without((1, 1)), {}, [OUTER_3X3, HOLE_AT_1_1]),
    # The outer ring meets the hole at corner (1, 1) and must not revisit it.
    ("a pinched hole stays simple", _grid_without((0, 0), (1, 1)), {}, [[(0, 1), (1, 1), (1, 0), (3, 0), (3, 3), (0, 3)], HOLE_AT_1_1]),
)


class RectangleOutlinesTest(unittest.TestCase):
    def test_outlines_trace_matrix_cells_before_projection(self):
        for name, points, ground, rings in OUTLINE_CASES:
            with self.subTest(name):
                cells = [{"x": x, "z": z, "groundY": ground.get((x, z), 0.0)} for x, z in points]
                corners = sg.projected_corners(cells, 100.0, 0)
                self.assertEqual(sg.rectangle_outlines(cells, corners), [[list(corners[point]) for point in ring] for ring in rings])

    def test_neighbor_regions_share_the_exact_projected_border(self):
        cells = [{"x": 0, "z": 0, "groundY": 0.0}, {"x": 1, "z": 0, "groundY": 32.0}]
        regions = {"image": {}, "camera": {}, "regions": [{"cells": [cell]} for cell in cells]}
        sg.apply_layout(regions, sg.Layout(1024, 512, 100.0), {(0, 0): 0.0, (1, 0): 32.0})
        left, right = (region["polygons"][0] for region in regions["regions"])
        # The shared corners take the mean groundY (16) of their incident cells.
        expected_top = [512, round(100.0 - 16.0 * sg.COSINE)]
        expected_bottom = [512, round(512.0 * sg.SINE + 100.0 - 16.0 * sg.COSINE)]
        self.assertIn((tuple(expected_top), tuple(expected_bottom)), _edges(left))
        self.assertIn((tuple(expected_bottom), tuple(expected_top)), _edges(right))


class GroundHeightTest(unittest.TestCase):
    def test_ground_is_the_modal_horizontal_height_by_area(self):
        # A vertical wall far larger than every floor; its normal is horizontal.
        wall = [[(0, 50, 0), (100, 50, 0), (100, 50, 90)], [(0, 50, 0), (100, 50, 90), (0, 50, 90)]]
        for name, triangles, offset, expected in (
            ("walls are ignored", _flat_square(0, 0, 10, 10.0) + _flat_square(20, 0, 5, 20.0) + wall, (0, 0, 0), 10.0),
            (
                "heights vote in hundredths",
                _flat_square(0, 0, 6, 10.001) + _flat_square(10, 0, 6, 9.999) + _flat_square(30, 0, 7, 12.0),
                (0, 0, 0),
                10.0,
            ),
            ("the world offset moves the ground", _flat_square(0, 0, 10, 4.0), (512, -512, 16), 20.0),
        ):
            with self.subTest(name):
                self.assertEqual(sg.ground_height(_model(triangles), np.array(offset, np.float32)), expected)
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
    def load(self, extra: dict, *, joints: bool) -> sg.Model:
        with tempfile.TemporaryDirectory() as directory:
            return sg.load_model(_write_gltf(Path(directory), extra, joints=joints))

    def test_gltf_y_up_becomes_blender_z_up(self):
        model = self.load({}, joints=False)
        np.testing.assert_array_equal(model.positions[[0, 2]], [[0, -5, 0], [0, -5, 1]])
        # Blender flips V: (u, 1 - v).
        np.testing.assert_array_equal(model.uvs[2], [0, 0])

    def test_skinned_vertices_follow_their_joint(self):
        np.testing.assert_array_equal(self.load({}, joints=True).positions[0], [10, -5, 0])

    def test_animated_conversions_are_rejected(self):
        with self.assertRaises(sg.UnsupportedGltf):
            self.load({"animations": [{"channels": [], "samplers": []}]}, joints=False)


if __name__ == "__main__":
    unittest.main()
