"""Standing tiles and floor heights from land-data attributes and BDHC plates."""

import bisect
import random
import struct
import unittest

import floor as fl

ONE = fl.FX_ONE
UP = (0, ONE, 0)


def bdhc_tables(vertices, normals, offsets, plates, lines):
    """BDHC bytes from fx32 tables; `lines` are (z in units, [plate ids])."""
    ids = [plate_id for _, plate_ids in lines for plate_id in plate_ids]
    line_records, first = [], 0
    for z, plate_ids in lines:
        line_records.append((z * ONE, len(plate_ids), first))
        first += len(plate_ids)
    counts = (len(vertices), len(normals), len(offsets), len(plates), len(line_records), len(ids))
    return (
        b"BDHC"
        + struct.pack("<6H", *counts)
        + b"".join(struct.pack("<2i", *vertex) for vertex in vertices)
        + b"".join(struct.pack("<3i", *normal) for normal in normals)
        + b"".join(struct.pack("<i", offset) for offset in offsets)
        + b"".join(struct.pack("<4H", *plate) for plate in plates)
        + b"".join(struct.pack("<iHH", *line) for line in line_records)
        + struct.pack(f"<{len(ids)}H", *ids)
    )


def bdhc(plates, lines):
    """BDHC bytes with one vertex pair, normal and offset per plate; plates are ((x1, z1), (x2, z2), normal, d in units)."""
    vertices, normals, offsets, records = [], [], [], []
    for first, second, normal, d in plates:
        records.append((len(vertices), len(vertices) + 1, len(normals), len(offsets)))
        vertices += [(first[0] * ONE, first[1] * ONE), (second[0] * ONE, second[1] * ONE)]
        normals.append(normal)
        offsets.append(d * ONE)
    return bdhc_tables(vertices, normals, offsets, records, lines)


def flat(x1, z1, x2, z2, height):
    """A level plate at `height` units over the rectangle."""
    return ((x1, z1), (x2, z2), UP, -height)


def heights_at(data, x, z):
    return fl.plate_heights(fl.parse_floor(data), x * ONE, z * ONE)


class ParseFloorTest(unittest.TestCase):
    def test_tables_decode_in_order(self):
        parsed = fl.parse_floor(bdhc([flat(-8, -8, 8, 8, 16)], [(0, [0]), (64, [0, 0])]))
        self.assertEqual(parsed.vertices, [(-8 * ONE, -8 * ONE), (8 * ONE, 8 * ONE)])
        self.assertEqual((parsed.normals, parsed.offsets, parsed.plates), ([UP], [-16 * ONE], [(0, 1, 0, 0)]))
        self.assertEqual((parsed.line_z, parsed.line_plates), ([0, 64 * ONE], [[0], [0, 0]]))

    def test_malformed_sections_are_rejected(self):
        def plate(*record, lines=((0, [0]),), normal=UP):
            return bdhc_tables([(0, 0), (ONE, ONE)], [normal], [0], [record], list(lines))

        good = plate(0, 1, 0, 0)
        for name, data, message in (
            ("signature", b"BDHX" + good[4:], "signature"),
            ("short header", good[:15], "signature"),
            ("trailing byte", good + b"\0", "length"),
            ("missing byte", good[:-1], "length"),
            ("vertex", plate(0, 2, 0, 0), "vertex index 2"),
            ("normal", plate(0, 1, 1, 0), "normal index 1"),
            ("offset", plate(0, 1, 0, 1), "offset index 1"),
            ("plate id", plate(0, 1, 0, 0, lines=[(0, [1])]), "plate index 1"),
            ("horizontal normal", plate(0, 1, 0, 0, normal=(ONE, 0, 0)), "horizontal"),
        ):
            with self.subTest(name), self.assertRaisesRegex(ValueError, message):
                fl.parse_floor(data)
        # A line whose id range ends past the id list: one id, but the line claims two.
        overrun = bytearray(good)
        struct.pack_into("<H", overrun, len(good) - 2 - 4, 2)
        with self.assertRaisesRegex(ValueError, "plate ids 0..1 of 1"):
            fl.parse_floor(bytes(overrun))


class LineIndexTest(unittest.TestCase):
    def test_bounds_and_line_edges(self):
        lines = [-128, 0, 128]
        self.assertIsNone(fl.line_index([], 0))
        self.assertEqual([fl.line_index([5], z) for z in (-99, 5, 99)], [0, 0, 0])
        # Each line covers z from the previous line's z (inclusive) up to its own (exclusive); the last takes the rest.
        cases = {-999: 0, -129: 0, -128: 1, -1: 1, 0: 2, 127: 2, 128: 2, 999: 2}
        self.assertEqual({z: fl.line_index(lines, z) for z in cases}, cases)

    def test_binary_search_matches_the_first_line_above_z(self):
        generator = random.Random(4)
        for _ in range(2000):
            lines = sorted(generator.sample(range(-20, 20), generator.randint(1, 12)))
            z = generator.randint(-25, 25)
            self.assertEqual(fl.line_index(lines, z), min(bisect.bisect_right(lines, z), len(lines) - 1), (lines, z))


class PlateHeightsTest(unittest.TestCase):
    def test_plane_equation_with_up_down_and_sloped_normals(self):
        self.assertEqual(heights_at(bdhc([flat(-8, -8, 8, 8, 24)], [(64, [0])]), 0, 0), [24.0])
        # Normals may point down: n.y = -1 with d = 16 is the plane y = 16.
        self.assertEqual(heights_at(bdhc([((-8, -8), (8, 8), (0, -ONE, 0), 16)], [(64, [0])]), 0, 0), [16.0])
        # n = (0, 1, 1)/sqrt 2 with d = 0 is the 45-degree plane y = -z.
        slope = bdhc([((-8, -8), (8, 8), (0, 2896, 2896), 0)], [(64, [0])])
        self.assertEqual([heights_at(slope, 0, z) for z in (-8, 4)], [[8.0], [-4.0]])

    def test_corners_are_inclusive_in_either_order(self):
        data = bdhc([((8, 8), (-8, -8), UP, -5)], [(64, [0])])
        self.assertEqual([heights_at(data, x, z) for x, z in ((8, 8), (-8, -8), (8, -8), (9, 0), (0, -9))], [[5.0]] * 3 + [[]] * 2)

    def test_only_plates_listed_on_the_line_count(self):
        # Both plates cover the origin, but z = 0 searches the second line, which lists only plate 1.
        data = bdhc([flat(-8, -8, 8, 8, 1), flat(-8, -8, 8, 8, 2)], [(0, [0]), (64, [1])])
        self.assertEqual(heights_at(data, 0, 0), [2.0])
        self.assertEqual(heights_at(bdhc([], []), 0, 0), [])

    def test_lookup_stops_at_ten_plates(self):
        plates = [flat(-8, -8, 8, 8, height) for height in range(11)]
        self.assertEqual(heights_at(bdhc(plates, [(64, list(range(11)))]), 0, 0), [float(height) for height in range(10)])


class BlockFloorsTest(unittest.TestCase):
    def test_tiles_are_row_major_by_z_and_blocked_tiles_have_no_floor(self):
        self.assertEqual((fl.tile_centre(0), fl.tile_centre(31)), (-248 * ONE, 248 * ONE))
        attributes = [fl.COLLISION_ATTRIBUTE_BIT | 0x21] * 1024
        # Tile (x 2, z 1) is open and on a plate; tile (x 1, z 2) is open with no plate under its centre.
        attributes[1 * 32 + 2] = 0x7F21
        attributes[2 * 32 + 1] = 0x0002
        plate = flat(-224, -240, -208, -224, 8)
        floors = fl.block_floors(struct.pack("<1024H", *attributes), bdhc([plate], [(256, [0])]))
        self.assertEqual({index: heights for index, heights in enumerate(floors) if heights is not None}, {34: [8.0], 65: []})
        with self.assertRaisesRegex(ValueError, "2046 bytes"):
            fl.block_floors(bytes(2046), bdhc([], []))


def cell(**tiles):
    """1024 blocked tiles except the named ones: t{x}_{z}=heights."""
    floors: list[list[float] | None] = [None] * 1024
    for name, heights in tiles.items():
        x, z = (int(part) for part in name[1:].split("_"))
        floors[z * 32 + x] = heights
    return floors


class StandingPositionsTest(unittest.TestCase):
    def test_plated_tiles_stand_at_every_plate_height(self):
        standing = fl.standing_positions({(1, 0): cell(t0_0=[48.0, 8.0], t3_2=[16.0])})
        self.assertEqual(standing, fl.StandingPositions([(32, 0, 8.0), (32, 0, 48.0), (35, 2, 16.0)], 0))

    def test_plateless_regions_carry_heights_below_the_step_limit(self):
        # Plate-less tiles (2..4, 0) neighbour plated tiles at 7, 19.5, -19.5 and 20; a wall at (5, 0) splits them from (6, 0).
        floors = cell(t1_0=[7.0], t2_0=[], t3_0=[], t4_0=[], t3_1=[19.5, 20.0], t4_1=[-19.5], t6_0=[])
        standing = fl.standing_positions({(0, 0): floors})
        carried = [(x, 0, height) for x in (2, 3, 4) for height in (-19.5, 7.0, 19.5)]
        expected = sorted([(1, 0, 7.0), (3, 1, 19.5), (3, 1, 20.0), (4, 1, -19.5), *carried])
        self.assertEqual(standing, fl.StandingPositions(expected, 1))

    def test_regions_span_cell_borders_and_unreached_regions_are_counted(self):
        standing = fl.standing_positions({(0, 0): cell(t31_0=[], t0_5=[], t1_5=[48.0]), (1, 0): cell(t0_0=[8.0])})
        self.assertEqual(standing, fl.StandingPositions([(1, 5, 48.0), (31, 0, 8.0), (32, 0, 8.0)], 1))

    def test_a_cell_must_list_every_tile(self):
        with self.assertRaisesRegex(ValueError, r"cell \(0, 0\) has 1023 tiles"):
            fl.standing_positions({(0, 0): [None] * 1023})


if __name__ == "__main__":
    unittest.main()
