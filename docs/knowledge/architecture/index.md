# Architecture

These concepts define who owns data, which contracts are exposed, and the
constraints that keep designs observable and within measured budgets.

# Foundations

* [Data Classification](data-classification.md) - datum ownership, sharing class, accessors, and lifetime.
* [Testability Provisions](testability-provisions.md) - controllability, observability, reset, and seam obligations for architecture concepts.
* [Foreclosure List](foreclosure-list.md) - optimizations retained or surrendered by the current design, with detection mechanisms.

# Service contracts

* [Interface Information Budget](interface-information-budget.md) - how serving and requesting sides constrain a public interface.
* [Dataset Ingestion and Area Serving](dataset-ingestion-and-area-serving.md) - the producer boundary, transactional publication, and area/encounter HTTP contract.

# Constraints

* [Performance Budget](performance-budget.md) - hot-path metrics, thresholds, measurement status, and enforcement.
