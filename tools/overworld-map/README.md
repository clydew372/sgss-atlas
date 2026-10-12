# SGSS overworld map builder

This offline pipeline regenerates the committed overworld tile pyramid and region geometry from local Sacred Gold and Storm Silver ROMs. It is not part of application startup or dataset import.

For prerequisites, the exact rebuild command, destructive output paths, validation, and generated-asset scope, follow the canonical [Overworld Map Asset Maintenance runbook](../../docs/knowledge/workflow/overworld-map-assets.md).

The [Overworld Map architecture concept](../../docs/knowledge/architecture/overworld-map.md) describes the builder/browser boundary, eligibility and projection model, and location-selection behavior. This directory contains the extractor, scene assembler, OpenGL renderer, and unit tests; `scripts/verify.sh` runs the Python checks.
