# Architecture

Choose an implementation boundary below. [Requirements](../requirements/) own
observable obligations; [models](../models/) own input partitions and state
transitions; [workflow runbooks](../workflow/) own operational commands.

# Data and API work

* [Dataset Ingestion and Area Serving](dataset-ingestion-and-area-serving.md) - The Atlas boundary to the producer-supported sgss-data schema, PostgreSQL publication, and the explicit area/encounter HTTP contract.
* [Data Classification](data-classification.md) - Ownership, access, and lifetime classes for the data this system moves, decided before any interface is written.
* [Interface Information Budget](interface-information-budget.md) - Minimum-information responses, intent-bearing requests, and the entitlement record for every public HTTP, Rust and frontend interface.
* [Producer provenance limits](producer-provenance-limits.md) - Distinguish dataset conformance from factual source verification and scope historical schema-v4 origin findings.

# Presentation work

* [Location Table Formatting](location-table-formatting.md) - How the browser lays out location encounter tables from scoped producer facts, with one uniform table style.
* [Overworld Map](overworld-map.md) - Offline ROM-derived map assets joined to the served location index and browser Area selection.

# Design review

* [Testability Provisions](testability-provisions.md) - What every architecture concept in this project must state so its parts stay controllable and observable.

# Performance

* [Performance Budget](performance-budget.md) - The metric, threshold, and evidence status for each measured hot path.
* [Foreclosure List](foreclosure-list.md) - What the chosen design gives up, and the mechanism that detects the foreclosure.
