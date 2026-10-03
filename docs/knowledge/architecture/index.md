# Architecture

These concepts explain system ownership and the constraints on data publication,
HTTP behavior, testability, and measured performance. For the current product
boundary, start with [Dataset Ingestion and Area Serving](dataset-ingestion-and-area-serving.md).

# Foundations

* [Data Classification](data-classification.md) - datum ownership, sharing class, accessors, and lifetime.
* [Testability Provisions](testability-provisions.md) - controllability, observability, reset, and seam obligations for architecture concepts.
* [Foreclosure List](foreclosure-list.md) - optimizations retained or surrendered by the current design, with detection mechanisms.

# Service contracts

* [Interface Information Budget](interface-information-budget.md) - how serving and requesting sides constrain a public interface.
* [Dataset Ingestion and Area Serving](dataset-ingestion-and-area-serving.md) - the producer boundary, transactional publication, and area/encounter HTTP contract.

# Constraints

* [Performance Budget](performance-budget.md) - hot-path metrics, thresholds, measurement status, and enforcement.
