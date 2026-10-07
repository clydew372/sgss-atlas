# Architecture

The [ingestion and serving architecture](dataset-ingestion-and-area-serving.md)
is the authoritative contract for the shipped area/encounter path. Other
concepts explain ownership, interface design, testability, and measured limits.

# Foundations

* [Data Classification](data-classification.md) - datum ownership, sharing class, accessors, and lifetime.
* [Testability Provisions](testability-provisions.md) - controllability, observability, reset, and seam obligations for architecture concepts.
* [Foreclosure List](foreclosure-list.md) - optimizations retained or surrendered by the current design, with detection mechanisms.

# Service contracts

* [Interface Information Budget](interface-information-budget.md) - how serving and requesting sides constrain a public interface.
* [Dataset Ingestion and Area Serving](dataset-ingestion-and-area-serving.md) - the producer boundary, transactional publication, and area/encounter HTTP contract.

# Presentation

* [Location Table Formatting](location-table-formatting.md) - revision-pinned table palettes, method dividers, floor grouping, and fallbacks; encounter facts remain producer data.
* [Overworld Map](overworld-map.md) - offline render of the matrix-0 overworld into a tile pyramid and region outlines, and the browser map that turns a region into an Area selection.

# Constraints

* [Performance Budget](performance-budget.md) - hot-path metrics, thresholds, measurement status, and enforcement.
