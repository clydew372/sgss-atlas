# Architecture

Choose an implementation boundary below. [Requirements](../requirements/) own
observable obligations; [models](../models/) own input partitions and state
transitions; [workflow runbooks](../workflow/) own operational commands.

# Data and API work

* [Dataset Ingestion and Area Serving](dataset-ingestion-and-area-serving.md) - the producer-supported schema boundary, PostgreSQL publication, and explicit area/encounter HTTP contract.
* [Data Classification](data-classification.md) - ownership, access, and lifetime classes for the data this system moves.
* [Interface Information Budget](interface-information-budget.md) - entitlement and information constraints for public interfaces.
* [Producer provenance limits](producer-provenance-limits.md) - distinguish conformance from factual verification and scope historical schema-v4 origin findings.

# Presentation work

* [Location Table Formatting](location-table-formatting.md) - how pinned Bulbapedia source structure determines presentation without supplying encounter facts.
* [Overworld Map](overworld-map.md) - offline ROM-derived assets joined to the served location index and browser Area selection.

# Design review

* [Testability Provisions](testability-provisions.md) - inputs, outputs, reset, and seams architecture concepts must explain; the validator checks heading presence only.
* [Foreclosure List](foreclosure-list.md) - optimizations preserved or surrendered by the design, and the mechanisms that detect those choices.

* [Performance Budget](performance-budget.md) - metrics, thresholds, and evidence status for each measured hot path; synthetic benchmarks are not production guarantees.
