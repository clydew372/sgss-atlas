"""Render the matrix as orthographic chunks without scene resets between cells."""
import json
import math
import os
import sys
from pathlib import Path

args = sys.argv[sys.argv.index("--") + 1:]
scene_path, output_path, regions_path, work_path, site_packages = map(Path, args)
sys.path.append(str(site_packages))
sys.path.append("/usr/lib/python3.14/lib-dynload")
import bpy
from mathutils import Matrix, Vector
from PIL import Image

scene_data = json.loads(scene_path.read_text())
regions_data = json.loads(regions_path.read_text())

for obj in list(bpy.data.objects):
    bpy.data.objects.remove(obj, do_unlink=True)
scene = bpy.context.scene
scene.render.engine = "BLENDER_EEVEE"
scene.view_settings.view_transform = "Standard"
scene.view_settings.look = "None"
scene.view_settings.exposure = 0
scene.view_settings.gamma = 1
scene.render.image_settings.file_format = "PNG"
scene.render.resolution_percentage = 100
scene.render.film_transparent = False
scene.world = bpy.data.worlds.new("Overworld background")
scene.world.use_nodes = True
world_background = scene.world.node_tree.nodes.get("Background")
background_srgb = (31 / 255, 35 / 255, 40 / 255)
background_linear = tuple(channel / 12.92 if channel <= 0.04045 else ((channel + 0.055) / 1.055) ** 2.4 for channel in background_srgb)
world_background.inputs["Color"].default_value = (*background_linear, 1)
scene.frame_set(0)


def make_unlit() -> None:
    for material in bpy.data.materials:
        if not material.use_nodes:
            continue
        tree = material.node_tree
        principled = next((node for node in tree.nodes if node.type == "BSDF_PRINCIPLED"), None)
        output = next((node for node in tree.nodes if node.type == "OUTPUT_MATERIAL"), None)
        if principled is None or output is None:
            continue
        base_color = principled.inputs["Base Color"]
        alpha = principled.inputs["Alpha"]
        emission = tree.nodes.new("ShaderNodeEmission")
        emission.inputs["Color"].default_value = base_color.default_value
        if base_color.links:
            tree.links.new(base_color.links[0].from_socket, emission.inputs["Color"])
        transparent = tree.nodes.new("ShaderNodeBsdfTransparent")
        mix = tree.nodes.new("ShaderNodeMixShader")
        if alpha.links:
            tree.links.new(alpha.links[0].from_socket, mix.inputs[0])
        else:
            mix.inputs[0].default_value = alpha.default_value
        tree.links.new(transparent.outputs[0], mix.inputs[1])
        tree.links.new(emission.outputs[0], mix.inputs[2])
        tree.links.new(mix.outputs[0], output.inputs["Surface"])
        material.surface_render_method = "DITHERED"
        for node in tree.nodes:
            if node.type == "TEX_IMAGE":
                node.interpolation = "Closest"


def import_group(filepath: str) -> list:
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=filepath)
    objects = [obj for obj in bpy.data.objects if obj not in before]
    return objects


def duplicate_group(prototypes: list, offset: Vector, scale: list | None = None) -> list:
    clones = {}
    for obj in prototypes:
        clone = obj.copy()
        if obj.data is not None:
            clone.data = obj.data
        clone.hide_render = False
        scene.collection.objects.link(clone)
        clones[obj] = clone
    scaling = Matrix.Identity(4)
    if scale is not None:
        scaling = Matrix.Diagonal((scale[0], scale[2], scale[1], 1.0))
    transform = Matrix.Translation(offset) @ scaling
    for original, clone in clones.items():
        clone.parent = clones.get(original.parent)
        clone.matrix_world = transform @ original.matrix_world
    return list(clones.values())

def import_at(filepath: str, offset: Vector) -> list:
    imported = import_group(filepath)
    for obj in imported:
        obj.matrix_world = Matrix.Translation(offset) @ obj.matrix_world
    return imported

# Each distinct model/texture pair is loaded once; duplicate objects share their mesh datablocks.
map_prototypes = {}
building_prototypes = {}
cell_map_objects = {}
for cell in scene_data["cells"]:
    x = cell["x"] * 512 + 256
    z = cell["z"] * 512 + 256
    ground_height = cell["height"] * 8
    offset = Vector((x, -z, ground_height))
    map_key = cell["convertedMap"]
    if map_key not in map_prototypes:
        map_prototypes[map_key] = import_group(map_key)
        for prototype in map_prototypes[map_key]:
            prototype.hide_render = True
    cell_map_objects[(cell["x"], cell["z"])] = duplicate_group(map_prototypes[map_key], offset)
    for building in cell["buildings"]:
        key = building["convertedModel"]
        # This model is a translucent, horizontal wind-effect billboard, not static overworld geometry.
        if Path(key).name == "wind.gltf":
            continue
        if key not in building_prototypes:
            building_prototypes[key] = import_group(key)
            for prototype in building_prototypes[key]:
                prototype.hide_render = True
        px, py, pz = building["positionTiles"]
        building_offset = Vector((x + px, -z - pz, py))
        duplicate_group(building_prototypes[key], building_offset, scale=building["scale"])
make_unlit()

meshes = [obj for obj in scene.objects if obj.type == "MESH" and not obj.hide_render]
if not meshes:
    raise RuntimeError("no map geometry was imported")
# Keep joint animations at rest. Field texture animations are frozen upstream:
# extract.py patches transferred texels and build.py writes SRT texture offsets.
for animation in bpy.data.actions:
    animation.use_cyclic = False
scene.frame_set(0)

# Camera elevation is the default field camera's pitch below horizontal. Game X
# is Blender X, game Z (south) is Blender -Y, game height Y is Blender Z. With
# screen up u = (0, sin p, cos p), the downward screen coordinate of a point is
# s = -(Y_b*sin p + Z_b*cos p) = Z_game*sin p - Y_game*cos p.
pitch = math.radians(0x229e * 360 / 65536)
sine, cosine = math.sin(pitch), math.cos(pitch)
screen_up = Vector((0, sine, cosine))
view_direction = Vector((0, cosine, -sine))
max_x = float("-inf")
min_x = float("inf")
min_projected, max_projected = float("inf"), float("-inf")
for obj in meshes:
    for corner in obj.bound_box:
        point = obj.matrix_world @ Vector(corner)
        projected = -point.dot(screen_up)
        max_x = max(max_x, point.x)
        min_x = min(min_x, point.x)
        min_projected = min(min_projected, projected)
        max_projected = max(max_projected, projected)
matrix_width = scene_data["matrix"]["width"] * 512
if min_x < 0:
    raise RuntimeError(f"map geometry is clipped at left edge: min_x={min_x}")
image_width = max(matrix_width, int(math.ceil(max_x)))
image_height = int(math.ceil(max_projected - min_projected))
y_offset = -min_projected
ground_y_by_cell = {}
for key, objects in cell_map_objects.items():
    weighted_heights = {}
    for obj in objects:
        if obj.type != "MESH":
            continue
        world = obj.matrix_world
        normal_matrix = world.to_3x3().inverted().transposed()
        for polygon in obj.data.polygons:
            if (normal_matrix @ polygon.normal).normalized().z <= 0.9:
                continue
            vertices = [world @ obj.data.vertices[index].co for index in polygon.vertices]
            area = sum((vertices[index] - vertices[0]).cross(vertices[index + 1] - vertices[0]).length * 0.5 for index in range(1, len(vertices) - 1))
            height = round(sum(vertex.z for vertex in vertices) / len(vertices), 2)
            weighted_heights[height] = weighted_heights.get(height, 0.0) + area
    if not weighted_heights:
        raise RuntimeError(f"map cell {key} has no near-horizontal ground faces")
    ground_y_by_cell[key] = max(weighted_heights, key=weighted_heights.get)
for region in regions_data["regions"]:
    for cell in region["cells"]:
        cell["groundY"] = ground_y_by_cell[(cell["x"], cell["z"])]
regions_data["image"]["width"] = image_width
regions_data["image"]["height"] = image_height
regions_data["camera"].update({"projectionFormula": "y_px = Z_world*sin(p) - groundY*cos(p) + yOffset", "yOffset": y_offset, "imageXFormula": "x_px = X_world + xOffset", "xOffset": 0, "pitchRadians": pitch, "heightUnits": "groundY is map-model world Z in world units; matrix height byte * 8 world units per level", "groundYMethod": "Area-weighted mode of world Z quantized to 0.01 over map-model faces with transformed world normal z > 0.9; water surfaces count as ground"})

def rectangle_outlines(cells: list[dict]) -> list[list[list[int]]]:
    # Build edge-connected components first so corner-touching cells stay separate.
    by_key = {(cell["x"], cell["z"], cell["groundY"]) for cell in cells}
    remaining = set(by_key)
    outlines = []
    while remaining:
        seed = remaining.pop()
        component = [seed]
        pending = [seed]
        while pending:
            x, z, ground_y = pending.pop()
            for neighbor in ((x - 1, z, ground_y), (x + 1, z, ground_y), (x, z - 1, ground_y), (x, z + 1, ground_y)):
                if neighbor in remaining:
                    remaining.remove(neighbor)
                    pending.append(neighbor)
                    component.append(neighbor)
        edges = set()
        for x, z, ground_y in component:
            left, right = x * 512, (x + 1) * 512
            top, bottom = z * 512, (z + 1) * 512
            points = [(left, top), (right, top), (right, bottom), (left, bottom)]
            ring = [(px, int(round(pz * sine - ground_y * cosine + y_offset))) for px, pz in points]
            for start, end in zip(ring, ring[1:] + ring[:1]):
                reverse = (end, start)
                if reverse in edges:
                    edges.remove(reverse)
                else:
                    edges.add((start, end))
        while edges:
            start, current = next(iter(edges))
            edges.remove((start, current))
            ring = [start, current]
            while current != start:
                next_edge = next((edge for edge in edges if edge[0] == current), None)
                if next_edge is None:
                    break
                edges.remove(next_edge)
                current = next_edge[1]
                if current != start:
                    ring.append(current)
            outlines.append([[int(px), int(py)] for px, py in ring])
    return outlines

for region in regions_data["regions"]:
    region["polygons"] = rectangle_outlines(region["cells"])

# Render 2048px square windows of one orthographic projection and paste them
# edge to edge. Each window's camera sits on the view ray through the window's
# centre, backed off far enough that no geometry lies behind it.
chunk = 2048
camera_data = bpy.data.cameras.new("overworld-orthographic")
camera_data.type = "ORTHO"
camera = bpy.data.objects.new("overworld-camera", camera_data)
scene.collection.objects.link(camera)
scene.camera = camera
camera_data.ortho_scale = float(chunk)
camera_distance = 20000.0
camera_data.clip_start = 1.0
camera_data.clip_end = camera_distance * 2
scene.render.resolution_x = chunk
scene.render.resolution_y = chunk
scene.render.resolution_percentage = 100

composite = Image.new("RGB", (image_width, image_height), (31, 35, 40))
for top in range(0, image_height, chunk):
    for left in range(0, image_width, chunk):
        current_width = min(chunk, image_width - left)
        current_height = min(chunk, image_height - top)
        centre_s = top + chunk / 2 - y_offset
        centre = Vector((left + chunk / 2, 0, 0)) - centre_s * screen_up
        camera.location = centre - view_direction * camera_distance
        camera.rotation_euler = view_direction.to_track_quat("-Z", "Y").to_euler()
        chunk_path = work_path / f"render-{left}-{top}.png"
        scene.render.filepath = str(chunk_path)
        bpy.ops.render.render(write_still=True)
        with Image.open(chunk_path) as rendered:
            crop = rendered.crop((0, 0, current_width, current_height))
            composite.paste(crop.convert("RGB"), (left, top))
        chunk_path.unlink()
    print(f"Rendered rows {top}..{min(top + chunk, image_height)} / {image_height}", flush=True)

output_path.parent.mkdir(parents=True, exist_ok=True)
composite.save(output_path, format="PNG", optimize=False)
regions_path.write_text(json.dumps(regions_data, indent=2) + "\n")
print(f"Rendered composite {image_width}x{image_height}; yOffset={y_offset}; scene cells={len(scene_data['cells'])}", flush=True)
