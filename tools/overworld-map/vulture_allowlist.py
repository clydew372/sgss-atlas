"""Names vulture cannot see being used: moderngl applies these attribute assignments as GL state."""

from moderngl import Context, Framebuffer, Texture

Texture.filter
Context.depth_func
Context.blend_func
Framebuffer.depth_mask
