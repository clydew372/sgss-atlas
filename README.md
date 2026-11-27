# SGSS Atlas

A browser viewer for Pokémon Sacred Gold and Storm Silver wild-encounter data.
Pick a location from the Area selector or the overworld map to compare both
hacks' published encounters by Morning, Day (default), Night or All times.

* [Run locally and import data](docs/knowledge/workflow/local-development.md)
* [Check a change](docs/knowledge/workflow/definition-of-done.md) — completion evidence and verification commands
* [Rebuild map assets or sprites](docs/knowledge/workflow/presentation-assets.md)
* [Knowledge bundle](docs/knowledge/index.md) — requirements, architecture and decisions

The sibling `../sgss-data` project owns ROM extraction, the dataset schema and
attestation, and Atlas's Cargo build needs that checkout. Atlas validates
complete producer documents, then stores and serves an area/encounter
projection ([scope](docs/knowledge/system-concept.md)). Only the offline map
builder reads ROMs.

Course project for CSCE 3420, Internet Programming. ROM images and raw ROM
artwork are not redistributed; rendered map tiles and Bulbagarden sprites carry
provenance and checksum manifests.
