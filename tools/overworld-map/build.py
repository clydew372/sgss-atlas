#!/usr/bin/env python3
"""Rebuild generated overworld map assets from the two local ROM images."""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import multiprocessing
import os
import re
import shutil
import struct
import subprocess
import sys
import time
import tomllib
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

import render_gl
import scene_geometry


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
            if (
                node.get("translation", [0, 0, 0]) != [0, 0, 0]
                or node.get("rotation", [0, 0, 0, 1]) != [0, 0, 0, 1]
                or node.get("scale", [1, 1, 1]) != [1, 1, 1]
            ):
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
            if any(not math.isclose(value, expected, abs_tol=1e-6) for value, expected in zip(matrix, identity, strict=True)):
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
APICULA_COMMIT = "3d4e91e14045392a49c89e86dab8cb936225588c"
TILE_SIZE = 256
TILE_QUALITY = 95
TILE_METHOD = 6
BACKGROUND = "#1f2328"
REVIEW_DIRECTORY = Path("/tmp/sgss-map-research/OverworldRender")
# Physical performance cores; WebP encoding stops scaling past them
# (2026-10-08 measurement: 6 workers 6.6 s, 12 workers 4.0 s, 18 workers 3.4 s).
ENCODE_WORKERS = min(12, os.cpu_count() or 1)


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


def convert_one(work: Path, apicula: str, kind: str, key: list, ground_animations: dict) -> tuple[str, Path, list[str]]:
    """Convert one model/texture pair with apicula and post-process its glTF."""
    source_dir, texture_dir = ("map-models", "map-textures") if kind == "maps" else ("building-models", "building-textures")
    model_id, texture_id = key[0], key[1]
    ground_animation = key[2] if kind == "maps" else None
    suffix = "" if ground_animation is None else f"-anim{ground_animation}"
    output = work / "converted" / f"{kind}-{model_id}-{texture_id}{suffix}"
    output.parent.mkdir(parents=True, exist_ok=True)
    model_path = work / "inputs" / source_dir / f"{model_id:04d}.nsbmd"
    texture_path = work / "inputs" / texture_dir / f"{texture_id:04d}.nsbtx"
    subprocess.run(
        [apicula, "convert", str(model_path), str(texture_path), "-f", "gltf", "-o", str(output)], check=True, stdout=subprocess.DEVNULL
    )
    gltf_files = sorted(output.glob("*.gltf"))
    if len(gltf_files) != 1:
        raise RuntimeError(f"expected one glTF for {kind} {model_id}/{texture_id}, got {gltf_files}")
    log = []
    if strip_identity_skin(gltf_files[0]):
        log.append(f"Removed identity skinning from static {kind} model {model_id}/{texture_id}")
    if ground_animation is not None:
        applied = apply_ground_animation(gltf_files[0], ground_animations[str(ground_animation)]["textureOffsets"])
        log.append(f"Ground animation {ground_animation} texture offsets on map {model_id}/{texture_id}: {applied}")
    return ":".join(str(part) for part in key), gltf_files[0], log


def convert_assets(work: Path, apicula: str) -> None:
    """Run every apicula conversion concurrently; each is an independent process writing its own directory."""
    scene_path = work / "scene.json"
    scene = json.loads(scene_path.read_text())
    # Extraction records the pack ids per area to avoid reopening ROM containers.
    area_textures = json.loads((work / "area-textures.json").read_text())
    ground_animations = scene["fieldAnimation"]["groundAnimations"]
    jobs = [(kind, key) for kind in ("maps", "buildings") for key in scene["conversions"][kind]]
    print(f"$ {apicula} convert x{len(jobs)} ({os.cpu_count()} concurrent)", flush=True)
    converted: dict[str, dict[str, str]] = {"maps": {}, "buildings": {}}
    with ThreadPoolExecutor(max_workers=os.cpu_count()) as pool:
        results = pool.map(lambda job: (job[0], convert_one(work, apicula, job[0], job[1], ground_animations)), jobs)
        for kind, (key, path, log) in results:
            converted[kind][key] = str(path)
            for line in log:
                print(line)
    for cell in scene["cells"]:
        textures = area_textures[str(cell["areaDataId"])]
        cell["convertedMap"] = converted["maps"][f"{cell['mapMember']}:{textures['map']}:{cell['groundAnimation']}"]
        for building in cell["buildings"]:
            building["convertedModel"] = converted["buildings"][f"{building['modelId']}:{textures['building']}"]
    scene_path.write_text(json.dumps(scene, indent=2) + "\n")


def render(work: Path, regions_path: Path, max_zoom: int) -> tuple[np.ndarray, int, dict]:
    """Lay out and render the scene; writes regions.json and returns the padded composite and unpadded height."""
    scene = json.loads((work / "scene.json").read_text())
    instances = scene_geometry.scene_instances(scene)
    models = {path: scene_geometry.load_model(path) for path in sorted({instance.model for instance in instances})}
    layout = scene_geometry.image_layout(instances, models, scene["matrix"]["width"])
    ground = {
        instance.cell: scene_geometry.ground_height(models[instance.model], instance.offset) for instance in instances if instance.is_map
    }
    regions = json.loads(regions_path.read_text())
    scene_geometry.apply_layout(regions, layout, ground)
    # Pad right and bottom to a multiple of 2^maxZoom so every pyramid level stays registered.
    pad = 1 << max_zoom
    padded = ((layout.image_width + pad - 1) // pad * pad, (layout.image_height + pad - 1) // pad * pad)
    regions["image"].update({"width": padded[0], "height": padded[1]})
    regions_path.write_text(pretty_json(regions))
    composite, renderer_info = render_gl.render_composite(instances, models, layout, padded)
    print(
        f"Rendered composite {layout.image_width}x{layout.image_height} (padded {padded[0]}x{padded[1]}); "
        f"yOffset={layout.y_offset}; scene cells={len(scene['cells'])}; instances={len(instances)}",
        flush=True,
    )
    return composite, layout.image_height, renderer_info


# Composite and pyramid levels for forked workers: set before the pool forks, read-only afterwards,
# so workers share the pages instead of receiving pickled copies.
@dataclass(frozen=True)
class _SharedImages:
    composite: np.ndarray
    image_height: int
    levels: dict[int, Image.Image]


_SHARED: list[_SharedImages] = []


def _encode_column(job: tuple[int, int, Path]) -> int:
    zoom, x, output = job
    level = _SHARED[0].levels[zoom]
    # Preserve sharp native pixels; reduced levels favor compact overview downloads.
    lossless = zoom == max(_SHARED[0].levels)
    width, height = level.size
    count = 0
    column = output / "tiles" / str(zoom) / str(x)
    column.mkdir(parents=True, exist_ok=True)
    for y in range((height + TILE_SIZE - 1) // TILE_SIZE):
        tile = Image.new("RGB", (TILE_SIZE, TILE_SIZE), BACKGROUND)
        tile.paste(level.crop((x * TILE_SIZE, y * TILE_SIZE, min((x + 1) * TILE_SIZE, width), min((y + 1) * TILE_SIZE, height))), (0, 0))
        tile.save(column / f"{y}.webp", "WEBP", quality=TILE_QUALITY, lossless=lossless, method=TILE_METHOD)
        count += 1
    return count


def _overview() -> Path:
    """Review thumbnail of the unpadded render."""
    REVIEW_DIRECTORY.mkdir(parents=True, exist_ok=True)
    shared = _SHARED[0]
    overview = Image.fromarray(shared.composite[: shared.image_height])
    overview.thumbnail((1800, 1800), Image.Resampling.LANCZOS)
    path = REVIEW_DIRECTORY / "overworld-overview.png"
    overview.save(path)
    return path


def _regions_overlay(regions_path: Path) -> Path:
    """Full-size review render with every region outline and area id drawn on it."""
    REVIEW_DIRECTORY.mkdir(parents=True, exist_ok=True)
    shared = _SHARED[0]
    overlay = Image.fromarray(shared.composite[: shared.image_height]).copy()
    region_data = json.loads(regions_path.read_text())
    draw = ImageDraw.Draw(overlay)
    font = ImageFont.load_default()
    for region in region_data["regions"]:
        for ring in region["polygons"]:
            points = [(round(point[0]), round(point[1])) for point in ring]
            if len(points) > 1:
                draw.line([*points, points[0]], fill=(255, 64, 64), width=2)
        if region["polygons"]:
            first_ring = region["polygons"][0]
            if first_ring:
                x, y = first_ring[0]
                draw.text(
                    (round(x) + 3, round(y) + 3),
                    str(region["areaId"]),
                    fill=(255, 255, 0),
                    font=font,
                    stroke_width=1,
                    stroke_fill=(0, 0, 0),
                )
    path = REVIEW_DIRECTORY / "overworld-regions-overlay.png"
    # A review aid in /tmp, not a committed asset: fast zlib level instead of the default.
    overlay.save(path, compress_level=1)
    return path


def publish_images(composite: np.ndarray, image_height: int, output: Path, regions_path: Path, max_zoom: int) -> tuple[int, Path, Path]:
    """Encode the XYZ WebP pyramid and write the review images, all in one pool of forked workers.

    Levels are BOX downscales of the full padded composite, built before the fork.
    The native level is lossless; reduced levels retain lossy WebP encoding.
    """
    image = Image.fromarray(composite)
    width, height = image.size

    def level(zoom: int) -> tuple[int, Image.Image]:
        scale = 1 << (max_zoom - zoom)
        return zoom, image if scale == 1 else image.resize(
            ((width + scale - 1) // scale, (height + scale - 1) // scale), Image.Resampling.BOX
        )

    with ThreadPoolExecutor(max_workers=max_zoom + 1) as threads:
        levels = dict(threads.map(level, range(max_zoom + 1)))
    _SHARED.append(_SharedImages(composite, image_height, levels))
    jobs = [(zoom, x, output) for zoom in range(max_zoom, -1, -1) for x in range((levels[zoom].size[0] + TILE_SIZE - 1) // TILE_SIZE)]
    try:
        # multiprocessing.Pool forks every worker before starting its own threads.
        with multiprocessing.get_context("fork").Pool(ENCODE_WORKERS) as pool:
            overlay = pool.apply_async(_regions_overlay, (regions_path,))
            overview = pool.apply_async(_overview)
            tile_count = sum(pool.imap_unordered(_encode_column, jobs))
            return tile_count, overview.get(), overlay.get()
    finally:
        _SHARED.clear()


def python_dependencies() -> list[str]:
    return tomllib.loads((TOOL_DIR / "pyproject.toml").read_text())["project"]["dependencies"]


def manifest(output: Path, regions: Path, work: Path, renderer: dict) -> tuple[int, int]:
    """Hash every published file and record the build's provenance; returns (file count, bytes)."""
    files = []
    total = 0
    for path in sorted(p for p in output.rglob("*") if p.is_file() and p.name != "manifest.json"):
        data = path.read_bytes()
        rel = path.relative_to(output).as_posix()
        files.append({"path": rel, "sha256": hashlib.sha256(data).hexdigest(), "bytes": len(data)})
        total += len(data)
    regions_bytes = regions.read_bytes()
    regions_entry = {
        "path": regions.relative_to(ROOT).as_posix(),
        "sha256": hashlib.sha256(regions_bytes).hexdigest(),
        "bytes": len(regions_bytes),
    }
    archive_hash = hashlib.sha256((work / "archive-parity.txt").read_bytes()).hexdigest()
    field_animation = json.loads((work / "scene.json").read_text())["fieldAnimation"]
    payload = {
        "generator": {
            "name": "sgss-overworld-map",
            "apicula": APICULA_COMMIT,
            "renderer": renderer,
            "pythonDependencies": python_dependencies(),
            "tileEncoding": {
                "format": "WebP",
                "quality": TILE_QUALITY,
                "lossless": False,
                "losslessNativeZoom": json.loads(regions_bytes)["image"]["maxNativeZoom"],
                "method": TILE_METHOD,
            },
        },
        "roms": json.loads(regions_bytes)["source"]["roms"],
        "archiveParity": f"byte-identical across hacks; archive parity digest {archive_hash}",
        "excludedZones": json.loads((work / "excluded-zones.json").read_text()),
        "buildingSubstitutions": json.loads((work / "building-substitutions.json").read_text()),
        "fieldAnimation": field_animation,
        "renderExclusions": [
            {
                "modelId": 28,
                "modelName": "wind",
                "reason": "translucent horizontal wind-effect billboard; excluded from the static overworld render",
            }
        ],
        "regions": regions_entry,
        "files": files,
    }
    (output / "manifest.json").write_text(pretty_json(payload))
    return len(files) + 1, total + len(regions_bytes)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--sacred-gold", type=Path, required=True)
    parser.add_argument("--storm-silver", type=Path, required=True)
    parser.add_argument("--apicula", default="apicula")
    parser.add_argument("--work", type=Path, default=TOOL_DIR / "build")
    parser.add_argument("--output", type=Path, default=ROOT / "public/overworld")
    parser.add_argument("--regions", type=Path, default=ROOT / "src/overworld/regions.json")
    parser.add_argument("--max-zoom", type=int, default=7)
    args = parser.parse_args()
    work, output, regions = args.work.resolve(), args.output.resolve(), args.regions.resolve()
    stages: list[tuple[str, float]] = []
    started = mark = time.monotonic()

    def stage(name: str) -> None:
        nonlocal mark
        now = time.monotonic()
        stages.append((name, now - mark))
        mark = now

    for directory in (work, output):
        if directory.exists():
            shutil.rmtree(directory)
        directory.mkdir(parents=True)
    run(
        [
            sys.executable,
            str(TOOL_DIR / "extract.py"),
            "--sacred-gold",
            str(args.sacred_gold),
            "--storm-silver",
            str(args.storm_silver),
            "--work",
            str(work),
            "--regions",
            str(regions),
            "--max-native-zoom",
            str(args.max_zoom),
        ]
    )
    stage("extract")
    convert_assets(work, args.apicula)
    stage("convert")
    composite, image_height, renderer = render(work, regions, args.max_zoom)
    stage("render")
    tile_count, overview_path, overlay_path = publish_images(composite, image_height, output, regions, args.max_zoom)
    stage("tiles and review images")
    file_count, total_bytes = manifest(output, regions, work, renderer)
    stage("manifest")
    scene = json.loads((work / "scene.json").read_text())
    substitutions = len(json.loads((work / "building-substitutions.json").read_text()))
    excluded = len(json.loads((work / "excluded-zones.json").read_text()))
    tile_bytes = sum(path.stat().st_size for path in (output / "tiles").rglob("*.webp"))
    region_count = len(json.loads(regions.read_text())["regions"])
    print(f"Building model substitutions: {substitutions}; details in manifest.json")
    print(
        f"Cells rendered: {len(scene['cells'])}; regions emitted: {region_count}; tiles: {tile_count}; "
        f"tile bytes: {tile_bytes}; manifest files: {file_count}; committed asset bytes: {total_bytes}; excluded zones: {excluded}"
    )
    print(
        "Stage seconds: "
        + "; ".join(f"{name} {seconds:.1f}" for name, seconds in stages)
        + f"; total build seconds: {time.monotonic() - started:.1f}"
    )
    print(f"Visual review: {overview_path} ; {overlay_path}")


if __name__ == "__main__":
    main()
