"""Native tile encoding must preserve detail across tile and image boundaries."""

import tempfile
import unittest
from pathlib import Path

import numpy as np
from PIL import Image, ImageColor

import build


class NativeTilesTest(unittest.TestCase):
    def test_native_pixels_survive_encoding_and_edge_padding(self):
        y, x = np.indices((257, 259))
        source = np.stack(((x * 37) % 256, (y * 53) % 256, ((x + y) * 71) % 256), axis=2).astype(np.uint8)
        native = Image.fromarray(source)
        reduced = native.resize((130, 129), Image.Resampling.BOX)
        shared = build._SharedImages(source, 257, {0: reduced, 1: native})
        build._SHARED.append(shared)
        try:
            with tempfile.TemporaryDirectory() as directory:
                output = Path(directory)
                for column in range(2):
                    build._encode_column((1, column, output))
                stitched = Image.new("RGB", (512, 512))
                for column in range(2):
                    for row in range(2):
                        with Image.open(output / "tiles" / "1" / str(column) / f"{row}.webp") as tile:
                            stitched.paste(tile, (column * 256, row * 256))
                pixels = np.array(stitched)
                np.testing.assert_array_equal(pixels[:257, :259], source)
                background = ImageColor.getrgb(build.BACKGROUND)
                np.testing.assert_array_equal(pixels[257:, :], np.broadcast_to(background, (255, 512, 3)))
                np.testing.assert_array_equal(pixels[:257, 259:], np.broadcast_to(background, (257, 253, 3)))
        finally:
            build._SHARED.remove(shared)


if __name__ == "__main__":
    unittest.main()
