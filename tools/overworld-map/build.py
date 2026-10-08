#!/usr/bin/env python3
"""Rebuild generated overworld map assets from the two local ROM images."""
from __future__ import annotations

import argparse
import hashlib
import json
import math
import shutil
import struct
import subprocess
import sys
import time
import re
from pathlib import Path


def pretty_json(value: object) -> str:
    text = json.dumps(value, indent=2)
    text = re.sub(
        r"\[\n((?:[ \t]*-?\d+(?:\.\d+)?,\n)+[ \t]*-?\d+(?:\.\d+)?\n)[ \t]*\]",
        lambda match: "[" + ", ".join(re.findall(r"-?\d+(?:\.\d+)?", match.group(0))) + "]",
        text,
    )
    text = re.sub(
        r'\[\n((?:[ \t]*"[^"\n]*",?\n)+)[ \t]*\]',
        lambda match: "[" + ", ".join(re.findall(r'"[^"\n]*"', match.group(1))) + "]",
        text,
    )
    def compact_ring(match: re.Match[str]) -> str:
        indent = match.group(1)
        points = re.findall(r"\[[^\[\]\n]+\]", match.group(2))
        compact = indent + "[" + ", ".join(points) + "]"
        return compact if len(compact) <= 100 else match.group(0)

    text = re.sub(
        r"(?m)^([ \t]*)\[\n((?:\1  \[-?\d+(?:\.\d+)?, -?\d+(?:\.\d+)?\],?\n)+)\1\]",
        compact_ring,
        text,
    )
    def compact_single_ring_polygon(match: re.Match[str]) -> str:
        indent, ring = match.group(1), match.group(2)
        compact = indent + '"polygons": [' + ring + "]"
        return compact if len(compact) <= 100 else match.group(0)

    text = re.sub(
        r'(?m)^([ \t]*)"polygons": \[\n\1  (\[\[.*\]\])\n\1\]',
        compact_single_ring_polygon,
        text,
    )

    return text + "\n"


def strip_identity_skin(path: Path) -> bool:
    gltf = json.loads(path.read_text())
    skins = gltf.get("skins", [])
    if not skins or gltf.get("animations"):
        return False
    nodes = gltf.get("nodes", [])
    for skin in skins:
        for joint in skin.get("joints", []):
            node = nodes[joint]
            if node.get("translation", [0, 0, 0]) != [0, 0, 0] or node.get("rotation", [0, 0, 0, 1]) != [0, 0, 0, 1] or node.get("scale", [1, 1, 1]) != [1, 1, 1]:
                return False
        accessor_id = skin.get("inverseBindMatrices")
        if accessor_id is None:
            continue
        accessor = gltf["accessors"][accessor_id]
        view = gltf["bufferViews"][accessor["bufferView"]]
        binary = (path.parent / gltf["buffers"][view["buffer"]].get("uri", "")).read_bytes()
        offset = view.get("byteOffset", 0) + accessor.get("byteOffset", 0)
        stride = view.get("byteStride", 64)
        identity = (1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0)
        for index in range(accessor["count"]):
            matrix = struct.unpack_from("<16f", binary, offset + index * stride)
            if any(not math.isclose(value, expected, abs_tol=1e-6) for value, expected in zip(matrix, identity)):
                return False
    for node in nodes:
        node.pop("skin", None)
    for mesh in gltf.get("meshes", []):
        for primitive in mesh.get("primitives", []):
            primitive.get("attributes", {}).pop("JOINTS_0", None)
            primitive.get("attributes", {}).pop("WEIGHTS_0", None)
    gltf.pop("skins", None)
    path.write_text(json.dumps(gltf, indent=2) + "\n")
    return True

ROOT = Path(__file__).resolve().parents[2]
TOOL_DIR = Path(__file__).resolve().parent


def run(command: list[str]) -> None:
    print("$ " + " ".join(map(str, command)), flush=True)
    subprocess.run(command, check=True)


def apply_ground_animation(path: Path, offsets: dict[str, list[float]]) -> list[str]:
    """Freeze a texture-SRT animation into glTF KHR_texture_transform offsets on the named materials."""
    gltf = json.loads(path.read_text())
    applied = []
    for material in gltf.get("materials", []):
        texture = material.get("pbrMetallicRoughness", {}).get("baseColorTexture")
        if material.get("name") not in offsets or texture is None:
            continue
        texture.setdefault("extensions", {})["KHR_texture_transform"] = {"offset": offsets[material["name"]]}
        applied.append(material["name"])
    if applied:
        used = gltf.setdefault("extensionsUsed", [])
        if "KHR_texture_transform" not in used:
            used.append("KHR_texture_transform")
        path.write_text(json.dumps(gltf, indent=2) + "\n")
    return applied


def convert_assets(work: Path, apicula: str) -> None:
    scene_path = work / "scene.json"
    scene = json.loads(scene_path.read_text())
    ground_animations = scene["fieldAnimation"]["groundAnimations"]
    converted = {"maps": {}, "buildings": {}}
    for kind, keys, source_dir, texture_dir in (
        ("maps", scene["conversions"]["maps"], "map-models", "map-textures"),
        ("buildings", scene["conversions"]["buildings"], "building-models", "building-textures"),
    ):
        for key in keys:
            model_id, texture_id = key[0], key[1]
            ground_animation = key[2] if kind == "maps" else None
            suffix = "" if ground_animation is None else f"-anim{ground_animation}"
            output = work / "converted" / f"{kind}-{model_id}-{texture_id}{suffix}"
            output.parent.mkdir(parents=True, exist_ok=True)
            model_path = work / "inputs" / source_dir / f"{model_id:04d}.nsbmd"
            texture_path = work / "inputs" / texture_dir / f"{texture_id:04d}.nsbtx"
            run([apicula, "convert", str(model_path), str(texture_path), "-f", "gltf", "-o", str(output)])
            gltf_files = sorted(output.glob("*.gltf"))
            if len(gltf_files) != 1:
                raise RuntimeError(f"expected one glTF for {kind} {model_id}/{texture_id}, got {gltf_files}")
            if strip_identity_skin(gltf_files[0]):
                print(f"Removed identity skinning from static {kind} model {model_id}/{texture_id}")
            if ground_animation is not None:
                applied = apply_ground_animation(gltf_files[0], ground_animations[str(ground_animation)]["textureOffsets"])
                print(f"Ground animation {ground_animation} texture offsets on map {model_id}/{texture_id}: {applied}")
            converted[kind][":".join(str(part) for part in key)] = str(gltf_files[0])
    for cell in scene["cells"]:
        cell["convertedMap"] = converted["maps"][f"{cell['mapMember']}:{u16_area_texture(work, cell['areaDataId'])}:{cell['groundAnimation']}"]
        for building in cell["buildings"]:
            building["convertedModel"] = converted["buildings"][f"{building['modelId']}:{building_texture_pack(work, cell['areaDataId'])}"]
    scene_path.write_text(json.dumps(scene, indent=2) + "\n")


def u16_area_texture(work: Path, area_data_id: int) -> int:
    # Extraction records the pack ids alongside each scene cell to avoid reopening ROM containers.
    scene = json.loads((work / "area-textures.json").read_text())
    return scene[str(area_data_id)]["map"]


def building_texture_pack(work: Path, area_data_id: int) -> int:
    scene = json.loads((work / "area-textures.json").read_text())
    return scene[str(area_data_id)]["building"]


def build_tiles(image_path: Path, output: Path, regions_path: Path, tile_size: int, max_zoom: int, background: str) -> int:
    from PIL import Image

    image = Image.open(image_path).convert("RGB")
    width, height = image.size
    pad = 1 << max_zoom
    padded_width = (width + pad - 1) // pad * pad
    padded_height = (height + pad - 1) // pad * pad
    if (padded_width, padded_height) != image.size:
        padded = Image.new("RGB", (padded_width, padded_height), background)
        padded.paste(image, (0, 0))
        image.close()
        image = padded
        image.save(image_path, format="PNG", optimize=False)
    width, height = image.size
    regions = json.loads(regions_path.read_text())
    regions["image"].update({"width": width, "height": height})
    regions_path.write_text(pretty_json(regions))
    count = 0
    for zoom in range(max_zoom + 1):
        scale = 1 << (max_zoom - zoom)
        level_width = (width + scale - 1) // scale
        level_height = (height + scale - 1) // scale
        level = image if scale == 1 else image.resize((level_width, level_height), Image.Resampling.BOX)
        for x in range((level_width + tile_size - 1) // tile_size):
            for y in range((level_height + tile_size - 1) // tile_size):
                tile = Image.new("RGB", (tile_size, tile_size), background)
                crop = level.crop((x * tile_size, y * tile_size, min((x + 1) * tile_size, level_width), min((y + 1) * tile_size, level_height)))
                tile.paste(crop, (0, 0))
                path = output / "tiles" / str(zoom) / str(x) / f"{y}.webp"
                path.parent.mkdir(parents=True, exist_ok=True)
                tile.save(path, "WEBP", quality=95, method=6)
                count += 1
        if level is not image:
            level.close()
    image.close()
    return count


def create_visualizations(image_path: Path, regions_path: Path) -> tuple[Path, Path]:
    from PIL import Image, ImageDraw, ImageFont

    target = Path("/tmp/sgss-map-research/OverworldRender")
    target.mkdir(parents=True, exist_ok=True)
    overview = Image.open(image_path)
    overview.thumbnail((1800, 1800), Image.Resampling.LANCZOS)
    overview_path = target / "overworld-overview.png"
    overview.save(overview_path)
    overview.close()
    region_data = json.loads(regions_path.read_text())
    overlay = Image.open(image_path)
    draw = ImageDraw.Draw(overlay)
    font = ImageFont.load_default()
    for region in region_data["regions"]:
        for ring in region["polygons"]:
            points = [(round(point[0]), round(point[1])) for point in ring]
            if len(points) > 1:
                draw.line(points + [points[0]], fill=(255, 64, 64), width=2)
        if region["polygons"]:
            first_ring = region["polygons"][0]
            if first_ring:
                x, y = first_ring[0]
                draw.text((round(x) + 3, round(y) + 3), str(region["areaId"]), fill=(255, 255, 0), font=font, stroke_width=1, stroke_fill=(0, 0, 0))
    overlay_path = target / "overworld-regions-overlay.png"
    overlay.save(overlay_path, optimize=False)
    overlay.close()
    return overview_path, overlay_path


def manifest(output: Path, regions: Path, roms: list[dict], apicula_commit: str, blender_version: str, packages: list[str], archive_parity: str, excluded_zones: list[dict], building_substitutions: list[dict], field_animation: dict) -> tuple[int, int]:
    files = []
    total = 0
    for path in sorted(p for p in output.rglob("*") if p.is_file() and p.name != "manifest.json"):
        data = path.read_bytes()
        rel = path.relative_to(output).as_posix()
        files.append({"path": rel, "sha256": hashlib.sha256(data).hexdigest(), "bytes": len(data)})
        total += len(data)
    regions_bytes = regions.read_bytes()
    regions_entry = {"path": regions.relative_to(ROOT).as_posix(), "sha256": hashlib.sha256(regions_bytes).hexdigest(), "bytes": len(regions_bytes)}
    payload = {"generator": {"name": "sgss-overworld-map", "apicula": apicula_commit, "blender": blender_version, "pythonDependencies": packages, "tileEncoding": {"format": "WebP", "quality": 95, "lossless": False, "method": 6}}, "roms": roms, "archiveParity": archive_parity, "excludedZones": excluded_zones, "buildingSubstitutions": building_substitutions, "fieldAnimation": field_animation, "renderExclusions": [{"modelId": 28, "modelName": "wind", "reason": "translucent horizontal wind-effect billboard; excluded from the static overworld render"}], "regions": regions_entry, "files": files}
    (output / "manifest.json").write_text(pretty_json(payload))
    return len(files) + 1, total + len(regions_bytes)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--sacred-gold", type=Path, required=True)
    parser.add_argument("--storm-silver", type=Path, required=True)
    parser.add_argument("--apicula", default="apicula")
    parser.add_argument("--blender", default="blender")
    parser.add_argument("--work", type=Path, default=TOOL_DIR / "build")
    parser.add_argument("--output", type=Path, default=ROOT / "public/overworld")
    parser.add_argument("--regions", type=Path, default=ROOT / "src/overworld/regions.json")
    parser.add_argument("--max-zoom", type=int, default=7)
    args = parser.parse_args()
    started = time.monotonic()
    if args.work.exists():
        shutil.rmtree(args.work)
    args.work.mkdir(parents=True)
    if args.output.exists():
        shutil.rmtree(args.output)
    args.output.mkdir(parents=True)
    run([sys.executable, str(TOOL_DIR / "extract.py"), "--sacred-gold", str(args.sacred_gold), "--storm-silver", str(args.storm_silver), "--work", str(args.work), "--regions", str(args.regions), "--max-native-zoom", str(args.max_zoom)])
    convert_assets(args.work, args.apicula)
    site_packages = subprocess.check_output([sys.executable, "-c", "import site; print(site.getsitepackages()[0])"], text=True).strip()
    render_path = args.work / "composite.png"
    render_started = time.monotonic()
    run([args.blender, "--background", "--python", str(TOOL_DIR / "render_blender.py"), "--", str(args.work / "scene.json"), str(render_path), str(args.regions), str(args.work), site_packages])
    if not render_path.is_file():
        raise RuntimeError(f"Blender returned without writing the composite: {render_path}")
    render_seconds = time.monotonic() - render_started
    overview_path, overlay_path = create_visualizations(render_path, args.regions)
    tile_count = build_tiles(render_path, args.output, args.regions, 256, args.max_zoom, "#1f2328")
    archive_hash = hashlib.sha256((args.work / "archive-parity.txt").read_bytes()).hexdigest()
    rom_info = json.loads(args.regions.read_text())["source"]["roms"]
    blender_version = subprocess.check_output([args.blender, "--version"], text=True).splitlines()[0]
    excluded_zones = json.loads((args.work / "excluded-zones.json").read_text())
    building_substitutions = json.loads((args.work / "building-substitutions.json").read_text())
    field_animation = json.loads((args.work / "scene.json").read_text())["fieldAnimation"]
    file_count, total_bytes = manifest(args.output, args.regions, rom_info, "3d4e91e14045392a49c89e86dab8cb936225588c", blender_version, ["ndspy==4.2.0", "Pillow==11.3.0", "numpy==2.5.3"], f"byte-identical across hacks; archive parity digest {archive_hash}", excluded_zones, building_substitutions, field_animation)
    print(f"Building model substitutions: {len(building_substitutions)}; details in manifest.json")
    tile_bytes = sum(path.stat().st_size for path in (args.output / "tiles").rglob("*.webp"))
    scene_cells = len(json.loads((args.work / "scene.json").read_text())["cells"])
    region_count = len(json.loads(args.regions.read_text())["regions"])
    print(f"Cells rendered: {scene_cells}; regions emitted: {region_count}; tiles: {tile_count}; tile bytes: {tile_bytes}; manifest files: {file_count}; committed asset bytes: {total_bytes}; excluded zones: {len(excluded_zones)}; render seconds: {render_seconds:.1f}; total build seconds: {time.monotonic() - started:.1f}")
    print(f"Visual review: {overview_path} ; {overlay_path}")


if __name__ == "__main__":
    main()
