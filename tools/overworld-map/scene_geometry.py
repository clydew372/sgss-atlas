"""Overworld scene assembly and layout, independent of any renderer.

This module turns apicula's glTF conversions plus `scene.json` into world-space
triangle data and computes the layout facts written to `regions.json`: image
size, projection offset, per-cell ground height, and region outlines.

World space is the one the previous Blender renderer used: glTF (X, Y, Z)
becomes (X, -Z, Y) (`io_scene_gltf2/blender/imp/blender_gltf.py`
`set_convert_functions`), map cell (x, z) is centred on (x*512+256,
-(z*512+256), height*8), and buildings sit at the cell centre plus their
land-data position. Numeric types follow Blender where the result is
published: vertex data and transforms are float32, dot products accumulate in
float64 (`blenlib` `dot_vn_vn`).
"""

from __future__ import annotations

import json
import math
from dataclasses import dataclass
from pathlib import Path

import numpy as np

# Default field camera pitch below horizontal: ROM overlay 1 +0x20B78, angle -0x229e DS units.
PITCH = math.radians(0x229E * 360 / 65536)
SINE, COSINE = math.sin(PITCH), math.cos(PITCH)
CELL_SIZE = 512
HEIGHT_LEVEL_UNITS = 8
# Translucent horizontal wind-effect billboard, not static overworld geometry (manifest renderExclusions).
EXCLUDED_MODEL_FILES = frozenset({"wind.gltf"})
GROUND_NORMAL_MIN_Z = 0.9

ALPHA_OPAQUE, ALPHA_MASK, ALPHA_BLEND = 0, 1, 2
ALPHA_MODES = {"OPAQUE": ALPHA_OPAQUE, "MASK": ALPHA_MASK, "BLEND": ALPHA_BLEND}
WRAP_REPEAT, WRAP_CLAMP = 10497, 33071
SUPPORTED_WRAPS = frozenset({WRAP_REPEAT, WRAP_CLAMP})
NEAREST = 9728

_COMPONENT_DTYPES = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
_TYPE_WIDTHS = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}
_SUPPORTED_EXTENSIONS = frozenset({"FB_ngon_encoding", "KHR_materials_unlit", "KHR_texture_transform"})


class UnsupportedGltf(ValueError):
    """The conversion uses a glTF feature this renderer does not reproduce."""


@dataclass(frozen=True)
class Material:
    alpha_mode: int
    alpha_cutoff: float
    alpha_factor: float
    double_sided: bool
    image: Path | None
    wrap_s: int
    wrap_t: int
    uv_offset: tuple[float, float]


@dataclass(frozen=True)
class Model:
    """One glTF conversion in Blender object space, ready to be instanced."""

    positions: np.ndarray  # (V, 3) float32
    uvs: np.ndarray  # (V, 2) float32, Blender convention (u, 1 - v)
    colors: np.ndarray  # (V, 3) uint8, glTF COLOR_0 (white when absent)
    triangles: np.ndarray  # (T, 3) uint32 vertex indices
    triangle_materials: np.ndarray  # (T,) int32 index into `materials`
    materials: tuple[Material, ...]
    bound_min: np.ndarray  # (3,) float32 object-space bounding box
    bound_max: np.ndarray


@dataclass(frozen=True)
class Instance:
    model: Path
    offset: np.ndarray  # (3,) float32 world translation
    cell: tuple[int, int]
    is_map: bool


def _accessor(gltf: dict, buffers: list[bytes], index: int, normalize: bool = True) -> np.ndarray:
    accessor = gltf["accessors"][index]
    if "sparse" in accessor:
        raise UnsupportedGltf("sparse accessors are not supported")
    dtype = np.dtype(_COMPONENT_DTYPES[accessor["componentType"]])
    width = _TYPE_WIDTHS[accessor["type"]]
    count = accessor["count"]
    view = gltf["bufferViews"][accessor["bufferView"]]
    buffer = buffers[view["buffer"]]
    start = view.get("byteOffset", 0) + accessor.get("byteOffset", 0)
    element_bytes = dtype.itemsize * width
    stride = view.get("byteStride", element_bytes)
    if stride == element_bytes:
        values = np.frombuffer(buffer, dtype=dtype, count=count * width, offset=start).reshape(count, width)
    else:
        rows = np.lib.stride_tricks.as_strided(
            np.frombuffer(buffer, dtype=np.uint8, offset=start), shape=(count, element_bytes), strides=(stride, 1)
        )
        values = np.ascontiguousarray(rows).view(dtype).reshape(count, width)
    if normalize and accessor.get("normalized", False):
        values = (values.astype(np.float32) / np.float32(np.iinfo(dtype).max)).astype(np.float32)
    return values


def _node_matrix(node: dict) -> np.ndarray:
    if "matrix" in node:
        return np.array(node["matrix"], dtype=np.float64).reshape(4, 4).T
    x, y, z, w = node.get("rotation", [0.0, 0.0, 0.0, 1.0])
    sx, sy, sz = node.get("scale", [1.0, 1.0, 1.0])
    rotation = np.array(
        [
            [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
            [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
            [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
        ]
    )
    matrix = np.identity(4)
    matrix[:3, :3] = rotation * np.array([sx, sy, sz])
    matrix[:3, 3] = node.get("translation", [0.0, 0.0, 0.0])
    return matrix


def _global_matrices(gltf: dict) -> list[np.ndarray]:
    nodes = gltf["nodes"]
    parents = {child: index for index, node in enumerate(nodes) for child in node.get("children", [])}
    cache: dict[int, np.ndarray] = {}

    def resolve(index: int) -> np.ndarray:
        if index not in cache:
            local = _node_matrix(nodes[index])
            cache[index] = local if index not in parents else resolve(parents[index]) @ local
        return cache[index]

    return [resolve(index) for index in range(len(nodes))]


def _to_blender(points: np.ndarray) -> np.ndarray:
    """glTF Y-up (X, Y, Z) to Blender Z-up (X, -Z, Y)."""
    return np.stack((points[:, 0], -points[:, 2], points[:, 1]), axis=1).astype(np.float32)


def _material(gltf: dict, index: int | None, directory: Path) -> Material:
    if index is None:
        return Material(ALPHA_OPAQUE, 0.5, 1.0, False, None, WRAP_REPEAT, WRAP_REPEAT, (0.0, 0.0))
    material = gltf["materials"][index]
    unsupported = set(material.get("extensions", {})) - _SUPPORTED_EXTENSIONS
    if unsupported or "KHR_materials_unlit" not in material.get("extensions", {}):
        raise UnsupportedGltf(
            f"material {material.get('name')}: only KHR_materials_unlit is reproduced, got {sorted(material.get('extensions', {}))}"
        )
    pbr = material.get("pbrMetallicRoughness", {})
    factor = pbr.get("baseColorFactor", [1.0, 1.0, 1.0, 1.0])
    if factor[:3] != [1, 1, 1]:
        raise UnsupportedGltf(f"material {material.get('name')}: RGB base color factor {factor[:3]} is not reproduced")
    image, wrap_s, wrap_t, offset = None, WRAP_REPEAT, WRAP_REPEAT, (0.0, 0.0)
    texture_info = pbr.get("baseColorTexture")
    if texture_info is not None:
        if texture_info.get("texCoord", 0) != 0:
            raise UnsupportedGltf("only TEXCOORD_0 is reproduced")
        transform = texture_info.get("extensions", {}).get("KHR_texture_transform", {})
        if set(transform) - {"offset"}:
            raise UnsupportedGltf(f"texture transform {sorted(transform)} is not reproduced; only offset")
        offset = tuple(transform.get("offset", [0.0, 0.0]))
        texture = gltf["textures"][texture_info["index"]]
        sampler = gltf["samplers"][texture["sampler"]] if "sampler" in texture else {}
        wrap_s, wrap_t = sampler.get("wrapS", WRAP_REPEAT), sampler.get("wrapT", WRAP_REPEAT)
        if wrap_s not in SUPPORTED_WRAPS or wrap_t not in SUPPORTED_WRAPS or sampler.get("magFilter", NEAREST) != NEAREST:
            raise UnsupportedGltf(f"sampler {sampler} is not reproduced")
        image = directory / gltf["images"][texture["source"]]["uri"]
    return Material(
        alpha_mode=ALPHA_MODES[material.get("alphaMode", "OPAQUE")],
        alpha_cutoff=float(material.get("alphaCutoff", 0.5)),
        alpha_factor=float(factor[3]),
        double_sided=bool(material.get("doubleSided", False)),
        image=image,
        wrap_s=wrap_s,
        wrap_t=wrap_t,
        uv_offset=(float(offset[0]), float(offset[1])),
    )


def _joint_matrices(gltf: dict, buffers: list[bytes], node: dict, matrices: list[np.ndarray]) -> np.ndarray | None:
    """Per-joint skinning matrices (joint world x inverse bind), or None for a static mesh."""
    if "skin" not in node:
        return None
    skin = gltf["skins"][node["skin"]]
    inverse_binds = _accessor(gltf, buffers, skin["inverseBindMatrices"]).astype(np.float64).reshape(-1, 4, 4).transpose(0, 2, 1)
    return np.stack([matrices[joint] @ inverse_bind for joint, inverse_bind in zip(skin["joints"], inverse_binds, strict=True)])


def _primitive_world(
    gltf: dict, buffers: list[bytes], attributes: dict, node_matrix: np.ndarray, joint_matrices: np.ndarray | None
) -> np.ndarray:
    local = _accessor(gltf, buffers, attributes["POSITION"]).astype(np.float64)
    homogeneous = np.concatenate((local, np.ones((len(local), 1))), axis=1)
    if joint_matrices is None:
        return (homogeneous @ node_matrix.T)[:, :3]
    joints = _accessor(gltf, buffers, attributes["JOINTS_0"]).astype(np.intp)
    weights = _accessor(gltf, buffers, attributes["WEIGHTS_0"]).astype(np.float64)
    weights = weights / weights.sum(axis=1, keepdims=True)
    skinning = np.einsum("vj,vjab->vab", weights, joint_matrices[joints])
    return np.einsum("vab,vb->va", skinning, homogeneous)[:, :3]


def _primitive_colors(gltf: dict, buffers: list[bytes], attributes: dict, count: int, path: Path) -> np.ndarray:
    if "COLOR_0" not in attributes:
        return np.full((count, 3), 255, np.uint8)
    accessor = gltf["accessors"][attributes["COLOR_0"]]
    if accessor["type"] != "VEC3" or accessor["componentType"] != 5121 or not accessor.get("normalized"):
        raise UnsupportedGltf(f"{path}: COLOR_0 must be normalized unsigned-byte RGB")
    return _accessor(gltf, buffers, attributes["COLOR_0"], normalize=False)


def load_model(path: Path) -> Model:
    """Load one apicula glTF conversion; skinned meshes are posed at their node transforms."""
    gltf = json.loads(path.read_text())
    if gltf.get("animations"):
        raise UnsupportedGltf(f"{path}: animations are not reproduced")
    unsupported = set(gltf.get("extensionsUsed", [])) - _SUPPORTED_EXTENSIONS
    if unsupported:
        raise UnsupportedGltf(f"{path}: extensions {sorted(unsupported)}")
    buffers = [(path.parent / buffer["uri"]).read_bytes() for buffer in gltf["buffers"]]
    matrices = _global_matrices(gltf)
    materials: list[Material] = []
    material_slots: dict[int | None, int] = {}
    positions, uvs, colors, triangles, triangle_materials = [], [], [], [], []
    vertex_base = 0
    for node_index, node in enumerate(gltf["nodes"]):
        if "mesh" not in node:
            continue
        joint_matrices = _joint_matrices(gltf, buffers, node, matrices)
        for primitive in gltf["meshes"][node["mesh"]]["primitives"]:
            if primitive.get("mode", 4) != 4 or primitive.get("targets"):
                raise UnsupportedGltf(f"{path}: only plain triangle lists are reproduced")
            attributes = primitive["attributes"]
            world = _primitive_world(gltf, buffers, attributes, matrices[node_index], joint_matrices)
            count = len(world)
            positions.append(_to_blender(world))
            texcoord = (
                _accessor(gltf, buffers, attributes["TEXCOORD_0"]) if "TEXCOORD_0" in attributes else np.zeros((count, 2), np.float32)
            )
            uvs.append(np.stack((texcoord[:, 0], np.float32(1) - texcoord[:, 1]), axis=1).astype(np.float32))
            colors.append(_primitive_colors(gltf, buffers, attributes, count, path))
            indices = _accessor(gltf, buffers, primitive["indices"]).reshape(-1) if "indices" in primitive else np.arange(count)
            triangles.append(indices.astype(np.uint32).reshape(-1, 3) + np.uint32(vertex_base))
            material_index = primitive.get("material")
            if material_index not in material_slots:
                material_slots[material_index] = len(materials)
                materials.append(_material(gltf, material_index, path.parent))
            triangle_materials.append(np.full(len(indices) // 3, material_slots[material_index], np.int32))
            vertex_base += count
    if not positions:
        raise UnsupportedGltf(f"{path}: no mesh")
    all_positions = np.concatenate(positions)
    return Model(
        positions=all_positions,
        uvs=np.concatenate(uvs),
        colors=np.concatenate(colors),
        triangles=np.concatenate(triangles),
        triangle_materials=np.concatenate(triangle_materials),
        materials=tuple(materials),
        bound_min=all_positions.min(axis=0),
        bound_max=all_positions.max(axis=0),
    )


def cell_offset(cell: dict) -> np.ndarray:
    return np.array(
        [cell["x"] * CELL_SIZE + CELL_SIZE // 2, -(cell["z"] * CELL_SIZE + CELL_SIZE // 2), cell["height"] * HEIGHT_LEVEL_UNITS],
        dtype=np.float32,
    )


def scene_instances(scene: dict) -> list[Instance]:
    """Every rendered model placement, maps first per cell then that cell's buildings (scene.json order)."""
    instances = []
    for cell in scene["cells"]:
        offset = cell_offset(cell)
        cell_position = (cell["x"], cell["z"])
        instances.append(Instance(Path(cell["convertedMap"]), offset, cell_position, True))
        for building in cell["buildings"]:
            if Path(building["convertedModel"]).name in EXCLUDED_MODEL_FILES:
                continue
            if building["scale"] != [1.0, 1.0, 1.0] and building["scale"] != [1, 1, 1]:
                raise UnsupportedGltf(f"building scale {building['scale']} is not reproduced")
            px, py, pz = building["positionTiles"]
            # The renderer adds land-data positions to the cell centre without the matrix height.
            building_offset = np.array([offset[0] + np.float32(px), offset[1] - np.float32(pz), np.float32(py)], dtype=np.float32)
            instances.append(Instance(Path(building["convertedModel"]), building_offset, cell_position, False))
    return instances


def _dot_up(points: np.ndarray, up: np.ndarray) -> np.ndarray:
    # mathutils Vector.dot -> dot_vn_vn: float32 products, summed in float64 from the last component.
    products = (points.astype(np.float32) * up.astype(np.float32)).astype(np.float64)
    return products[:, 2] + products[:, 1] + products[:, 0]


@dataclass(frozen=True)
class Layout:
    image_width: int
    image_height: int
    y_offset: float
    x_offset: int = 0

    def cropped(self, left: int, top: int, right: int, bottom: int) -> Layout:
        """The layout of the image's [left, right) x [top, bottom) pixels."""
        if not (0 <= left < right <= self.image_width and 0 <= top < bottom <= self.image_height):
            raise ValueError(f"crop ({left}, {top})-({right}, {bottom}) is empty or outside {self.image_width} x {self.image_height}")
        return Layout(right - left, bottom - top, self.y_offset - top, self.x_offset - left)


def image_layout(instances: list[Instance], models: dict[Path, Model], matrix_width: int) -> Layout:
    """Image extent from every placed model's bounding box under the orthographic projection."""
    screen_up = np.array([0.0, SINE, COSINE], dtype=np.float32)
    corners = []
    for instance in instances:
        model = models[instance.model]
        low, high = model.bound_min, model.bound_max
        box = np.array([[x, y, z] for x in (low[0], high[0]) for y in (low[1], high[1]) for z in (low[2], high[2])], dtype=np.float32)
        corners.append(box + instance.offset)
    points = np.concatenate(corners)
    projected = -_dot_up(points, screen_up)
    min_x = float(points[:, 0].min())
    if min_x < 0:
        raise ValueError(f"map geometry is clipped at left edge: min_x={min_x}")
    min_projected, max_projected = float(projected.min()), float(projected.max())
    width = max(matrix_width * CELL_SIZE, math.ceil(float(points[:, 0].max())))
    return Layout(width, math.ceil(max_projected - min_projected), -min_projected)


def ground_height(model: Model, offset: np.ndarray) -> float:
    """Area-weighted mode of face height, quantized to 0.01, over faces whose world normal z > 0.9."""
    world = model.positions + offset
    triangles = world[model.triangles]
    edge_a = triangles[:, 1] - triangles[:, 0]
    edge_b = triangles[:, 2] - triangles[:, 0]
    cross = np.cross(edge_a, edge_b).astype(np.float32)
    cross_length = np.sqrt((cross.astype(np.float64) ** 2).sum(axis=1))
    with np.errstate(invalid="ignore", divide="ignore"):
        normal_z = cross[:, 2].astype(np.float64) / cross_length
    is_ground = normal_z > GROUND_NORMAL_MIN_Z
    area_by_height: dict[float, float] = {}
    heights = triangles[is_ground][:, :, 2].astype(np.float64)
    areas = cross_length[is_ground] * 0.5
    for vertex_z, area in zip(heights, areas, strict=True):
        height = round((vertex_z[0] + vertex_z[1] + vertex_z[2]) / 3, 2)
        area_by_height[height] = area_by_height.get(height, 0.0) + float(area)
    if not area_by_height:
        raise ValueError("map cell has no near-horizontal ground faces")
    return max(area_by_height, key=area_by_height.__getitem__)


def projected_corners(cells: list[dict], y_offset: float, x_offset: int) -> dict[tuple[int, int], tuple[int, int]]:
    """One presentation vertex per matrix corner, averaged over incident eligible cells.

    groundY remains the extracted map-model measurement; its corner mean is a
    display convention, not an inferred terrain height.
    """
    heights: dict[tuple[int, int], list[float]] = {}
    for cell in cells:
        x, z = cell["x"], cell["z"]
        for corner in ((x, z), (x + 1, z), (x + 1, z + 1), (x, z + 1)):
            heights.setdefault(corner, []).append(cell["groundY"])
    return {
        (x, z): (x * CELL_SIZE + x_offset, round(z * CELL_SIZE * SINE - math.fsum(values) / len(values) * COSINE + y_offset))
        for (x, z), values in sorted(heights.items())
    }


def rectangle_outlines(cells: list[dict], corners: dict[tuple[int, int], tuple[int, int]]) -> list[list[list[int]]]:
    """Trace matrix-cell boundaries before projection, retaining holes and separate components."""
    outlines = []
    for component in _connected_components({(cell["x"], cell["z"]) for cell in cells}):
        for ring in _boundary_rings(_boundary_edges(component)):
            points = [corners[corner] for corner in ring]
            triples = zip(points[-1:] + points[:-1], points, points[1:] + points[:1], strict=True)
            outlines.append([list(point) for before, point, after in triples if not _passes_straight_through(before, point, after)])
    return outlines


def _connected_components(remaining: set[tuple[int, int]]) -> list[list[tuple[int, int]]]:
    """Edge-connected groups of cells, each grown from its smallest remaining cell; empties `remaining`."""
    components = []
    while remaining:
        seed = min(remaining)
        remaining.remove(seed)
        component = [seed]
        pending = [seed]
        while pending:
            x, z = pending.pop()
            for neighbor in ((x - 1, z), (x + 1, z), (x, z - 1), (x, z + 1)):
                if neighbor in remaining:
                    remaining.remove(neighbor)
                    pending.append(neighbor)
                    component.append(neighbor)
        components.append(component)
    return components


def _boundary_edges(component: list[tuple[int, int]]) -> set[tuple[tuple[int, int], tuple[int, int]]]:
    """Directed cell edges that no neighboring cell shares, each running the same way round its cell."""
    edges = set()
    for x, z in component:
        ring = [(x, z), (x + 1, z), (x + 1, z + 1), (x, z + 1)]
        for start, end in zip(ring, ring[1:] + ring[:1], strict=True):
            reverse = (end, start)
            if reverse in edges:
                edges.remove(reverse)
            else:
                edges.add((start, end))
    return edges


def _boundary_rings(edges: set[tuple[tuple[int, int], tuple[int, int]]]) -> list[list[tuple[int, int]]]:
    """Chain boundary edges into closed corner rings, each starting at its smallest edge; empties `edges`."""
    rings = []
    while edges:
        start, current = min(edges)
        edges.remove((start, current))
        ring = [start, current]
        while current != start:
            dx, dz = current[0] - ring[-2][0], current[1] - ring[-2][1]
            # Split touching loops at a diagonal pinch instead of revisiting a vertex.
            for nx, nz in ((dz, -dx), (dx, dz), (-dz, dx), (-dx, -dz)):
                next_edge = (current, (current[0] + nx, current[1] + nz))
                if next_edge in edges:
                    break
            else:
                raise ValueError(f"Unclosed region boundary at matrix corner {current}")
            edges.remove(next_edge)
            current = next_edge[1]
            if current != start:
                ring.append(current)
        rings.append(ring)
    return rings


def _passes_straight_through(a: tuple[int, int], b: tuple[int, int], c: tuple[int, int]) -> bool:
    """Whether b lies on the straight run from a to c, so dropping it leaves the drawn outline unchanged."""
    ab, bc = (b[0] - a[0], b[1] - a[1]), (c[0] - b[0], c[1] - b[1])
    return ab[0] * bc[1] == ab[1] * bc[0] and ab[0] * bc[0] + ab[1] * bc[1] > 0


def _projection_metadata(y_offset: float, x_offset: int) -> dict:
    # Key order is part of regions.json's bytes.
    return {
        "projectionFormula": "y_px = Z_world*sin(p) - groundY*cos(p) + yOffset",
        "yOffset": y_offset,
        "imageXFormula": "x_px = X_world + xOffset",
        "xOffset": x_offset,
        "pitchRadians": PITCH,
        "heightUnits": "groundY is map-model world Z in world units; matrix height byte * 8 world units per level",
        "groundYMethod": (
            "Area-weighted mode of world Z quantized to 0.01 over map-model faces with transformed world normal z > 0.9; "
            "water surfaces count as ground"
        ),
    }


def apply_layout(regions: dict, layout: Layout, ground_by_cell: dict[tuple[int, int], float]) -> None:
    """Write the projection, per-cell groundY, and outlines into extracted regions data."""
    for region in regions["regions"]:
        for cell in region["cells"]:
            cell["groundY"] = ground_by_cell[(cell["x"], cell["z"])]
    regions["camera"].update(_projection_metadata(layout.y_offset, layout.x_offset))
    regions["camera"]["regionCornerMethod"] = (
        "Presentation only: mean groundY of incident eligible region cells at each matrix corner; "
        "shared corners projected and rounded once; boundaries traced in matrix coordinates before projection"
    )
    corners = projected_corners([cell for region in regions["regions"] for cell in region["cells"]], layout.y_offset, layout.x_offset)
    for region in regions["regions"]:
        region["polygons"] = rectangle_outlines(region["cells"], corners)
