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
import time
import tomllib
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

import extract
import render_gl
import scene_geometry
import view_mask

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


# Regex fragments and the line width pretty_json compacts to.
JSON_NUMBER = r"-?\d+(?:\.\d+)?"
JSON_STRING = r'"[^"\n]*"'
COMPACT_LINE_LIMIT = 100


def pretty_json(value: object) -> str:
    """Two-space JSON with flat number and string arrays, point rings and single-ring polygons on one line when they fit."""
    text = json.dumps(value, indent=2)
    text = re.sub(
        rf"\[\n((?:[ \t]*{JSON_NUMBER},\n)+[ \t]*{JSON_NUMBER}\n)[ \t]*\]",
        lambda match: "[" + ", ".join(re.findall(JSON_NUMBER, match.group(0))) + "]",
        text,
    )
    text = re.sub(
        rf"\[\n((?:[ \t]*{JSON_STRING},?\n)+)[ \t]*\]", lambda match: "[" + ", ".join(re.findall(JSON_STRING, match.group(1))) + "]", text
    )

    def compact_ring(match: re.Match[str]) -> str:
        indent = match.group(1)
        points = re.findall(r"\[[^\[\]\n]+\]", match.group(2))
        compact = indent + "[" + ", ".join(points) + "]"
        return compact if len(compact) <= COMPACT_LINE_LIMIT else match.group(0)

    text = re.sub(rf"(?m)^([ \t]*)\[\n((?:\1  \[{JSON_NUMBER}, {JSON_NUMBER}\],?\n)+)\1\]", compact_ring, text)

    def compact_single_ring_polygon(match: re.Match[str]) -> str:
        indent, ring = match.group(1), match.group(2)
        compact = indent + '"polygons": [' + ring + "]"
        return compact if len(compact) <= COMPACT_LINE_LIMIT else match.group(0)

    text = re.sub(r'(?m)^([ \t]*)"polygons": \[\n\1  (\[\[.*\]\])\n\1\]', compact_single_ring_polygon, text)

    return text + "\n"


def strip_identity_skin(path: Path) -> None:
    gltf = json.loads(path.read_text())
    skins = gltf.get("skins", [])
    if not skins or gltf.get("animations"):
        return
    nodes = gltf.get("nodes", [])
    for skin in skins:
        for joint in skin.get("joints", []):
            node = nodes[joint]
            if (
                node.get("translation", [0, 0, 0]) != [0, 0, 0]
                or node.get("rotation", [0, 0, 0, 1]) != [0, 0, 0, 1]
                or node.get("scale", [1, 1, 1]) != [1, 1, 1]
            ):
                return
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
                return
    for node in nodes:
        node.pop("skin", None)
    for mesh in gltf.get("meshes", []):
        for primitive in mesh.get("primitives", []):
            primitive.get("attributes", {}).pop("JOINTS_0", None)
            primitive.get("attributes", {}).pop("WEIGHTS_0", None)
    gltf.pop("skins", None)
    path.write_text(json.dumps(gltf, indent=2) + "\n")


def apply_ground_animation(path: Path, offsets: dict[str, list[float]]) -> None:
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


def convert_one(work: Path, apicula: str, kind: str, key: list, ground_animations: dict) -> tuple[str, Path]:
    """Convert one model/texture pair with apicula and post-process its glTF."""
    model_dir, texture_dir = ("map-models", "map-textures") if kind == "maps" else ("building-models", "building-textures")
    model_id, texture_id = key[0], key[1]
    ground_animation = key[2] if kind == "maps" else None
    suffix = "" if ground_animation is None else f"-anim{ground_animation}"
    output = work / "converted" / f"{kind}-{model_id}-{texture_id}{suffix}"
    output.parent.mkdir(parents=True, exist_ok=True)
    model_path = work / "inputs" / model_dir / f"{model_id:04d}.nsbmd"
    texture_path = work / "inputs" / texture_dir / f"{texture_id:04d}.nsbtx"
    subprocess.run(
        [apicula, "convert", str(model_path), str(texture_path), "-f", "gltf", "-o", str(output)], check=True, stdout=subprocess.DEVNULL
    )
    gltf_files = sorted(output.glob("*.gltf"))
    if len(gltf_files) != 1:
        raise RuntimeError(f"expected one glTF for {kind} {model_id}/{texture_id}, got {gltf_files}")
    strip_identity_skin(gltf_files[0])
    if ground_animation is not None:
        apply_ground_animation(gltf_files[0], ground_animations[str(ground_animation)]["textureOffsets"])
    return ":".join(str(part) for part in key), gltf_files[0]


def convert_assets(work: Path, apicula: str) -> None:
    """Run every apicula conversion concurrently; each is an independent process writing its own directory."""
    scene_path = work / "scene.json"
    scene = json.loads(scene_path.read_text())
    # Extraction records the pack ids per area to avoid reopening ROM containers.
    area_textures = json.loads((work / "area-textures.json").read_text())
    ground_animations = scene["fieldAnimation"]["groundAnimations"]
    jobs = [(kind, key) for kind in ("maps", "buildings") for key in scene["conversions"][kind]]
    converted: dict[str, dict[str, str]] = {"maps": {}, "buildings": {}}
    with ThreadPoolExecutor(max_workers=os.cpu_count()) as pool:
        results = pool.map(lambda job: (job[0], convert_one(work, apicula, job[0], job[1], ground_animations)), jobs)
        for kind, (key, path) in results:
            converted[kind][key] = str(path)
    for cell in scene["cells"]:
        textures = area_textures[str(cell["areaDataId"])]
        cell["convertedMap"] = converted["maps"][f"{cell['mapMember']}:{textures['map']}:{cell['groundAnimation']}"]
        for building in cell["buildings"]:
            building["convertedModel"] = converted["buildings"][f"{building['modelId']}:{textures['building']}"]
    scene_path.write_text(json.dumps(scene, indent=2) + "\n")


def render(work: Path, regions_path: Path, max_zoom: int) -> tuple[np.ndarray, int, dict]:
    """Lay out, render and crop the scene, returning the padded composite and unpadded height.

    Pixels the field camera never shows are background, and the image is cropped to the box around the rest. The laid-out
    regions, with their cells and the camera for the manifest, stay in `work`; the map gets only image size and outlines.
    """
    scene = json.loads((work / "scene.json").read_text())
    instances = scene_geometry.scene_instances(scene)
    models = {path: scene_geometry.load_model(path) for path in sorted({instance.model for instance in instances})}
    full = scene_geometry.image_layout(instances, models, scene["matrix"]["width"])
    ground_by_cell = {
        instance.cell: scene_geometry.ground_height(models[instance.model], instance.offset) for instance in instances if instance.is_map
    }
    standing = json.loads((work / "standing-positions.json").read_text())
    targets = view_mask.camera_targets([tuple(position) for position in standing["positions"]], full.y_offset, full.x_offset)
    thresholds = view_mask.depth_thresholds(targets, full.image_width, full.image_height)
    rendered, renderer_identity, visible_box = render_gl.render_composite(
        instances, models, full, (full.image_width, full.image_height), thresholds
    )
    layout = full.cropped(*visible_box)
    # Pad right and bottom to a multiple of 2^maxZoom so every pyramid level stays registered.
    alignment = 1 << max_zoom
    padded = ((layout.image_width + alignment - 1) // alignment * alignment, (layout.image_height + alignment - 1) // alignment * alignment)
    composite = np.empty((padded[1], padded[0], 3), np.uint8)
    composite[:, :] = render_gl.BACKGROUND_SRGB8
    left, top, right, bottom = visible_box
    composite[: layout.image_height, : layout.image_width] = rendered[top:bottom, left:right]
    del rendered
    regions = json.loads((work / "regions.json").read_text())
    scene_geometry.apply_layout(regions, layout, ground_by_cell)
    regions["camera"]["viewMask"] = view_mask.metadata(full, visible_box, targets, standing["unreachablePlatelessTiles"])
    regions["image"].update({"width": padded[0], "height": padded[1]})
    (work / "regions.json").write_text(json.dumps(regions, indent=2) + "\n")
    outlines = [{"areaId": region["areaId"], "polygons": region["polygons"]} for region in regions["regions"]]
    regions_path.write_text(pretty_json({"image": regions["image"], "regions": outlines}))
    return composite, layout.image_height, renderer_identity


# Composite and pyramid levels for forked workers: set before the pool forks, read-only afterwards,
# so workers share the pages instead of receiving pickled copies.
@dataclass(frozen=True)
class _SharedImages:
    composite: np.ndarray
    image_height: int
    levels: dict[int, Image.Image]


_SHARED: list[_SharedImages] = []


def _encode_column(job: tuple[int, int, Path]) -> int:
    """Write one zoom level's tile column x as WebP files; returns the tile count."""
    zoom, x, output = job
    level = _SHARED[0].levels[zoom]
    # Preserve sharp native pixels; reduced levels favor compact overview downloads.
    lossless = zoom == max(_SHARED[0].levels)
    width, height = level.size
    tile_count = 0
    column = output / "tiles" / str(zoom) / str(x)
    column.mkdir(parents=True, exist_ok=True)
    for y in range((height + TILE_SIZE - 1) // TILE_SIZE):
        tile = Image.new("RGB", (TILE_SIZE, TILE_SIZE), BACKGROUND)
        tile.paste(level.crop((x * TILE_SIZE, y * TILE_SIZE, min((x + 1) * TILE_SIZE, width), min((y + 1) * TILE_SIZE, height))), (0, 0))
        tile.save(column / f"{y}.webp", "WEBP", quality=TILE_QUALITY, lossless=lossless, method=TILE_METHOD)
        tile_count += 1
    return tile_count


def _write_overview() -> Path:
    """Review thumbnail of the unpadded render."""
    REVIEW_DIRECTORY.mkdir(parents=True, exist_ok=True)
    shared = _SHARED[0]
    overview = Image.fromarray(shared.composite[: shared.image_height])
    overview.thumbnail((1800, 1800), Image.Resampling.LANCZOS)
    path = REVIEW_DIRECTORY / "overworld-overview.png"
    overview.save(path)
    return path


def _write_regions_overlay(regions_path: Path) -> Path:
    """Full-size review render with every region outline and area id drawn on it."""
    REVIEW_DIRECTORY.mkdir(parents=True, exist_ok=True)
    shared = _SHARED[0]
    overlay = Image.fromarray(shared.composite[: shared.image_height]).copy()
    region_data = json.loads(regions_path.read_text())
    draw = ImageDraw.Draw(overlay)
    font = ImageFont.load_default()
    for region in region_data["regions"]:
        for ring in region["polygons"]:
            points = [(round(x), round(y)) for x, y in ring]
            draw.line([*points, points[0]], fill=(255, 64, 64), width=2)
        # Every region has at least one cell, so it has a first ring with a first corner.
        x, y = region["polygons"][0][0]
        label = str(region["areaId"])
        draw.text((round(x) + 3, round(y) + 3), label, fill=(255, 255, 0), font=font, stroke_width=1, stroke_fill=(0, 0, 0))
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

    def downscale(zoom: int) -> tuple[int, Image.Image]:
        scale = 1 << (max_zoom - zoom)
        return zoom, image if scale == 1 else image.resize(
            ((width + scale - 1) // scale, (height + scale - 1) // scale), Image.Resampling.BOX
        )

    with ThreadPoolExecutor(max_workers=max_zoom + 1) as threads:
        levels = dict(threads.map(downscale, range(max_zoom + 1)))
    _SHARED.append(_SharedImages(composite, image_height, levels))
    jobs = [(zoom, x, output) for zoom in range(max_zoom, -1, -1) for x in range((levels[zoom].size[0] + TILE_SIZE - 1) // TILE_SIZE)]
    try:
        # multiprocessing.Pool forks every worker before starting its own threads.
        with multiprocessing.get_context("fork").Pool(ENCODE_WORKERS) as pool:
            overlay = pool.apply_async(_write_regions_overlay, (regions_path,))
            overview = pool.apply_async(_write_overview)
            tile_count = sum(pool.imap_unordered(_encode_column, jobs))
            return tile_count, overview.get(), overlay.get()
    finally:
        _SHARED.clear()


def python_dependencies() -> list[str]:
    return tomllib.loads((TOOL_DIR / "pyproject.toml").read_text())["project"]["dependencies"]


def write_manifest(output: Path, regions: Path, work: Path, renderer_identity: dict) -> tuple[int, int]:
    """Record the build's provenance and one digest over every published file; returns (file count, bytes)."""
    published = {
        path.relative_to(ROOT).as_posix(): path.read_bytes()
        for path in [*output.rglob("*"), regions]
        if path.is_file() and path.name != "manifest.json"
    }
    listing = "".join(f"{hashlib.sha256(published[path]).hexdigest()}  {path}\n" for path in sorted(published))
    laid_out = json.loads((work / "regions.json").read_text())
    archive_hash = hashlib.sha256((work / "archive-parity.txt").read_bytes()).hexdigest()
    field_animation = json.loads((work / "scene.json").read_text())["fieldAnimation"]
    manifest = {
        "generator": {
            "name": "sgss-overworld-map",
            "apicula": APICULA_COMMIT,
            "renderer": renderer_identity,
            "pythonDependencies": python_dependencies(),
            "tileEncoding": {
                "format": "WebP",
                "quality": TILE_QUALITY,
                "lossless": False,
                "losslessNativeZoom": laid_out["image"]["maxNativeZoom"],
                "method": TILE_METHOD,
            },
        },
        "roms": laid_out["source"]["roms"],
        "archiveParity": f"byte-identical across hacks; archive parity digest {archive_hash}",
        "matrix": laid_out["source"]["matrix"],
        "zoneTable": laid_out["source"]["zoneTable"],
        "camera": laid_out["camera"],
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
        "files": {
            "count": len(published),
            "sha256": hashlib.sha256(listing.encode()).hexdigest(),
            "method": "SHA-256 of the sha256sum lines of every published file, sorted by repository path",
        },
    }
    (output / "manifest.json").write_text(pretty_json(manifest))
    return len(published), sum(map(len, published.values()))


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
    started = stage_started = time.monotonic()

    def end_stage(name: str) -> None:
        nonlocal stage_started
        now = time.monotonic()
        stages.append((name, now - stage_started))
        stage_started = now

    for directory in (work, output):
        if directory.exists():
            shutil.rmtree(directory)
        directory.mkdir(parents=True)
    extract.run_extraction(args.sacred_gold, args.storm_silver, work, args.max_zoom)
    end_stage("extract")
    convert_assets(work, args.apicula)
    end_stage("convert")
    composite, image_height, renderer_identity = render(work, regions, args.max_zoom)
    end_stage("render")
    tile_count, overview_path, overlay_path = publish_images(composite, image_height, output, regions, args.max_zoom)
    end_stage("tiles and review images")
    file_count, total_bytes = write_manifest(output, regions, work, renderer_identity)
    end_stage("manifest")
    print(f"Tiles: {tile_count}; committed assets: {file_count} files, {total_bytes} bytes")
    print(
        "Stage seconds: "
        + "; ".join(f"{name} {seconds:.1f}" for name, seconds in stages)
        + f"; total build seconds: {time.monotonic() - started:.1f}"
    )
    print(f"Visual review: {overview_path} ; {overlay_path}")


if __name__ == "__main__":
    main()
