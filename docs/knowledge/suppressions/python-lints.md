---
type: Suppression Record
title: Python Lint Suppressions
description: Every ruff, basedpyright, and vulture relief in the offline overworld map builder, with the reason it is justified.
tags: [suppression, python, lint]
status: draft
reason: One project-wide ruff rule is off, one file-scoped override serves vulture's allowlist format, and one line-level type suppression carries its reason beside it. No checker is skipped and no rule family is disabled.
generated: { by: oh-my-pi/openai-codex-gpt-6.1-sol, at: 2026-10-12T00:00:00Z }
sources:
  - id: config
    resource: ../../../tools/overworld-map/pyproject.toml
    title: Ruff, basedpyright, and vulture configuration
  - id: renderer
    resource: ../../../tools/overworld-map/render_gl.py
    title: Moderngl context type-stub suppression
  - id: allowlist
    resource: ../../../tools/overworld-map/vulture_allowlist.py
    title: Externally consumed GL-state attributes
  - id: gate
    resource: ../../../scripts/verify.sh
    title: Executable Python verification sequence
---

# Scope

`tools/overworld-map/` is checked by `ruff format`, `ruff check` (rule families
E, F, W, I, B, UP, SIM, RUF, PERF, NPY, PL), `basedpyright` in `standard` mode,
`vulture` at 60% confidence, and its `unittest` suite. The configuration is in
`tools/overworld-map/pyproject.toml`; `scripts/verify.sh` runs all five.

# Rule overrides

| Override | Scope | Reason |
| --- | --- | --- |
| `PLR2004` (magic value comparison) off | Whole tool | ROM and Nitro structures are parsed at fixed byte offsets and sizes; each literal sits beside a comment naming its source structure. Lifting every offset into a constant would separate it from that citation. |
| `B018` (useless expression) off | `vulture_allowlist.py` | vulture's allowlist format is bare attribute expressions. |

# Line-level suppressions

| Location | Suppression | Reason |
| --- | --- | --- |
| `render_gl.py` `Renderer.__init__` | `pyright: ignore[reportArgumentType]` | moderngl 5.13's type stub declares `create_context(backend=...)` as a dict; the runtime takes the backend name. |

`vulture_allowlist.py` lists moderngl attributes (`Texture.filter`,
`Context.depth_func`, `Context.blend_func`, `Framebuffer.depth_mask`) whose
assignments set GL state and therefore look unused to vulture.

# Rules

* A new `noqa` or `pyright: ignore` names its rule and needs a row here.
* A rule turned off in `pyproject.toml` needs a row here and a review.

# Testability

`scripts/verify.sh` fails on any formatter difference, lint finding, type
error, dead-code finding, or failing test in the builder.
