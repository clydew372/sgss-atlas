"""Which rendered pixels the field camera can ever show.

The field camera is a perspective camera that follows the player (pokeheartgold src/camera.c; field camera preset 0,
ROM overlay 1 +0x20B78, pokemon_gs src/field/field_camera.dat). The render's orthographic view axis is that camera's
axis, so in camera coordinates an image pixel at (x, y) with surface depth d, seen from a player at image (xT, yT) and
depth dT, lies at right u = x - xT, up v = yT - y and forward w = d - dT + DISTANCE. The camera shows it when
|u| <= w * HALF_WIDTH / DISTANCE, |v| <= w * HALF_HEIGHT / DISTANCE and NEAR <= w <= FAR.

So a pixel is visible from some standing position exactly when its depth reaches the least depth any position
requires of it. `depth_thresholds` bounds that least depth from below over square blocks of pixels, so comparing a
pixel's depth with its block's threshold keeps every pixel the camera can show, plus at most a block's width of
margin. Three simplifications also only ever keep more: positions are tile centres, every height a tile's plates
allow counts, and FAR is not applied to the depth (it only bounds which positions are searched), while occlusion,
which can hide a pixel the frustum contains, is ignored.
"""

from __future__ import annotations

import math
from dataclasses import dataclass

import numpy as np

import floor
from scene_geometry import COSINE, SINE, Layout

FX_ONE = 4096
DS_ANGLE_UNITS = 65536
# Preset 0 +0x0: camera-to-player distance, fx32 0x29AEC1.
DISTANCE = 0x29AEC1 / FX_ONE
# Preset 0 +0xE: perspective angle 0x5C1. Camera_InitInternal passes its sine and cosine to NNS_G3dGlbPerspective as
# half the vertical field of view; the orthographic branch of Camera_ApplyPerspectiveType uses tan(angle) * distance
# as the half-height for the same reason.
HALF_FIELD_OF_VIEW = 0x5C1 * 2 * math.pi / DS_ANGLE_UNITS
# Camera_InitInternal: FX32_CONST(1.33333333), the 4:3 top screen.
ASPECT = 4 / 3
# Half the view, in world units, in the plane through the player perpendicular to the view axis.
HALF_HEIGHT = DISTANCE * math.tan(HALF_FIELD_OF_VIEW)
HALF_WIDTH = HALF_HEIGHT * ASPECT
# Preset 0 +0x10 and +0x14, set by Camera_SetPerspectiveClippingPlane: fx32 150 and 1200.
NEAR, FAR = 150.0, 1200.0
# Pixels per threshold block: the most margin the mask keeps beyond what the camera can show.
BLOCK_PIXELS = 8
# Longest run, in tiles, and runs per vectorized batch: together they bound a batch's working arrays to about
# 1024 runs x 49 block rows x 95 block columns, some 40 MB per float64 array. Splitting a run keeps the minimum.
RUN_TILES = 16
TARGET_BATCH = 1024


@dataclass(frozen=True)
class Targets:
    """Standing positions merged into runs along image x: one row, one depth, centres from x_low to x_high."""

    x_low: np.ndarray
    x_high: np.ndarray
    y: np.ndarray
    depth: np.ndarray


def camera_targets(positions: list[tuple[int, int, float]], y_offset: float, x_offset: float) -> Targets:
    """Image position and view depth of the player at each (tile x, tile z, height), merged into x runs.

    World point (X, -Z, h) has image y = Z sin p - h cos p + yOffset and depth (X, -Z, h) . (0, cos p, -sin p), the
    renderer's view_direction.
    """
    ordered = sorted(positions, key=lambda position: (position[1], position[2], position[0]))
    x_low: list[float] = []
    x_high: list[float] = []
    rows: list[float] = []
    depths: list[float] = []
    previous: tuple[int, int, float] | None = None
    for tile_x, tile_z, height in ordered:
        x = tile_x * floor.TILE_UNITS + floor.TILE_UNITS / 2 + x_offset
        continues = previous is not None and previous[1:] == (tile_z, height) and previous[0] + 1 == tile_x
        if continues and x_high[-1] - x_low[-1] < (RUN_TILES - 1) * floor.TILE_UNITS:
            x_high[-1] = x
        else:
            z = tile_z * floor.TILE_UNITS + floor.TILE_UNITS / 2
            x_low.append(x)
            x_high.append(x)
            rows.append(z * SINE - height * COSINE + y_offset)
            depths.append(-z * COSINE - height * SINE)
        previous = (tile_x, tile_z, height)
    return Targets(*(np.array(values, dtype=np.float64) for values in (x_low, x_high, rows, depths)))


def _block_gaps(low: np.ndarray, high: np.ndarray, offsets: np.ndarray, block_start: np.ndarray) -> np.ndarray:
    """Per target and block offset: distance from the target interval [low, high] to the block's pixel centres."""
    first = (block_start[:, None] + offsets[None, :]) * BLOCK_PIXELS + 0.5
    last = first + BLOCK_PIXELS - 1
    return np.maximum(0.0, np.maximum(first - high[:, None], low[:, None] - last))


def depth_thresholds(targets: Targets, width: int, height: int) -> np.ndarray:
    """Per BLOCK_PIXELS square block, row-major, a lower bound on the depth a pixel there needs to be visible.

    Blocks no target's FAR-bounded view reaches hold +inf.
    """
    columns, rows = -(-width // BLOCK_PIXELS), -(-height // BLOCK_PIXELS)
    thresholds = np.full(rows * columns, np.inf)
    reach_x, reach_y = HALF_WIDTH * FAR / DISTANCE, HALF_HEIGHT * FAR / DISTANCE
    row_offsets = np.arange(-math.ceil(reach_y / BLOCK_PIXELS) - 1, math.ceil(reach_y / BLOCK_PIXELS) + 2)
    for start in range(0, len(targets.y), TARGET_BATCH):
        batch = slice(start, start + TARGET_BATCH)
        x_low, x_high, y, depth = targets.x_low[batch], targets.x_high[batch], targets.y[batch], targets.depth[batch]
        span = math.ceil((RUN_TILES - 1) * floor.TILE_UNITS / BLOCK_PIXELS)
        column_offsets = np.arange(-math.ceil(reach_x / BLOCK_PIXELS) - 1, math.ceil(reach_x / BLOCK_PIXELS) + span + 2)
        first_column = np.floor(x_low / BLOCK_PIXELS).astype(np.int64)
        first_row = np.floor(y / BLOCK_PIXELS).astype(np.int64)
        gap_x = _block_gaps(x_low, x_high, column_offsets, first_column)
        gap_y = _block_gaps(y, y, row_offsets, first_row)
        # w the pixel needs: the larger of the two frustum sides' demands, and at least NEAR.
        need_x = gap_x * (DISTANCE / HALF_WIDTH)
        need_y = np.maximum(gap_y * (DISTANCE / HALF_HEIGHT), NEAR)
        needed_w = np.maximum(need_x[:, None, :], need_y[:, :, None])
        reached = (gap_x[:, None, :] <= reach_x) & (gap_y[:, :, None] <= reach_y)
        block_columns = first_column[:, None, None] + column_offsets[None, None, :]
        block_rows = first_row[:, None, None] + row_offsets[None, :, None]
        inside = reached & (block_columns >= 0) & (block_columns < columns) & (block_rows >= 0) & (block_rows < rows)
        needed_depth = needed_w + (depth - DISTANCE)[:, None, None]
        np.minimum.at(thresholds, (block_rows * columns + block_columns)[inside], needed_depth[inside])
    return thresholds.reshape(rows, columns)


def visible_pixels(thresholds: np.ndarray, depth: np.ndarray, left: int, top: int) -> np.ndarray:
    """Mask of the pixels in a depth window whose top-left pixel is (left, top); both must be block-aligned."""
    if left % BLOCK_PIXELS or top % BLOCK_PIXELS:
        raise ValueError(f"window ({left}, {top}) is not aligned to {BLOCK_PIXELS}-pixel blocks")
    height, width = depth.shape
    block_rows = slice(top // BLOCK_PIXELS, -(-(top + height) // BLOCK_PIXELS))
    block_columns = slice(left // BLOCK_PIXELS, -(-(left + width) // BLOCK_PIXELS))
    window = np.repeat(np.repeat(thresholds[block_rows, block_columns], BLOCK_PIXELS, axis=0), BLOCK_PIXELS, axis=1)
    return depth >= window[:height, :width]


def metadata(full: Layout, visible_box: tuple[int, int, int, int], targets: Targets, unreachable_plateless_tiles: int) -> dict:
    """The mask's camera model and its effect on the image, for regions.json and the manifest."""
    return {
        "camera": "perspective, following the player: pokeheartgold src/camera.c, field camera preset 0",
        "source": "ROM overlay 1 +0x20B78: distance 0x29AEC1, perspective angle 0x5C1 (half the vertical field of view), "
        "near 150, far 1200; Camera_InitInternal aspect 4:3",
        "distance": DISTANCE,
        "halfWidth": HALF_WIDTH,
        "halfHeight": HALF_HEIGHT,
        "near": NEAR,
        "far": FAR,
        "standingPositions": (
            "tile centres with attribute bit 15 clear, at every BDHC plate height under the centre; plate-less tiles at "
            "the heights within 20 of 0 on plated neighbours of their plate-less region"
        ),
        "targetRuns": len(targets.y),
        "unreachablePlatelessTiles": unreachable_plateless_tiles,
        "method": (
            f"pixel kept when its rendered opaque depth reaches the least depth any standing position's frustum requires, "
            f"bounded below per {BLOCK_PIXELS}-pixel block; others are background, and the image is cropped to the rest"
        ),
        "uncroppedSize": [full.image_width, full.image_height],
        "cropBox": list(visible_box),
    }
