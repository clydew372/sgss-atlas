# Architecture

* [Testability Provisions](testability-provisions.md) - what every architecture concept must state to keep its parts controllable and observable.
* [Data Classification](data-classification.md) - the shared, read-only, and exclusive classes, with owners and accessors.
* [Performance Budget](performance-budget.md) - the metric and threshold per hot-path component.
* [Foreclosure List](foreclosure-list.md) - what the chosen design gives up, and the mechanism that detects it.
* [Interface Information Budget](interface-information-budget.md) - minimum information on the serving side, maximum on the requesting side, applied to a real interface.
* [Dataset Ingestion and Area Serving](dataset-ingestion-and-area-serving.md) - the producer boundary, transactional PostgreSQL publication, and the dataset-scoped area/encounter HTTP contract.
