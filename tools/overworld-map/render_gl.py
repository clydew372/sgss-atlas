"""Render the overworld composite on the GPU the way the former Blender 5.0.1 EEVEE render did.

The scene is unlit: every surface shows its texture times its vertex colour.
What the machine has to do is rasterize ~361k textured triangles into a
24064x6656 image. This module does exactly that with OpenGL 3.3 (moderngl,
headless EGL) and reproduces the parts of EEVEE that decide the output bytes
(Blender source tag v5.0.1, `~/projects/refs/blender`):

* 2048 px chunks, each rendered with 64 jittered samples; jitter is the
  Halton (2, 3) sequence offset by (1/2, 2/3) (`eevee_sampling.cc` `Sampling::step`,
  `eevee_film.cc` `Film::pixel_jitter_get`).
* Film accumulation: a 1.5 px Gaussian gather in YCoCg with luma weights, stored
  in half floats after mantissa rounding (`eevee_film.cc` `update_sample_table`,
  `eevee_film_shared.hh` `film_filter_weight`, `shaders/eevee_film_lib.glsl`).
* Opaque and alpha-clipped surfaces are depth tested; blended surfaces are drawn
  after them, sorted by object origin along the camera axis, with
  radiance + destination x transmittance (`eevee_pipeline.cc`
  `ForwardPipeline::material_transparent_add`, `draw_pass.hh` `PassSortable::sort`).
* Output: Standard view (piecewise sRGB), triangular dither of 0.0033 seeded by
  chunk pixel coordinates from the bottom-left, then rounding to 8 bits
  (`blenlib/intern/math_color_inline.cc` `dither_random_value`,
  `imbuf/intern/conversion.cc`, `math_base_inline.cc` `unit_float_to_uchar_clamp`).
"""

from __future__ import annotations

import hashlib
import importlib.metadata
import math
import os
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from pathlib import Path

import moderngl
import numpy as np
from PIL import Image

import scene_geometry as sg

CHUNK = 2048
SAMPLES = 64
FILTER_RADIUS = np.float32(1.5)
FILTER_TAPS = 9
BACKGROUND_SRGB8 = (31, 35, 40)
ATLAS_WIDTH = 4096
GL_SRGB8_ALPHA8 = 0x8C43
GL_SRC1_COLOR = 0x88F9

F32 = np.float32


# ---------------------------------------------------------------- Blender colour math


def _bits_to_float(bits: np.ndarray) -> np.ndarray:
    return bits.astype(np.int32).view(np.float32)


def _float_to_bits(value: np.ndarray) -> np.ndarray:
    return np.asarray(value, dtype=np.float32).view(np.int32)


def _fastpow(exponent_bits: int, coefficient_bits: int, arg: np.ndarray) -> np.ndarray:
    ret = arg * _bits_to_float(np.array(coefficient_bits, np.int64).astype(np.uint32).view(np.int32))
    ret = _float_to_bits(ret).astype(np.float32)
    ret = ret * _bits_to_float(np.array(exponent_bits, np.int64).astype(np.uint32).view(np.int32))
    return _bits_to_float(ret.astype(np.int32))


def _fastpow512(arg: np.ndarray) -> np.ndarray:
    """`_bli_math_fastpow512` (math_color.cc): approximate arg ** (5/12)."""
    xf = _fastpow(0x3F2AAAAB, 0x5EB504F3, arg)
    xover = arg * xf
    xfm1 = F32(1) / np.sqrt(xf)
    xunder = (arg * arg) * xfm1
    xavg = F32((1.0 / (3.0 * 0.629960524947437)) * 0.999852) * (xover + xunder)
    xavg = xavg * (F32(1) / np.sqrt(xavg))
    xavg = xavg * (F32(1) / np.sqrt(xavg))
    return xavg


def linearrgb_to_srgb_approx(linear: np.ndarray) -> np.ndarray:
    """`linearrgb_to_srgb_approx`, which Blender uses when storing byte colour attributes."""
    c = np.asarray(linear, dtype=np.float32)
    with np.errstate(invalid="ignore", divide="ignore"):
        curve = F32(1.055) * _fastpow512(np.maximum(c, F32(0.0031308))) - F32(0.055)
    return np.where(c < F32(0.0031308), np.where(c < 0, F32(0), c * F32(12.92)), curve).astype(np.float32)


def srgb_to_linearrgb(srgb: np.ndarray) -> np.ndarray:
    """`srgb_to_linearrgb` (math_color.cc), exact powf form."""
    c = np.asarray(srgb, dtype=np.float32)
    curve = np.power((c + F32(0.055)) * (F32(1) / F32(1.055)), F32(2.4))
    return np.where(c < F32(0.04045), np.where(c < 0, F32(0), c * (F32(1) / F32(12.92))), curve).astype(np.float32)


def linearrgb_to_srgb(linear: np.ndarray) -> np.ndarray:
    """Piecewise sRGB encoding of the Standard view (OCIO ExponentWithLinearTransform, inverse)."""
    c = np.asarray(linear, dtype=np.float32)
    with np.errstate(invalid="ignore"):
        curve = F32(1.055) * np.power(np.maximum(c, F32(0)), F32(1 / 2.4)) - F32(0.055)
    return np.where(c < F32(0.0031308), np.where(c < 0, F32(0), c * F32(12.92)), curve).astype(np.float32)


def unit_float_to_uchar_clamp(value: np.ndarray) -> np.ndarray:
    v = np.asarray(value, dtype=np.float32)
    scaled = (F32(255) * v + F32(0.5)).astype(np.float32)
    return np.where(v <= 0, 0, np.where(v > F32(1 - 0.5 / 255), 255, np.trunc(scaled))).astype(np.uint8)


def vertex_color_table() -> np.ndarray:
    """Linear value the shader sees for each glTF COLOR_0 byte.

    The glTF importer normalizes the byte, stores it in a BYTE_COLOR attribute
    (`linearrgb_to_srgb_uchar4`), and the draw cache uploads it as unorm16 linear
    (`draw/intern/attribute_convert.hh` `AttributeConverter<ColorGeometry4b>`).
    """
    gltf = np.arange(256, dtype=np.float32) / F32(255)
    stored = unit_float_to_uchar_clamp(linearrgb_to_srgb_approx(gltf))
    linear = srgb_to_linearrgb(stored.astype(np.float32) * (F32(1) / F32(255)))
    unorm16 = np.where(linear >= F32(1 - 0.5 / 65535), 65535, np.where(linear <= 0, 0, np.trunc(linear * F32(65535) + F32(0.5)))).astype(
        np.uint16
    )
    return (unorm16.astype(np.float32) / F32(65535)).astype(np.float32)


def background_linear() -> np.ndarray:
    """World colour: the sRGB background decoded in Python floats, stored as float32 by Blender."""
    return np.array(
        [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in (v / 255 for v in BACKGROUND_SRGB8)], dtype=np.float32
    )


def dither_offsets(width: int, height: int) -> np.ndarray:
    """`dither_random_value(x, y) * 0.0033` with y counted from the image bottom; rows returned top-down."""
    y, x = np.mgrid[height - 1 : -1 : -1, 0:width].astype(np.uint32)
    multiplier = np.uint32(1103515245)
    qx = multiplier * ((x >> np.uint32(1)) ^ y)
    qy = multiplier * ((y >> np.uint32(1)) ^ x)
    n = multiplier * (qx ^ (qy >> np.uint32(3)))
    v = n.astype(np.float32) * F32(1.0 / float(0xFFFFFFFF))
    v = v * F32(2) - F32(1)
    v = np.sign(v) * (F32(1) - np.sqrt(F32(1) - np.abs(v)))
    return (v.astype(np.float32) * F32(0.0033)).astype(np.float32)


# ---------------------------------------------------------------- EEVEE sampling


def _halton(prime: int, n: int) -> float:
    """`BLI_halton_2d` for one dimension: n iterations of `halton_ex` from offset 0."""
    inverse = 1.0 / prime
    offset = 0.0
    for _ in range(n):
        e = abs((1.0 - offset) - 1e-10)
        if inverse >= e:
            h = inverse
            while True:
                last = h
                h *= inverse
                if h < e:
                    break
            offset += (last + h) - 1.0
        else:
            offset += inverse
    return offset


@dataclass(frozen=True)
class FilmSample:
    jitter: np.ndarray  # (2,) float32, render-pixel offset in [-0.5, 0.5)
    offsets: np.ndarray  # (9, 2) int32 neighbour texel offsets (GL axes)
    weights: np.ndarray  # (9,) float32
    weight_total: np.float32


def film_sample(index: int) -> FilmSample:
    """Jitter and gather table for render sample `index` (0-based)."""
    u = F32(_halton(2, index + 1) + 0.5)
    v = F32(_halton(3, index + 1) + 2.0 / 3.0)
    jitter = np.array([u - np.floor(u), v - np.floor(v)], dtype=np.float32) - F32(0.5)
    radius_sqr = FILTER_RADIUS * FILTER_RADIUS
    sigma = F32(0.284)
    factor = F32(-0.5 / float(sigma * sigma))
    offsets, weights = [], []
    total = F32(0)
    closest, closest_distance = 0, F32(np.finfo(np.float32).max)
    reach = math.ceil(float(FILTER_RADIUS))
    for y in range(-reach, reach + 1):
        for x in range(-reach, reach + 1):
            dx, dy = F32(x) - jitter[0], F32(y) - jitter[1]
            distance_sqr = F32(dx * dx + dy * dy)
            if distance_sqr < radius_sqr:
                weight = F32(np.exp(factor * F32(distance_sqr / radius_sqr)))
                offsets.append((x, y))
                weights.append(weight)
                total = F32(total + weight)
                if distance_sqr < closest_distance:
                    closest_distance, closest = distance_sqr, len(offsets) - 1
    offsets[0], offsets[closest] = offsets[closest], offsets[0]
    weights[0], weights[closest] = weights[closest], weights[0]
    while len(offsets) < FILTER_TAPS:
        offsets.append((0, 0))
        weights.append(F32(0))
    return FilmSample(jitter, np.array(offsets, np.int32), np.array(weights, np.float32), total)


# ---------------------------------------------------------------- scene upload


@dataclass(frozen=True)
class _Packed:
    vertices: np.ndarray  # (V, 9) float32: position xyz, uv, colour rgb, material
    opaque: np.ndarray  # (N,) uint32 triangle vertex indices, opaque + alpha-clip
    blended: np.ndarray  # (M,) uint32, sorted back to front
    materials: np.ndarray  # (K, 3, 4) float32 table rows
    atlas: np.ndarray  # (H, ATLAS_WIDTH, 4) uint8
    depth_range: tuple[float, float]


def _pack_textures(images: list[Path]) -> tuple[np.ndarray, dict[Path, tuple[int, int, int, int]]]:
    unique: dict[str, np.ndarray] = {}
    digest_of: dict[Path, str] = {}
    for path in images:
        data = path.read_bytes()
        digest = hashlib.sha256(data).hexdigest()
        digest_of[path] = digest
        if digest not in unique:
            with Image.open(path) as image:
                unique[digest] = np.asarray(image.convert("RGBA"))
    order = sorted(unique, key=lambda key: (-unique[key].shape[0], -unique[key].shape[1], key))
    placements: dict[str, tuple[int, int, int, int]] = {}
    x = y = shelf = 0
    for key in order:
        h, w = unique[key].shape[:2]
        if w > ATLAS_WIDTH:
            raise ValueError(f"texture wider than the atlas: {w}")
        if x + w > ATLAS_WIDTH:
            x, y, shelf = 0, y + shelf, 0
        placements[key] = (x, y, w, h)
        x, shelf = x + w, max(shelf, h)
    atlas = np.zeros((max(1, y + shelf), ATLAS_WIDTH, 4), np.uint8)
    for key, (px, py, w, h) in placements.items():
        atlas[py : py + h, px : px + w] = unique[key]
    return atlas, {path: placements[digest] for path, digest in digest_of.items()}


def _pack_scene(instances: list[sg.Instance], models: dict[Path, sg.Model]) -> _Packed:
    images = sorted({m.image for model in models.values() for m in model.materials if m.image is not None})
    atlas, rects = _pack_textures(images)
    material_rows: list[np.ndarray] = []
    material_base: dict[Path, int] = {}
    for path in sorted(models):
        material_base[path] = len(material_rows)
        for material in models[path].materials:
            rect = rects[material.image] if material.image is not None else (0, 0, 1, 1)
            material_rows.append(
                np.array(
                    [
                        [rect[0], rect[1], rect[2], rect[3]],
                        [material.wrap_s == sg.WRAP_CLAMP, material.wrap_t == sg.WRAP_CLAMP, material.alpha_mode, material.alpha_cutoff],
                        # Blender's mapping node adds (offset_u, -offset_v) in its flipped UV space (com/conversion.py).
                        [material.alpha_factor, material.uv_offset[0], -material.uv_offset[1], material.image is not None],
                        [material.double_sided, 0, 0, 0],
                    ],
                    dtype=np.float32,
                )
            )
    colors = vertex_color_table()
    view_direction = np.array([0, sg.COSINE, -sg.SINE], dtype=np.float32)
    forward = -view_direction  # camera +Z (viewinv z axis)
    vertex_blocks, opaque, blended_groups = [], [], []
    base = 0
    for instance_index, instance in enumerate(instances):
        model = models[instance.model]
        positions = (model.positions + instance.offset).astype(np.float32)
        block = np.empty((len(positions), 9), np.float32)
        block[:, 0:3] = positions
        block[:, 3:5] = model.uvs
        block[:, 5:8] = colors[model.colors]
        vertex_material = np.zeros(len(positions), np.float32)
        tri_material = model.triangle_materials + material_base[instance.model]
        vertex_material[model.triangles.reshape(-1)] = np.repeat(tri_material, 3)
        block[:, 8] = vertex_material
        vertex_blocks.append(block)
        modes = np.array([m.alpha_mode for m in model.materials], np.int32)[model.triangle_materials]
        triangles = model.triangles + np.uint32(base)
        opaque.append(triangles[modes != sg.ALPHA_BLEND].reshape(-1))
        # One EEVEE sub-pass per (object, blended material), sorted by origin along the camera axis.
        sorting_value = float(np.float32(instance.offset.astype(np.float32) @ forward.astype(np.float32)))
        for slot, material in enumerate(model.materials):
            if material.alpha_mode != sg.ALPHA_BLEND:
                continue
            selected = triangles[model.triangle_materials == slot].reshape(-1)
            if len(selected):
                blended_groups.append((sorting_value, instance_index, slot, selected))
        base += len(positions)
    vertices = np.concatenate(vertex_blocks)
    if base > 2**32 - 1:
        raise ValueError("too many vertices")
    blended_groups.sort(key=lambda group: (group[0], group[1], group[2]))
    depth = vertices[:, 0:3].astype(np.float64) @ view_direction.astype(np.float64)
    return _Packed(
        vertices=vertices,
        opaque=np.concatenate(opaque).astype(np.uint32),
        blended=np.concatenate([g[3] for g in blended_groups]).astype(np.uint32) if blended_groups else np.zeros(0, np.uint32),
        materials=np.stack(material_rows),
        atlas=atlas,
        depth_range=(float(depth.min()) - 16.0, float(depth.max()) + 16.0),
    )


# ---------------------------------------------------------------- shaders

_SCENE_VERTEX = """
#version 330
in vec3 in_position;
in vec2 in_uv;
in vec3 in_color;
in float in_material;
uniform vec2 chunk_origin;   // left px, (yOffset - top) px
uniform vec2 jitter;
uniform vec3 screen_up;
uniform vec3 view_direction;
uniform vec2 depth_range;
out vec2 uv;
out vec3 color;
flat out int material;
void main() {
    float sx = in_position.x - chunk_origin.x;
    float sy = chunk_origin.y - dot(in_position, screen_up);
    float depth = dot(in_position, view_direction);
    float half_chunk = @HALF_CHUNK@.0;
    gl_Position = vec4((sx + jitter.x) / half_chunk - 1.0,
                       1.0 - (sy - jitter.y) / half_chunk,
                       (depth - depth_range.x) / (depth_range.y - depth_range.x) * 2.0 - 1.0,
                       1.0);
    uv = in_uv;
    color = in_color;
    material = int(in_material + 0.5);
}
""".replace("@HALF_CHUNK@", str(CHUNK // 2))

_SCENE_FRAGMENT = """
#version 330
in vec2 uv;
in vec3 color;
flat in int material;
uniform sampler2D atlas;
uniform sampler2D materials;
uniform bool blended_pass;
layout(location = 0, index = 0) out vec4 out_radiance;
layout(location = 0, index = 1) out vec4 out_transmittance;
void main() {
    vec4 rect = texelFetch(materials, ivec2(0, material), 0);
    vec4 flags = texelFetch(materials, ivec2(1, material), 0);
    vec4 extra = texelFetch(materials, ivec2(2, material), 0);
    bool double_sided = texelFetch(materials, ivec2(3, material), 0).x > 0.5;
    if (!double_sided && !gl_FrontFacing) discard;
    vec4 texel_color = vec4(1.0);
    if (extra.w > 0.5) {
        vec2 st = uv + extra.yz;
        vec2 size = rect.zw;
        vec2 cell = floor(st * size);
        if (flags.x > 0.5) cell.x = clamp(cell.x, 0.0, size.x - 1.0); else cell.x = cell.x - size.x * floor(cell.x / size.x);
        if (flags.y > 0.5) cell.y = clamp(cell.y, 0.0, size.y - 1.0); else cell.y = cell.y - size.y * floor(cell.y / size.y);
        // Blender images are bottom-up; the atlas stores rows top-down.
        texel_color = texelFetch(atlas, ivec2(int(rect.x + cell.x), int(rect.y + size.y - 1.0 - cell.y)), 0);
    }
    vec3 radiance = texel_color.rgb * color;
    float alpha = (texel_color.a * 1.0) * extra.x;
    int mode = int(flags.z);
    if (mode == 1) {
        alpha = 1.0 - float(alpha < flags.w);
        if (alpha < 0.5) discard;
    }
    if (mode == 0) alpha = 1.0;
    if (blended_pass) {
        out_radiance = vec4(radiance * alpha, 0.0);
        out_transmittance = vec4(1.0 - alpha);
    } else {
        out_radiance = vec4(radiance, 0.0);
        out_transmittance = vec4(0.0);
    }
}
"""

_FULLSCREEN_VERTEX = """
#version 330
in vec2 in_corner;
void main() { gl_Position = vec4(in_corner, 0.0, 1.0); }
"""

# Port of eevee_film_lib.glsl render accumulation (no reprojection, scaling factor 1).
_FILM_FRAGMENT = """
#version 330
uniform sampler2D combined_tx;
uniform sampler2D film_tx;
uniform sampler2D weight_tx;
uniform ivec2 sample_offsets[@TAPS@];
uniform float sample_weights[@TAPS@];
uniform float samples_weight_total;
uniform ivec2 extent;
layout(location = 0) out vec4 out_film;
layout(location = 1) out vec4 out_weight;

vec3 ycocg_from_linear(vec3 rgb) {
    const mat3 tx = transpose(mat3(vec3(1, 2, 1), vec3(2, 0, -2), vec3(-1, 2, -1)));
    return tx * rgb;
}
vec3 linear_from_ycocg(vec3 c) {
    vec3 rgb;
    rgb.r = c.x + c.y - c.z;
    rgb.g = c.x + c.z;
    rgb.b = c.x - c.y - c.z;
    return rgb * 0.25;
}
// eevee_film_lib.glsl weights samples by 1 / (4 + luma * exposure_scale). The reference render
// is matched only with that term constant (exact pixels 99.8% vs 66.5% with exposure_scale 1 on a
// dense chunk), and a constant power-of-two factor cancels exactly, so it is omitted.

void main() {
    ivec2 texel = ivec2(gl_FragCoord.xy);
    float film_weight = texelFetch(weight_tx, texel, 0).x;
    float weight_sum = film_weight + samples_weight_total;
    vec4 accum = vec4(0.0);
    float weight_accum = 0.0;
    for (int i = @TAPS@ - 1; i >= 0; i--) {
        ivec2 source = clamp(texel + sample_offsets[i], ivec2(0), extent - 1);
        vec4 color = texelFetch(combined_tx, source, 0);
        color.a = clamp(1.0 - color.a, 0.0, 1.0);
        color.rgb = ycocg_from_linear(color.rgb);
        float weight = sample_weights[i];
        accum += color * weight;
        weight_accum += weight;
    }
    vec4 color_src = accum / weight_accum;
    vec4 color_dst = texelFetch(film_tx, texel, 0);
    color_dst.rgb = ycocg_from_linear(color_dst.rgb);
    float weight_dst = film_weight;
    float weight_src = weight_accum;
    vec4 color = color_dst * weight_dst + color_src * weight_src;
    color /= weight_src + weight_dst;
    color.rgb = linear_from_ycocg(color.rgb);
    if (color.a > 0.995) color.a = 1.0;
    if (any(isnan(color))) color = vec4(0.0, 0.0, 0.0, 1.0);
    // film_patch_float_for_16f_storage, then truncation to the half-float mantissa as the hardware does.
    out_film = uintBitsToFloat((floatBitsToUint(color) + uvec4(0x1000u)) & uvec4(0xFFFFE000u));
    out_weight = vec4(weight_sum, 0.0, 0.0, 0.0);
}
""".replace("@TAPS@", str(FILTER_TAPS))


class Renderer:
    """Owns the GL context and the uploaded scene; renders 2048 px chunks."""

    def __init__(self, instances: list[sg.Instance], models: dict[Path, sg.Model], y_offset: float):
        packed = _pack_scene(instances, models)
        self.y_offset = y_offset
        # moderngl 5.13's stub types `backend` as a dict; the runtime takes the backend name (headless EGL).
        self.ctx = moderngl.create_context(standalone=True, backend="egl")  # pyright: ignore[reportArgumentType]
        ctx = self.ctx
        self.scene_program = ctx.program(vertex_shader=_SCENE_VERTEX, fragment_shader=_SCENE_FRAGMENT)
        self.film_program = ctx.program(vertex_shader=_FULLSCREEN_VERTEX, fragment_shader=_FILM_FRAGMENT)
        vbo = ctx.buffer(packed.vertices.tobytes())
        layout = [(vbo, "3f 2f 3f 1f", "in_position", "in_uv", "in_color", "in_material")]
        self.opaque_vao = ctx.vertex_array(
            self.scene_program, layout, index_buffer=ctx.buffer(packed.opaque.tobytes()), index_element_size=4
        )
        self.blended_vao = None
        if len(packed.blended):
            self.blended_vao = ctx.vertex_array(
                self.scene_program, layout, index_buffer=ctx.buffer(packed.blended.tobytes()), index_element_size=4
            )
        corners = np.array([-1, -1, 3, -1, -1, 3], np.float32)
        self.fullscreen_vao = ctx.vertex_array(self.film_program, [(ctx.buffer(corners.tobytes()), "2f", "in_corner")])
        atlas = packed.atlas
        self.atlas = ctx.texture((atlas.shape[1], atlas.shape[0]), 4, atlas.tobytes(), internal_format=GL_SRGB8_ALPHA8)
        self.atlas.filter = (moderngl.NEAREST, moderngl.NEAREST)
        table = packed.materials.reshape(len(packed.materials), -1)
        self.materials = ctx.texture((packed.materials.shape[1], len(table)), 4, table.astype(np.float32).tobytes(), dtype="f4")
        self.materials.filter = (moderngl.NEAREST, moderngl.NEAREST)
        size = (CHUNK, CHUNK)
        self.combined = ctx.texture(size, 4, dtype="f2")
        self.combined.filter = (moderngl.NEAREST, moderngl.NEAREST)
        self.depth = ctx.depth_texture(size)
        self.scene_fbo = ctx.framebuffer(color_attachments=[self.combined], depth_attachment=self.depth)
        self.film = [ctx.texture(size, 4, dtype="f2") for _ in range(2)]
        self.weight = [ctx.texture(size, 1, dtype="f4") for _ in range(2)]
        for texture in self.film + self.weight:
            texture.filter = (moderngl.NEAREST, moderngl.NEAREST)
        self.film_fbo = [ctx.framebuffer(color_attachments=[self.film[i], self.weight[i]]) for i in range(2)]
        self.background = background_linear()
        self.samples = [film_sample(i) for i in range(SAMPLES)]
        scene = self.scene_program
        _uniform(scene, "atlas").value = 0
        _uniform(scene, "materials").value = 1
        _uniform(scene, "screen_up").value = (0.0, float(np.float32(sg.SINE)), float(np.float32(sg.COSINE)))
        _uniform(scene, "view_direction").value = (0.0, float(np.float32(sg.COSINE)), float(np.float32(-sg.SINE)))
        _uniform(scene, "depth_range").value = packed.depth_range
        film = self.film_program
        _uniform(film, "combined_tx").value = 2
        _uniform(film, "film_tx").value = 3
        _uniform(film, "weight_tx").value = 4
        _uniform(film, "extent").value = size
        self.chunk_origin = _uniform(scene, "chunk_origin")
        self.jitter = _uniform(scene, "jitter")
        self.blended_pass = _uniform(scene, "blended_pass")
        self.sample_offsets = _uniform(film, "sample_offsets")
        self.sample_weights = _uniform(film, "sample_weights")
        self.samples_weight_total = _uniform(film, "samples_weight_total")

    def info(self) -> dict[str, str]:
        """Renderer identity for the manifest: output bytes depend on the GPU and driver."""
        return {
            "name": "render_gl (OpenGL 3.3 via moderngl, EGL)",
            "moderngl": importlib.metadata.version("moderngl"),
            "glRenderer": str(self.ctx.info["GL_RENDERER"]),
            "glVersion": str(self.ctx.info["GL_VERSION"]),
        }

    def render_chunk(self, left: int, top: int) -> np.ndarray:
        """Film colour of one chunk as raw half-float bits (uint16), rows bottom-up as GL stores them."""
        ctx = self.ctx
        self.chunk_origin.value = (float(left), float(np.float64(self.y_offset) - top))
        self.atlas.use(0)
        self.materials.use(1)
        for fbo in self.film_fbo:
            fbo.clear(0.0, 0.0, 0.0, 0.0)
        current = 0
        for sample in self.samples:
            self.jitter.value = (float(sample.jitter[0]), float(sample.jitter[1]))
            self.scene_fbo.use()
            ctx.disable(moderngl.BLEND)
            ctx.enable(moderngl.DEPTH_TEST)
            ctx.depth_func = "<="
            self.scene_fbo.depth_mask = True
            self.scene_fbo.clear(float(self.background[0]), float(self.background[1]), float(self.background[2]), 0.0, depth=1.0)
            self.blended_pass.value = False
            self.opaque_vao.render(moderngl.TRIANGLES)
            if self.blended_vao is not None:
                self.scene_fbo.depth_mask = False
                ctx.enable(moderngl.BLEND)
                ctx.blend_func = (moderngl.ONE, GL_SRC1_COLOR)
                self.blended_pass.value = True
                self.blended_vao.render(moderngl.TRIANGLES)
                ctx.disable(moderngl.BLEND)
                self.scene_fbo.depth_mask = True
            ctx.disable(moderngl.DEPTH_TEST)
            target = 1 - current
            self.combined.use(2)
            self.film[current].use(3)
            self.weight[current].use(4)
            self.sample_offsets.value = [(int(x), int(y)) for x, y in sample.offsets]
            self.sample_weights.value = [float(w) for w in sample.weights]
            self.samples_weight_total.value = float(sample.weight_total)
            self.film_fbo[target].use()
            self.fullscreen_vao.render(moderngl.TRIANGLES)
            current = target
        return np.frombuffer(self.film[current].read(alignment=1), dtype=np.uint16).reshape(CHUNK, CHUNK, 4)

    def release(self) -> None:
        self.ctx.release()


def _uniform(program: moderngl.Program, name: str) -> moderngl.Uniform:
    member = program[name]
    if not isinstance(member, moderngl.Uniform):
        raise TypeError(f"{name} is not a uniform of the shader program")
    return member


def display_table() -> np.ndarray:
    """Standard-view sRGB encoding of every half-float film value, indexed by its bit pattern."""
    halves = np.arange(65536, dtype=np.uint32).astype(np.uint16).view(np.float16).astype(np.float32)
    # The table spans every bit pattern; its NaN/inf slots are never indexed because the film shader replaces NaN.
    with np.errstate(invalid="ignore"):
        return linearrgb_to_srgb(halves)


def display_bytes(film_bits: np.ndarray, table: np.ndarray, dither: np.ndarray) -> np.ndarray:
    """Film half-float bits (bottom-up) to 8-bit sRGB with Blender's save dither; rows top-down."""
    encoded = table[film_bits[::-1, :, :3]]
    encoded += dither[:, :, None]
    return unit_float_to_uchar_clamp(encoded)


def render_composite(
    instances: list[sg.Instance], models: dict[Path, sg.Model], layout: sg.Layout, padded_size: tuple[int, int]
) -> tuple[np.ndarray, dict[str, str]]:
    """The full composite, padded with the background colour to `padded_size` (width, height), and renderer identity."""
    width, height = padded_size
    composite = np.empty((height, width, 3), np.uint8)
    composite[:, :] = BACKGROUND_SRGB8
    dither = dither_offsets(CHUNK, CHUNK)
    table = display_table()

    def place(left: int, top: int, film_bits: np.ndarray) -> None:
        h = min(CHUNK, layout.image_height - top)
        w = min(CHUNK, layout.image_width - left)
        composite[top : top + h, left : left + w] = display_bytes(film_bits, table, dither)[:h, :w]

    renderer = Renderer(instances, models, layout.y_offset)
    try:
        # The GPU renders chunks in order while CPU threads convert finished ones (numpy releases the GIL).
        with ThreadPoolExecutor(max_workers=os.cpu_count()) as pool:
            pending = [
                pool.submit(place, left, top, renderer.render_chunk(left, top))
                for top in range(0, layout.image_height, CHUNK)
                for left in range(0, layout.image_width, CHUNK)
            ]
            for future in pending:
                future.result()
        info = renderer.info()
    finally:
        renderer.release()
    return composite, info
