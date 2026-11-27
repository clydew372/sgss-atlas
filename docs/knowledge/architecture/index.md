# Architecture

Implementation contracts. Every Architecture concept has a `Testability`
section saying how tests control inputs, observe outputs, reset state and
substitute dependencies.

* [Dataset Ingestion and Area Serving](dataset-ingestion-and-area-serving.md) - The producer boundary, PostgreSQL publication, HTTP contract, data ownership and the optimizations the design keeps or gives up.
* [Location Table Formatting](location-table-formatting.md) - How the browser lays out location encounter tables from scoped producer facts, with one uniform table style.
* [Overworld Map](overworld-map.md) - Offline ROM-derived map assets joined to the served location index and browser Area selection.
* [Performance Budget](performance-budget.md) - The metric, threshold, measurement command and recorded evidence for each hot path.
