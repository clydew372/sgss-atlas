"""The field camera's view mask: standing targets, per-block depth thresholds and the per-pixel test."""

import math
import random
import unittest

import numpy as np

import scene_geometry as sg
import view_mask as vm

B = vm.BLOCK_PIXELS


def targets(*runs):
    """Targets from (x_low, x_high, y, depth) runs."""
    return vm.Targets(*(np.array(values, dtype=np.float64) for values in zip(*runs, strict=True)))


def exact_needed_depths(runs, width, height):
    """Per pixel, straight from the frustum inequalities: the least depth any run's view needs there, else +inf."""
    xs, ys = np.meshgrid(np.arange(width) + 0.5, np.arange(height) + 0.5)
    needed = np.full((height, width), np.inf)
    for x_low, x_high, y, depth in runs:
        gap_x = np.maximum(0.0, np.maximum(x_low - xs, xs - x_high))
        gap_y = np.abs(ys - y)
        w = np.maximum(np.maximum(gap_x * vm.DISTANCE / vm.HALF_WIDTH, gap_y * vm.DISTANCE / vm.HALF_HEIGHT), vm.NEAR)
        in_reach = (gap_x <= vm.HALF_WIDTH * vm.FAR / vm.DISTANCE) & (gap_y <= vm.HALF_HEIGHT * vm.FAR / vm.DISTANCE)
        needed = np.minimum(needed, np.where(in_reach, depth - vm.DISTANCE + w, np.inf))
    return needed


class CameraTest(unittest.TestCase):
    def test_the_view_through_the_player_is_about_one_unit_per_screen_pixel(self):
        # The 256 x 192 top screen spans 2 * HALF_WIDTH x 2 * HALF_HEIGHT world units in the player's plane.
        self.assertAlmostEqual(vm.HALF_HEIGHT / vm.DISTANCE, math.tan(0x5C1 / 65536 * 2 * math.pi))
        self.assertAlmostEqual(vm.HALF_WIDTH / vm.HALF_HEIGHT, 4 / 3)
        self.assertAlmostEqual(2 * vm.HALF_WIDTH / 256, 0.988, places=3)
        self.assertAlmostEqual(2 * vm.HALF_HEIGHT / 192, 0.988, places=3)


class CameraTargetsTest(unittest.TestCase):
    def test_image_position_and_depth_follow_the_render_projection(self):
        found = vm.camera_targets([(2, 3, 16.0)], 100.0, -32)
        z = 3 * 16 + 8
        self.assertEqual((found.x_low.tolist(), found.x_high.tolist()), ([2 * 16 + 8 - 32], [2 * 16 + 8 - 32]))
        self.assertAlmostEqual(found.y[0], z * sg.SINE - 16.0 * sg.COSINE + 100.0)
        # The renderer's view_direction is (0, cos p, -sin p) on world (X, -Z, h).
        self.assertAlmostEqual(found.depth[0], -z * sg.COSINE - 16.0 * sg.SINE)

    def test_only_neighbouring_tiles_on_one_row_and_height_merge(self):
        positions = [(0, 0, 0.0), (1, 0, 0.0), (3, 0, 0.0), (1, 0, 8.0), (2, 0, 8.0), (1, 1, 0.0)]
        found = vm.camera_targets(positions, 0.0, 0)
        runs = sorted(zip(found.x_low.tolist(), found.x_high.tolist(), found.depth.tolist(), strict=True))
        self.assertEqual([(low, high) for low, high, _ in runs], [(8, 24), (24, 24), (24, 40), (56, 56)])

    def test_long_runs_split_every_run_tiles(self):
        found = vm.camera_targets([(x, 0, 0.0) for x in range(vm.RUN_TILES * 2 + 1)], 0.0, 0)
        tiles = [(low - 8) / 16 for low in found.x_low.tolist()]
        self.assertEqual(tiles, [0, vm.RUN_TILES, 2 * vm.RUN_TILES])
        self.assertEqual(
            found.x_high.tolist(), [(tile + vm.RUN_TILES - 1) * 16 + 8 for tile in (0, vm.RUN_TILES)] + [2 * vm.RUN_TILES * 16 + 8]
        )


class DepthThresholdsTest(unittest.TestCase):
    def test_a_block_holding_the_player_needs_only_the_near_plane(self):
        thresholds = vm.depth_thresholds(targets((100.0, 100.0, 60.0, 5.0)), 640, 400)
        self.assertEqual(thresholds[60 // B, 100 // B], 5.0 - vm.DISTANCE + vm.NEAR)

    def test_blocks_hold_the_least_need_of_their_pixels(self):
        width, height = 640, 520
        generator = random.Random(7)
        for _ in range(4):
            runs = []
            for _ in range(5):
                x_low = generator.uniform(-300, width + 300)
                runs.append(
                    (
                        x_low,
                        x_low + 16 * generator.randint(0, vm.RUN_TILES - 1),
                        generator.uniform(-200, height + 200),
                        generator.uniform(-500, 500),
                    )
                )
            exact = exact_needed_depths(runs, width, height)
            padded = np.full((-(-height // B) * B, -(-width // B) * B), np.inf)
            padded[:height, :width] = exact
            expected = padded.reshape(padded.shape[0] // B, B, padded.shape[1] // B, B).min(axis=(1, 3))
            np.testing.assert_allclose(vm.depth_thresholds(targets(*runs), width, height), expected, rtol=0, atol=1e-9)

    def test_nothing_beyond_the_far_plane_reach_is_ever_visible(self):
        reach_x = vm.HALF_WIDTH * vm.FAR / vm.DISTANCE
        thresholds = vm.depth_thresholds(targets((4.0, 4.0, 4.0, 0.0)), 1024, 8)
        reached = np.flatnonzero(np.isfinite(thresholds[0]))
        self.assertEqual(reached.tolist(), list(range(math.floor((4.0 + reach_x - 0.5) / B) + 1)))


class VisiblePixelsTest(unittest.TestCase):
    def test_pixels_at_their_block_threshold_are_kept(self):
        thresholds = np.array([[1.0, np.inf], [3.0, 0.0]])
        depth = np.full((12, 12), 1.0)
        depth[B:, :B] = 2.9
        visible = vm.visible_pixels(thresholds, depth, 0, 0)
        self.assertEqual(
            (visible[:B, :B].all(), visible[:B, B:].any(), visible[B:, :B].any(), visible[B:, B:].all()), (True, False, False, True)
        )
        # A window starting a block down and a block in reads the thresholds from that block on.
        self.assertTrue(vm.visible_pixels(thresholds, np.full((B, 4), 0.0), B, B).all())
        self.assertFalse(vm.visible_pixels(thresholds, np.full((B, 4), 2.9), 0, B).any())

    def test_windows_must_start_on_a_block(self):
        with self.assertRaisesRegex(ValueError, "not aligned"):
            vm.visible_pixels(np.zeros((2, 2)), np.zeros((4, 4)), 1, 0)


class CroppedLayoutTest(unittest.TestCase):
    def test_crop_shifts_both_offsets_and_outlines(self):
        layout = sg.Layout(1024, 512, 100.0).cropped(16, 10, 1000, 500)
        self.assertEqual(layout, sg.Layout(984, 490, 90.0, -16))
        regions = {"image": {}, "camera": {}, "regions": [{"cells": [{"x": 1, "z": 0}]}]}
        sg.apply_layout(regions, layout, {(1, 0): 0.0})
        self.assertEqual(regions["camera"]["xOffset"], -16)
        self.assertEqual(
            regions["regions"][0]["polygons"],
            [[[496, 90], [1008, 90], [1008, round(512 * sg.SINE + 90)], [496, round(512 * sg.SINE + 90)]]],
        )

    def test_crop_must_be_a_non_empty_part_of_the_image(self):
        for box in ((0, 0, 0, 10), (-1, 0, 10, 10), (0, 0, 10, 513), (5, 0, 4, 10)):
            with self.subTest(box), self.assertRaisesRegex(ValueError, "empty or outside"):
                sg.Layout(1024, 512, 100.0).cropped(*box)


if __name__ == "__main__":
    unittest.main()
