"""CPU-side parts of the renderer that decide output bytes; no GPU needed."""

import unittest

import numpy as np

import render_gl as rg


class ByteConversionTest(unittest.TestCase):
    def test_rounding_boundaries(self):
        values = np.array([-0.1, 0.0, 0.5 / 255, 1 - 0.5 / 255, 1 - 0.49 / 255, 2.0], np.float32)
        np.testing.assert_array_equal(rg.unit_float_to_uchar_clamp(values), [0, 0, 1, 255, 255, 255])

    def test_background_survives_the_scene_and_display_path(self):
        scene = np.zeros((rg.CHUNK, rg.CHUNK, 4), np.float16)
        scene[:, :, :3] = rg.background_linear()
        no_dither = np.zeros((rg.CHUNK, rg.CHUNK), np.float32)
        pixels = rg.display_bytes(scene.view(np.uint16), rg.display_table(), no_dither)
        self.assertEqual(tuple(pixels[0, 0]), rg.BACKGROUND_SRGB8)

    def test_scene_rows_are_flipped_to_top_down(self):
        scene = np.zeros((rg.CHUNK, rg.CHUNK, 4), np.float16)
        scene[0, :, :3] = 1.0  # GL row 0 is the bottom of the chunk
        pixels = rg.display_bytes(scene.view(np.uint16), rg.display_table(), np.zeros((rg.CHUNK, rg.CHUNK), np.float32))
        self.assertEqual(tuple(pixels[-1, 0]), (255, 255, 255))
        self.assertEqual(tuple(pixels[0, 0]), (0, 0, 0))

    def test_dither_stays_below_one_level(self):
        dither = rg.dither_offsets(64, 64)
        self.assertLessEqual(float(np.abs(dither).max()), 0.0033)
        self.assertGreater(float(np.abs(dither).max()), 0.002)

    def test_vertex_colour_extremes_are_exact(self):
        table = rg.vertex_color_table()
        self.assertEqual((table[0], table[255]), (0.0, 1.0))
        self.assertTrue(np.all(np.diff(table) >= 0))


if __name__ == "__main__":
    unittest.main()
