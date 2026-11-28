"""Where the player can stand in the overworld matrix, and at what height.

A land-data member holds two tables that the field code reads for every step
(pokemon_gs src/field/map_tool.c): the block's 32 x 32 tile attributes and its
BDHC floor plates. A tile can be entered when attribute bit 15 is clear
(GetHitAttr). The player's height there is the height of a floor plate under
the tile centre (GetGroundMapHeightCore, height/height_check.c
GetHeightForBlock). Where no plate lies under the centre, the lookup fails: the
step check then compares the current height with 0 (CheckHeightMove), and the
player keeps the current height (fieldobj_move.c FieldOBJTool_GetHeight).

Heights here use float arithmetic. The game's fx32 FX_Mul and FX_Div differ by
less than 1/4096 unit, far below anything the view mask can resolve.
"""

from __future__ import annotations

import struct
from collections import deque
from collections.abc import Iterator
from dataclasses import dataclass

# BLOCK_GRID_W, BLOCK_GRID_H: tiles along each side of a matrix cell.
BLOCK_TILES = 32
TILE_UNITS = 16
FX_ONE = 4096
# GetHitAttr: (attribute >> 15) & HIT_ATTR_MASK set means the tile cannot be entered.
COLLISION_ATTRIBUTE_BIT = 0x8000
ATTRIBUTE_TABLE_BYTES = BLOCK_TILES * BLOCK_TILES * 2
FLOOR_SIGNATURE = b"BDHC"
# Signature, then u16 counts of vertices, normals, plane offsets, plates, lines and plate-id entries.
FLOOR_HEADER_BYTES = 16
VERTEX_BYTES, NORMAL_BYTES, OFFSET_BYTES, PLATE_BYTES, LINE_BYTES, PLATE_ID_BYTES = 8, 12, 4, 8, 8, 2
# MAX_GET_POL: GetHeightForBlock stops collecting after ten plates cover the point.
PLATE_LIMIT = 10
# MOVE_HEIGHT_DEF: a height change of 20 units or more between two tiles is a ledge that blocks walking.
STEP_HEIGHT_LIMIT = 20
# The height the step check sees on a tile whose plate lookup fails: GetGroundMapHeightCore returns its initial 0.
FAILED_LOOKUP_HEIGHT = 0


@dataclass(frozen=True)
class FloorPlates:
    """A block's BDHC data (height/height.h MAP_HEIGHT_INFO), in fx32 block-local coordinates."""

    vertices: list[tuple[int, int]]  # (x, z)
    normals: list[tuple[int, int, int]]
    offsets: list[int]  # d in the plane equation n . p + d = 0
    plates: list[tuple[int, int, int, int]]  # two opposite corner vertices, normal index, offset index
    line_z: list[int]  # lines sorted by z; line i lists the plates its z band may hit
    line_plates: list[list[int]]


def _read_records(data: bytes, offset: int, count: int, size: int, fmt: str) -> tuple[list[tuple], int]:
    return [struct.unpack_from(fmt, data, offset + index * size) for index in range(count)], offset + count * size


def _require_indices(label: str, indices: Iterator[int], count: int) -> None:
    for index in indices:
        if index >= count:
            raise ValueError(f"BDHC {label} index {index} is out of range for {count} entries")


def parse_floor(data: bytes) -> FloorPlates:
    """Decode a BDHC section (height/height_load.c), checking every count, length and cross-reference."""
    if len(data) < FLOOR_HEADER_BYTES or data[:4] != FLOOR_SIGNATURE:
        raise ValueError("floor data lacks the BDHC signature")
    vertex_count, normal_count, offset_count, plate_count, line_count, plate_id_count = struct.unpack_from("<6H", data, 4)
    expected = (
        FLOOR_HEADER_BYTES
        + vertex_count * VERTEX_BYTES
        + normal_count * NORMAL_BYTES
        + offset_count * OFFSET_BYTES
        + plate_count * PLATE_BYTES
        + line_count * LINE_BYTES
        + plate_id_count * PLATE_ID_BYTES
    )
    if len(data) != expected:
        raise ValueError(f"BDHC length {len(data)} does not match its counts ({expected} bytes)")
    at = FLOOR_HEADER_BYTES
    vertices, at = _read_records(data, at, vertex_count, VERTEX_BYTES, "<2i")
    normals, at = _read_records(data, at, normal_count, NORMAL_BYTES, "<3i")
    offsets, at = _read_records(data, at, offset_count, OFFSET_BYTES, "<i")
    plates, at = _read_records(data, at, plate_count, PLATE_BYTES, "<4H")
    lines, at = _read_records(data, at, line_count, LINE_BYTES, "<iHH")
    plate_ids = list(struct.unpack_from(f"<{plate_id_count}H", data, at))
    _require_indices("vertex", (index for plate in plates for index in plate[:2]), vertex_count)
    _require_indices("normal", (plate[2] for plate in plates), normal_count)
    _require_indices("offset", (plate[3] for plate in plates), offset_count)
    _require_indices("plate", iter(plate_ids), plate_count)
    for _, entry_count, first in lines:
        if first + entry_count > plate_id_count:
            raise ValueError(f"BDHC line lists plate ids {first}..{first + entry_count - 1} of {plate_id_count}")
    if any(normal[1] == 0 for normal in normals):
        raise ValueError("BDHC plate normal is horizontal; GetHeightForBlock would divide by zero")
    return FloorPlates(
        vertices=vertices,
        normals=normals,
        offsets=[offset for (offset,) in offsets],
        plates=plates,
        line_z=[line[0] for line in lines],
        line_plates=[plate_ids[first : first + entry_count] for _, entry_count, first in lines],
    )


def line_index(line_z: list[int], z: int) -> int | None:
    """The line GetHeightForBlock reads at fx32 z: height_check.c BinSearch, step for step; None without lines.

    For distinct sorted lines this is the first line above z, and the last line for any z beyond it.
    """
    if not line_z:
        return None
    if len(line_z) == 1:
        return 0
    low, high = 0, len(line_z) - 1
    index = high // 2
    while True:
        if line_z[index] > z:
            if high - 1 > low:
                high = index
                index = (low + high) // 2
            else:
                return index
        elif low + 1 < high:
            low = index
            index = (low + high) // 2
        else:
            return index + 1


def plate_heights(floor: FloorPlates, x: int, z: int) -> list[float]:
    """Heights of the plates GetHeightForBlock finds at fx32 block-local (x, z), in units, in lookup order."""
    index = line_index(floor.line_z, z)
    if index is None:
        return []
    heights: list[float] = []
    for plate_id in floor.line_plates[index]:
        first, second, normal_id, offset_id = floor.plates[plate_id]
        (x1, z1), (x2, z2) = floor.vertices[first], floor.vertices[second]
        # CheckRectIO: inclusive on every side, whichever corner comes first.
        if min(x1, x2) <= x <= max(x1, x2) and min(z1, z2) <= z <= max(z1, z2):
            nx, ny, nz = (component / FX_ONE for component in floor.normals[normal_id])
            heights.append(-(nx * x / FX_ONE + nz * z / FX_ONE + floor.offsets[offset_id] / FX_ONE) / ny)
            if len(heights) >= PLATE_LIMIT:
                break
    return heights


def tile_centre(tile: int) -> int:
    """fx32 block-local coordinate of a tile centre: CheckHeightMove's grid * 16 + 8, less the block centre."""
    return (tile * TILE_UNITS + TILE_UNITS // 2 - BLOCK_TILES * TILE_UNITS // 2) * FX_ONE


def block_floors(attributes: bytes, floor: bytes) -> list[list[float] | None]:
    """Per tile, row-major by z (GetGroundAttribute): None when it cannot be entered, else its plate heights."""
    if len(attributes) != ATTRIBUTE_TABLE_BYTES:
        raise ValueError(f"tile attribute table is {len(attributes)} bytes, not {ATTRIBUTE_TABLE_BYTES}")
    plates = parse_floor(floor)
    floors: list[list[float] | None] = []
    for index, attribute in enumerate(struct.unpack(f"<{BLOCK_TILES * BLOCK_TILES}H", attributes)):
        if attribute & COLLISION_ATTRIBUTE_BIT:
            floors.append(None)
            continue
        z, x = divmod(index, BLOCK_TILES)
        floors.append(plate_heights(plates, tile_centre(x), tile_centre(z)))
    return floors


@dataclass(frozen=True)
class StandingPositions:
    positions: list[tuple[int, int, float]]  # matrix-wide tile x, tile z, height in units; sorted
    unreachable_plateless_tiles: int


def standing_positions(floors_by_cell: dict[tuple[int, int], list[list[float] | None]]) -> StandingPositions:
    """Every (tile, height) the player can occupy, from each cell's block_floors.

    A tile without a plate takes every height a player can carry onto its plate-less region: the heights of
    plated neighbours within STEP_HEIGHT_LIMIT of FAILED_LOOKUP_HEIGHT. A plate-less region no such neighbour
    reaches is left out and counted. Every enterable tile is otherwise treated as reachable.
    """
    floors: dict[tuple[int, int], list[float]] = {}
    for (cell_x, cell_z), cell_floors in floors_by_cell.items():
        if len(cell_floors) != BLOCK_TILES * BLOCK_TILES:
            raise ValueError(f"cell ({cell_x}, {cell_z}) has {len(cell_floors)} tiles, not {BLOCK_TILES * BLOCK_TILES}")
        for index, heights in enumerate(cell_floors):
            if heights is not None:
                z, x = divmod(index, BLOCK_TILES)
                floors[(cell_x * BLOCK_TILES + x, cell_z * BLOCK_TILES + z)] = heights
    positions = {(x, z, height) for (x, z), heights in floors.items() for height in heights}
    unreachable = 0
    visited: set[tuple[int, int]] = set()
    for start, heights in floors.items():
        if heights or start in visited:
            continue
        region, carried = _plateless_region(start, floors, visited)
        if carried:
            positions.update((x, z, height) for x, z in region for height in carried)
        else:
            unreachable += len(region)
    return StandingPositions(sorted(positions), unreachable)


def _plateless_region(
    start: tuple[int, int], floors: dict[tuple[int, int], list[float]], visited: set[tuple[int, int]]
) -> tuple[list[tuple[int, int]], set[float]]:
    """The 4-connected plate-less tiles around `start`, and the heights players can carry into them."""
    region: list[tuple[int, int]] = []
    carried: set[float] = set()
    queue = deque([start])
    visited.add(start)
    while queue:
        x, z = queue.popleft()
        region.append((x, z))
        for neighbour in ((x - 1, z), (x + 1, z), (x, z - 1), (x, z + 1)):
            heights = floors.get(neighbour)
            if heights is None:
                continue
            if heights:
                carried.update(height for height in heights if abs(height - FAILED_LOOKUP_HEIGHT) < STEP_HEIGHT_LIMIT)
            elif neighbour not in visited:
                visited.add(neighbour)
                queue.append(neighbour)
    return region, carried
