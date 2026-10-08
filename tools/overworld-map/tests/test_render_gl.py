"""CPU-side parts of the renderer that decide output bytes; no GPU needed."""

import unittest

import numpy as np

import render_gl as rg


class ByteConversionTest(unittest.TestCase):
    def test_rounding_boundaries(self):
        values = np.array([-0.1, 0.0, 0.5 / 255, 1 - 0.5 / 255, 1 - 0.49 / 255, 2.0], np.float32)
        np.testing.assert_array_equal(rg.unit_float_to_uchar_clamp(values), [0, 0, 1, 255, 255, 255])

    def test_background_survives_the_film_and_display_path(self):
        film = np.zeros((rg.CHUNK, rg.CHUNK, 4), np.float16)
        film[:, :, :3] = rg.background_linear()
        no_dither = np.zeros((rg.CHUNK, rg.CHUNK), np.float32)
        pixels = rg.display_bytes(film.view(np.uint16), rg.display_table(), no_dither)
        self.assertEqual(tuple(pixels[0, 0]), rg.BACKGROUND_SRGB8)

    def test_film_rows_are_flipped_to_top_down(self):
        film = np.zeros((rg.CHUNK, rg.CHUNK, 4), np.float16)
        film[0, :, :3] = 1.0  # GL row 0 is the bottom of the chunk
        pixels = rg.display_bytes(film.view(np.uint16), rg.display_table(), np.zeros((rg.CHUNK, rg.CHUNK), np.float32))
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


class FilmSampleTest(unittest.TestCase):
    def test_first_sample_sits_on_the_pixel_corner(self):
        # EEVEE offsets Halton (2, 3) by (1/2, 2/3) so sample 0 lands on (0, 0) before centring.
        np.testing.assert_array_equal(rg.film_sample(0).jitter, [-0.5, -0.5])

    def test_jitters_are_distinct_and_inside_the_pixel(self):
        jitters = np.array([rg.film_sample(i).jitter for i in range(rg.SAMPLES)])
        self.assertTrue(np.all((jitters >= -0.5) & (jitters < 0.5)))
        self.assertEqual(len({tuple(j) for j in jitters.tolist()}), rg.SAMPLES)

    def test_gather_table_puts_the_nearest_texel_first_and_sums_its_weights(self):
        for index in (0, 5, 37):
            sample = rg.film_sample(index)
            active = sample.weights > 0
            distances = ((sample.offsets[active] - sample.jitter) ** 2).sum(axis=1)
            self.assertEqual(int(np.argmin(distances)), 0)
            self.assertAlmostEqual(float(sample.weights.sum()), float(sample.weight_total), places=5)
            self.assertTrue(np.all(distances < float(rg.FILTER_RADIUS) ** 2))


if __name__ == "__main__":
    unittest.main()
