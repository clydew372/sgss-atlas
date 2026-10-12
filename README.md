# SGSS Atlas

SGSS Atlas is a browser viewer for Pokémon Sacred Gold and Storm Silver area
and wild-encounter data. Select a location from the Area selector or overworld
map to inspect the two published datasets together. Choose Morning, Day, or
Night (initially Day), or Compare all times to see the full period comparison.

## Start here

* [Run locally and import data](docs/knowledge/workflow/local-development.md) —
  prerequisites, startup, Vite, environment variables, publication, and troubleshooting.
* [Explore the knowledge bundle](docs/knowledge/index.md) —
  task-oriented routes to requirements, models, architecture, and decisions.
* [Check a change](docs/knowledge/workflow/definition-of-done.md) —
  completion evidence; [AGENTS.md](AGENTS.md) owns the verification command matrix.
* [Rebuild overworld assets](docs/knowledge/workflow/overworld-map-assets.md) —
  offline tools, ROM inputs, and asset validation.
* [Maintain encounter-table presentation assets](docs/knowledge/workflow/location-table-presentation-assets.md) —
  pinned format catalogs, canonical icons, and offline checks.
* [Maintain these docs](docs/knowledge/workflow/okf-policy.md) —
  concept ownership, progressive discovery, source attribution, and validation limits.

## Ownership and limits

The sibling `../sgss-data` project owns ROM-to-dataset extraction, schema, and
attestation. Atlas validates complete producer documents, then stores and serves
an area/encounter and canonical-location projection. Its Cargo build requires
that sibling checkout. Normal startup and import do not read ROM images; only
the offline overworld-map builder does.

[Product scope](docs/knowledge/system-concept.md) distinguishes the shipped
viewer from non-goals. [Dataset Ingestion and Area Serving](docs/knowledge/architecture/dataset-ingestion-and-area-serving.md)
documents publication, historical access, and provenance limits: schema
conformance does not prove every derived value's source semantics.

Course project for CSCE 3420, Internet Programming. ROM images and raw ROM
artwork are not redistributed. Rendered map assets and separately downloaded
Bulbagarden icons have provenance/checksum manifests; see the linked asset
and presentation concepts for their source boundaries.
