//! Where a value came from.
//!
//! Provenance is part of the value, not a note beside it: a consumer that
//! cannot see a fact's source cannot decide whether to trust it, and the
//! attester cannot detect a value that no source produced. Every record
//! therefore carries one entry per field group, and the attester requires the
//! coverage to be complete.
//!
//! A fallback is a labelled origin, not a silent one. Where extraction has no
//! value for a species, the standard-gen datum is used and says so, so a
//! consumer can tell hack truth from standard truth per value rather than
//! trusting a flag.

use serde::{Deserialize, Serialize};

use crate::scalars::{AreaId, Nullable, Sha256Digest};

/// A shipped document the hack author published.
///
/// The documents are the independent oracle for extraction: the ROM says what
/// the game does, these say what the hack was meant to do, and a disagreement
/// between them is a defect to raise.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum DocumentId {
    /// `Pokemon Locations.pdf`, the wild-encounter oracle.
    PokemonLocations,
    /// `Pokemon Changes.pdf`, the species and move oracle.
    PokemonChanges,
    /// `Evolution Changes.pdf`, the evolution-gate oracle.
    EvolutionChanges,
    /// `Important Item Locations.pdf`, the item oracle.
    ImportantItemLocations,
    /// `Special Event Guide.pdf`, the progression-prerequisite oracle.
    SpecialEventGuide,
    /// `Action Replay Codes.pdf`, which states the hacks' game codes.
    ActionReplayCodes,
}

/// The byte coordinates of a record inside a ROM archive member or binary.
///
/// This is an internal constructor parameter object. The published
/// [`Origin::RomTable`] representation remains a struct variant with the same
/// fields.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct RomSpan<'a> {
    /// Archive path inside the image, such as `a/0/3/7`, or `arm9`.
    pub path: &'a str,
    /// Index of the member inside the archive.
    pub member: u32,
    /// Byte offset of the record inside the member.
    pub offset: u32,
    /// Length in bytes of the record read.
    pub length: u32,
}

impl<'a> RomSpan<'a> {
    /// Build a coordinate span from values already within the published range.
    #[must_use]
    pub const fn new(path: &'a str, member: u32, offset: u32, length: u32) -> Self {
        Self {
            path,
            member,
            offset,
            length,
        }
    }

    /// Build a coordinate span from parser-native slice coordinates.
    ///
    /// Coordinates outside the published range are retained as the explicit
    /// maximum rather than wrapped or silently truncated.
    #[must_use]
    pub fn from_slice_coords(path: &'a str, member: u32, offset: usize, length: usize) -> Self {
        Self {
            path,
            member,
            offset: u32::try_from(offset).unwrap_or(u32::MAX),
            length: u32::try_from(length).unwrap_or(u32::MAX),
        }
    }
}
/// One exact archive-member span in a compound ROM origin.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct RomTableSource {
    /// Archive path inside the ROM, such as `a/0/6/5`.
    #[schemars(length(min = 1))]
    pub path: String,
    /// Index of the member inside the archive.
    pub member: u32,
    /// Byte offset within the member.
    pub offset: u32,
    /// Number of source bytes read.
    #[schemars(range(min = 1))]
    pub length: u32,
}

impl RomTableSource {
    /// This source as a borrowed coordinate span.
    #[must_use]
    pub fn span(&self) -> RomSpan<'_> {
        RomSpan::new(&self.path, self.member, self.offset, self.length)
    }
}

impl From<RomSpan<'_>> for RomTableSource {
    /// Own a coordinate span as a compound-origin member.
    fn from(span: RomSpan<'_>) -> Self {
        Self {
            path: span.path.to_owned(),
            member: span.member,
            offset: span.offset,
            length: span.length,
        }
    }
}

/// One pinned Bulbapedia revision and its geographic article locator.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct WikiArticleSource {
    /// `MediaWiki` page id.
    #[schemars(range(min = 1))]
    pub page_id: u32,
    /// Pinned revision id.
    #[schemars(range(min = 1))]
    pub revision_id: u64,
    /// Geographic section key, or explicit `null` for page-level evidence.
    #[schemars(with = "crate::scalars::NullableSchema<u32>")]
    pub section_id: Nullable<u32>,
    /// Exact source heading path or article locator.
    pub locator: String,
    /// SHA-256 of the source snapshot.
    pub source_sha256: Sha256Digest,
    /// SHA-256 of the readable extraction.
    pub readable_sha256: Sha256Digest,
}

/// One source-tree record that identifies a vanilla map or resource.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct VanillaMapSource {
    /// Source corpus name; the file digest pins the accessed content.
    pub corpus: String,
    /// Relative path within the corpus.
    pub path: String,
    /// SHA-256 of the accessed source file.
    pub sha256: Sha256Digest,
    /// First included source line.
    pub line_start: u32,
    /// Last included source line.
    pub line_end: u32,
    /// Vanilla map/resource symbol on those lines.
    pub resource: String,
    /// Matrix resource symbol selected by the map.
    pub matrix_resource: String,
}
/// A ROM connection that supports a location relation.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct LocationTopologyWitness {
    /// Source area at the connection.
    pub from_area: AreaId,
    /// Destination area at the connection.
    pub to_area: AreaId,
    /// Connection kind decoded from the ROM.
    pub connection_kind: crate::model::AreaConnectionKind,
    /// Exact source spans for the connection record.
    pub sources: Vec<RomTableSource>,
}

/// A witnessed Bulbapedia → vanilla resource → ROM map correspondence.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct LocationMapWitness {
    /// Canonical Bulbapedia page.
    #[schemars(range(min = 1))]
    pub page_id: u32,
    /// Geographic section key, or explicit `null` for page-level mapping.
    #[schemars(with = "crate::scalars::NullableSchema<u32>")]
    pub section_id: Nullable<u32>,
    /// Exact ROM map-header identity.
    pub area: AreaId,
    /// SHA-256 of the exact ROM image whose zone and archive bytes are witnessed.
    pub rom_sha256: Sha256Digest,
    /// Vanilla map resource proved by the source chain.
    pub vanilla_map_resource: String,
    /// Vanilla matrix resource proved by the source chain.
    pub vanilla_matrix_resource: String,
    /// Matrix member stored in this ROM zone header.
    pub matrix_member: u16,
    /// Event member stored in this ROM zone header.
    pub event_member: u16,
    /// Exact ARM9 zone-header span in this ROM.
    pub zone_header: RomTableSource,
    /// Matrix/archive span selected by the header.
    pub matrix_source: RomTableSource,
    /// Event/archive span selected by the header.
    pub event_source: RomTableSource,
    /// Warp or boundary edges independently supporting the relation.
    pub topology_witnesses: Vec<LocationTopologyWitness>,
}

/// One occurrence in the pinned shipped guide.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct GuideBlockSource {
    /// Source document.
    pub document: DocumentId,
    /// Printed PDF page.
    #[schemars(range(min = 1, max = 64))]
    pub page: u16,
    /// One-based parsed block sequence.
    #[schemars(range(min = 1, max = 122))]
    pub sequence: u32,
}

/// Structured evidence for location identity and section membership.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct LocationEvidence {
    /// Pinned article revisions and geographic heading locators.
    pub wiki_sources: Vec<WikiArticleSource>,
    /// Exact vanilla map/resource source rows.
    pub vanilla_sources: Vec<VanillaMapSource>,
    /// Explicit per-zone crosswalk witnesses.
    pub map_witnesses: Vec<LocationMapWitness>,
    /// Exact shipped-guide block, when this evidence supports a guide binding.
    #[schemars(with = "crate::scalars::NullableSchema<GuideBlockSource>")]
    pub guide_block: Nullable<GuideBlockSource>,
    /// Bounded notes explaining the relation or remaining evidence gap.
    pub notes: Vec<String>,
}

/// One field group's origin.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(rename_all = "snake_case", deny_unknown_fields)]
pub enum Origin {
    /// A table inside a game archive.
    RomTable {
        /// Where the record was read from: an archive path inside the ROM's file
        /// system, such as `a/0/3/7`, or `arm9` for the decoded ARM9 binary.
        #[schemars(length(min = 1))]
        path: String,
        /// Index of the member inside the archive.
        member: u32,
        /// Byte offset of the record inside the member.
        offset: u32,
        /// Length in bytes of the record read.
        #[schemars(range(min = 1))]
        length: u32,
    },
    /// A fact derived from several ROM archive-member spans.
    RomTableSet {
        /// Exact source spans supporting the same field group.
        #[schemars(length(min = 1))]
        sources: Vec<RomTableSource>,
    },
    /// Pinned category-membership source.
    WikiCategory {
        /// Exact `MediaWiki` category title.
        title: String,
        /// Revision id of the category page.
        revision_id: u64,
        /// Permanent category revision URL.
        permalink: String,
        /// Digest of the complete deduplicated membership manifest.
        membership_sha256: Sha256Digest,
        /// Number of unique category members.
        page_count: u16,
    },
    /// One article's pinned revision metadata.
    WikiArticle {
        /// `MediaWiki` page id.
        page_id: u32,
        /// `MediaWiki` namespace.
        namespace: u16,
        /// Exact page title.
        canonical_title: String,
        /// Pinned revision id.
        revision_id: u64,
        /// Permanent article revision URL.
        permalink: String,
        /// SHA-256 of the source snapshot.
        source_sha256: Sha256Digest,
        /// SHA-256 of the readable extraction.
        readable_sha256: Sha256Digest,
    },
    /// Pinned source metadata for the shipped guide.
    PinnedGuide {
        /// Which document.
        document: DocumentId,
        /// Exact document title.
        title: String,
        /// Offline reference-cache path.
        source_path: String,
        /// SHA-256 of original PDF bytes.
        source_sha256: Sha256Digest,
        /// Number of source pages.
        page_count: u16,
        /// Parsed guide-block count.
        block_count: u32,
    },
    /// Exact article/resource/ROM witnesses for a location claim.
    LocationEvidence {
        /// Structured, source-hashed crosswalk evidence.
        evidence: LocationEvidence,
    },
    /// A section of a document the hack author shipped.
    ShippedDocument {
        /// Which document.
        document: DocumentId,
        /// Page or heading the value was read from.
        section: String,
    },
    /// The standard game's datum, used where extraction produced none.
    StandardFallback {
        /// Corpus the value came from.
        corpus: String,
        /// Version of that corpus.
        corpus_version: String,
    },
}

/// The origin of one field group of one record.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct FieldOrigin {
    /// Field group this entry explains, named as the record's JSON key.
    pub field: String,
    /// Where the group's values came from.
    pub origin: Origin,
}
impl Origin {
    /// Build a ROM-table origin without exposing its serialized representation
    /// at every extraction callsite.
    #[must_use]
    pub fn rom_table(path: impl Into<String>, member: u32, offset: u32, length: u32) -> Self {
        let path = path.into();
        Self::rom_span(RomSpan::new(&path, member, offset, length))
    }
    /// Build a ROM-table origin from an internal coordinate span.
    #[must_use]
    pub fn rom_span(span: RomSpan<'_>) -> Self {
        Self::RomTable {
            path: span.path.to_owned(),
            member: span.member,
            offset: span.offset,
            length: span.length,
        }
    }
    /// Build one field-group origin from multiple physical spans.
    #[must_use]
    pub fn rom_spans<'a>(spans: impl IntoIterator<Item = RomSpan<'a>>) -> Self {
        Self::RomTableSet {
            sources: spans.into_iter().map(RomTableSource::from).collect(),
        }
    }

    /// The span of a single-table origin; `None` for every other origin.
    #[must_use]
    pub fn rom_table_span(&self) -> Option<RomSpan<'_>> {
        match self {
            Self::RomTable {
                path,
                member,
                offset,
                length,
            } => Some(RomSpan::new(path, *member, *offset, *length)),
            Self::RomTableSet { .. }
            | Self::WikiCategory { .. }
            | Self::WikiArticle { .. }
            | Self::PinnedGuide { .. }
            | Self::LocationEvidence { .. }
            | Self::ShippedDocument { .. }
            | Self::StandardFallback { .. } => None,
        }
    }

    /// The member spans of a compound origin; `None` for every other origin.
    #[must_use]
    pub const fn rom_table_sources(&self) -> Option<&[RomTableSource]> {
        match self {
            Self::RomTableSet { sources } => Some(sources.as_slice()),
            Self::RomTable { .. }
            | Self::WikiCategory { .. }
            | Self::WikiArticle { .. }
            | Self::PinnedGuide { .. }
            | Self::LocationEvidence { .. }
            | Self::ShippedDocument { .. }
            | Self::StandardFallback { .. } => None,
        }
    }

    /// Mutable member spans of a compound origin, for extraction stages that
    /// append evidence.
    pub const fn rom_table_sources_mut(&mut self) -> Option<&mut Vec<RomTableSource>> {
        match self {
            Self::RomTableSet { sources } => Some(sources),
            Self::RomTable { .. }
            | Self::WikiCategory { .. }
            | Self::WikiArticle { .. }
            | Self::PinnedGuide { .. }
            | Self::LocationEvidence { .. }
            | Self::ShippedDocument { .. }
            | Self::StandardFallback { .. } => None,
        }
    }

    /// True for a single-table or compound ROM origin.
    #[must_use]
    pub const fn is_rom(&self) -> bool {
        matches!(self, Self::RomTable { .. } | Self::RomTableSet { .. })
    }
}

impl FieldOrigin {
    /// Record that a field group came from a ROM table span.
    #[must_use]
    pub fn rom_span(field: &str, span: RomSpan<'_>) -> Self {
        Self::new(field, Origin::rom_span(span))
    }

    /// Record that a field group came from a ROM table.
    #[must_use]
    pub fn rom_table(
        field: &str,
        path: impl Into<String>,
        member: u32,
        offset: u32,
        length: u32,
    ) -> Self {
        let path = path.into();
        Self::rom_span(field, RomSpan::new(&path, member, offset, length))
    }
}

impl FieldOrigin {
    /// Record that `field` came from `origin`.
    #[must_use]
    pub fn new(field: &str, origin: Origin) -> Self {
        Self {
            field: field.to_owned(),
            origin,
        }
    }

    /// True when this entry's origin is the standard-data fallback.
    #[must_use]
    pub const fn is_fallback(&self) -> bool {
        matches!(self.origin, Origin::StandardFallback { .. })
    }
}

/// The origin recorded for one field group, if the provenance names it.
#[must_use]
pub fn field_origin<'a>(entries: &'a [FieldOrigin], field: &str) -> Option<&'a Origin> {
    entries
        .iter()
        .find(|entry| entry.field == field)
        .map(|entry| &entry.origin)
}

/// The mutable origin recorded for one field group, if the provenance names it.
pub fn field_origin_mut<'a>(entries: &'a mut [FieldOrigin], field: &str) -> Option<&'a mut Origin> {
    entries
        .iter_mut()
        .find(|entry| entry.field == field)
        .map(|entry| &mut entry.origin)
}

/// Check that a record's provenance states exactly one origin per field group
/// it must explain, and names no group it does not declare.
///
/// Exactly one, not at least one: two entries for the same group would let a
/// record claim both a ROM reading and a standard-data fallback for one value,
/// which is a contradiction rather than extra information.
///
/// # Errors
///
/// Returns [`ConformanceError::ProvenanceGap`] for an uncovered group,
/// [`ConformanceError::ProvenanceField`] for an entry naming a group outside
/// `required`, and [`ConformanceError::Duplicate`] for a repeated group. A typo
/// in a field name lands in the second case, which is why the permitted names
/// are the required ones rather than any string.
pub fn check_coverage(
    record: &str,
    required: &[&'static str],
    entries: &[FieldOrigin],
) -> Result<(), crate::error::ConformanceError> {
    for field in required {
        if !entries.iter().any(|entry| entry.field == *field) {
            return Err(crate::error::ConformanceError::ProvenanceGap {
                record: record.to_owned(),
                field,
            });
        }
    }
    let mut seen: Vec<&str> = Vec::new();
    for entry in entries {
        if !required.contains(&entry.field.as_str()) {
            return Err(crate::error::ConformanceError::ProvenanceField {
                record: record.to_owned(),
                field: entry.field.clone(),
            });
        }
        if let Origin::RomTableSet { sources } = &entry.origin
            && sources.is_empty()
        {
            return Err(crate::error::ConformanceError::EmptyRomTableSet {
                record: record.to_owned(),
                field: entry.field.clone(),
            });
        }
        let empty_span = match &entry.origin {
            Origin::RomTable { path, length, .. } => path.is_empty() || *length == 0,
            Origin::RomTableSet { sources } => sources
                .iter()
                .any(|source| source.path.is_empty() || source.length == 0),
            Origin::WikiCategory { .. }
            | Origin::WikiArticle { .. }
            | Origin::PinnedGuide { .. }
            | Origin::LocationEvidence { .. }
            | Origin::ShippedDocument { .. }
            | Origin::StandardFallback { .. } => false,
        };
        if empty_span {
            return Err(crate::error::ConformanceError::InvalidRomTableSpan {
                record: record.to_owned(),
                field: entry.field.clone(),
            });
        }
        if seen.contains(&entry.field.as_str()) {
            return Err(crate::error::ConformanceError::Duplicate {
                kind: "provenance group",
                key: entry.field.clone(),
            });
        }
        seen.push(entry.field.as_str());
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rom_table_set_round_trips_every_member_span() -> Result<(), Box<dyn std::error::Error>> {
        let origin = Origin::rom_spans([
            RomSpan::new("a/0/6/5", 3, 16, 2048),
            RomSpan::new("a/0/6/5", 7, 16, 2048),
        ]);
        let encoded = serde_json::to_value(&origin)?;
        let decoded: Origin = serde_json::from_value(encoded)?;
        assert_eq!(decoded, origin);
        if let Origin::RomTableSet { sources } = decoded {
            assert_eq!(sources.len(), 2);
            let members = sources
                .iter()
                .map(|source| source.member)
                .collect::<Vec<_>>();
            assert_eq!(members, vec![3, 7]);
        } else {
            return Err("multiple source spans were not represented as a ROM table set".into());
        }
        Ok(())
    }

    #[test]
    fn empty_rom_table_set_cannot_cover_a_field_group() {
        let provenance = [FieldOrigin::new(
            "tiles",
            Origin::RomTableSet {
                sources: Vec::new(),
            },
        )];
        assert_eq!(
            check_coverage("access region", &["tiles"], &provenance)
                .map_err(|error| error.to_string()),
            Err("access region field tiles has an empty composite source set".to_owned())
        );
    }
}
