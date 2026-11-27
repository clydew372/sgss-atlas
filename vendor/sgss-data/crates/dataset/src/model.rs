//! The dataset's records: one struct per fact family the schema promises.
//!
//! Field groups are not optional-by-omission. Every key a record declares must
//! be present in the JSON, and a fact that is genuinely absent is an explicit
//! `null`. That is what makes "absent" and "zero" distinguishable downstream,
//! and it is why no struct here carries `#[serde(default)]`: a missing key is a
//! conformance failure, not a value.
//!
//! Nothing here is a judgment. There is no viability, tier, score, ranking,
//! recommended set, count, or ordering guarantee, because a consumer that
//! received one would stop reasoning for itself and the judgment could no
//! longer be re-run under a new rubric.

use serde::{Deserialize, Serialize};

use crate::provenance::{DocumentId, FieldOrigin};
use crate::scalars::{
    AbilityId, AccessAreaId, AccessRegionId, AccuracyPercent, AreaId, BadgeId, BaseExperience,
    BeautyValue, EvolutionSite, FormId, GrowthRate, HeadbuttGroup, HeadbuttSlotIndex,
    HeadbuttTreeCount, HmNumber, ItemId, Level, MachineNumber, MoveId, Nullable, PersonalityTest,
    Power, Pp, Price, PrizeMoney, Quantity, RateBasisPoints, Sex, Sha256Digest, SlotIndex,
    SpeciesId, StatRelation, StatValue, TimeOfDay, TmNumber, TrainerClassId, TrainerId,
    TreeLocation, TypeId,
};

/// The version of the dataset schema a document conforms to.
///
/// Compared before any value is read. The major number is the incompatible
/// one: a consumer that supports major 1 accepts any minor and patch within it,
/// and rejects a different major outright rather than skipping fields it does
/// not recognize.
#[derive(
    Debug,
    Clone,
    Copy,
    PartialEq,
    Eq,
    PartialOrd,
    Ord,
    Hash,
    Serialize,
    Deserialize,
    schemars::JsonSchema,
)]
#[serde(try_from = "String", into = "String")]
#[schemars(with = "String")]
pub struct SchemaVersion {
    /// Incompatible changes.
    pub major: u16,
    /// Backward-compatible additions.
    pub minor: u16,
    /// Corrections that change no shape.
    pub patch: u16,
}
impl SchemaVersion {
    /// The version this build of the crate implements.
    ///
    /// Major 5 added badge receipts, major 6 access regions, major 7 encounter
    /// placements, major 8 trainer prizes, major 9 verified location identity,
    /// major 10 Headbutt encounters, and major 11 special-tree locations.
    pub const SUPPORTED: Self = Self {
        major: 11,
        minor: 0,
        patch: 0,
    };

    /// True when a consumer supporting this version can read `other`.
    #[must_use]
    pub const fn accepts(self, other: Self) -> bool {
        self.major == other.major
    }
}

impl std::fmt::Display for SchemaVersion {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(formatter, "{}.{}.{}", self.major, self.minor, self.patch)
    }
}

impl TryFrom<&str> for SchemaVersion {
    type Error = crate::error::ConformanceError;

    fn try_from(value: &str) -> Result<Self, Self::Error> {
        let mut parts = value.split('.');
        let major = read_component(parts.next(), value)?;
        let minor = read_component(parts.next(), value)?;
        let patch = read_component(parts.next(), value)?;
        if parts.next().is_some() {
            return Err(malformed_version(value));
        }
        Ok(Self {
            major,
            minor,
            patch,
        })
    }
}

/// A schema version that does not have the documented shape.
fn malformed_version(value: &str) -> crate::error::ConformanceError {
    crate::error::ConformanceError::Text {
        quantity: "SchemaVersion",
        value: value.to_owned(),
        expected: "three dot-separated numbers, such as 1.0.0",
    }
}

/// Parse one numeric component of a schema version.
fn read_component(part: Option<&str>, whole: &str) -> Result<u16, crate::error::ConformanceError> {
    let text = part.ok_or_else(|| malformed_version(whole))?;
    if text.is_empty() || !text.chars().all(|character| character.is_ascii_digit()) {
        return Err(malformed_version(whole));
    }
    text.parse::<u16>().map_err(|_| malformed_version(whole))
}

impl TryFrom<String> for SchemaVersion {
    type Error = crate::error::ConformanceError;

    fn try_from(value: String) -> Result<Self, Self::Error> {
        Self::try_from(value.as_str())
    }
}

impl From<SchemaVersion> for String {
    fn from(value: SchemaVersion) -> Self {
        value.to_string()
    }
}

/// Which hack a dataset describes.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum Hack {
    /// Sacred Gold, a patch over `HeartGold`.
    SacredGold,
    /// Storm Silver, a patch over `SoulSilver`.
    StormSilver,
}

impl Hack {
    /// The leading three characters of the game code this hack's base ROM
    /// carries: `IPKE` for `HeartGold`, `IPGE` for `SoulSilver`.
    #[must_use]
    pub const fn game_code_prefix(self) -> &'static str {
        match self {
            Self::SacredGold => "IPK",
            Self::StormSilver => "IPG",
        }
    }

    /// A stable name for the hack.
    #[must_use]
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::SacredGold => "sacred_gold",
            Self::StormSilver => "storm_silver",
        }
    }
}

/// The identity of the ROM image a dataset was extracted from.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct GameIdentity {
    /// Which hack.
    pub hack: Hack,
    /// Title field of the ROM header, NUL padding removed.
    pub rom_title: String,
    /// Game code field of the ROM header.
    pub game_code: crate::scalars::GameCode,
    /// Version of the hack, as its own release names it.
    pub hack_version: String,
    /// SHA-256 of the complete input ROM image.
    pub rom_sha256: Sha256Digest,
}

/// Who produced a dataset.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Producer {
    /// Producing binary or pipeline.
    pub name: String,
    /// Its version.
    pub version: String,
}

/// A held-item slot on a wild encounter or a species' held items.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct HeldItemSlot {
    /// The item.
    pub item: ItemId,
    /// Probability in basis points.
    pub rate_bp: RateBasisPoints,
}

/// The six base stats.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct BaseStats {
    /// Hit points.
    pub hp: StatValue,
    /// Attack.
    pub attack: StatValue,
    /// Defense.
    pub defense: StatValue,
    /// Special attack.
    pub special_attack: StatValue,
    /// Special defense.
    pub special_defense: StatValue,
    /// Speed.
    pub speed: StatValue,
}

/// A species' typing.
///
/// A species has one or two types. The second is a `null` for a single-typed
/// species, and the attester rejects a second type equal to the first.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct TypePair {
    /// First type.
    pub primary: TypeId,
    /// Second type, or `null`.
    #[schemars(with = "Option<TypeId>")]
    pub secondary: Nullable<TypeId>,
}

/// The ability slots a species can have.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct AbilitySlots {
    /// First ability slot.
    pub first: AbilityId,
    /// Second ability slot, or `null` for a species with only one.
    #[schemars(with = "Option<AbilityId>")]
    pub second: Nullable<AbilityId>,
}

/// One species in one form.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct SpeciesFact {
    /// National Pokédex number.
    pub species: SpeciesId,
    /// Form index; zero is the default form.
    pub form: FormId,
    /// Display name.
    pub name: String,
    /// Base stats.
    pub base_stats: BaseStats,
    /// Base experience yield.
    pub base_experience: BaseExperience,
    /// Typing.
    pub types: TypePair,
    /// Ability slots.
    pub abilities: AbilitySlots,
    /// Experience curve.
    pub growth: GrowthRate,
    /// Held items.
    pub held_items: Vec<HeldItemSlot>,
    /// Where each group came from.
    pub provenance: Vec<FieldOrigin>,
}

impl SpeciesFact {
    /// Field groups this record's provenance must cover.
    pub const PROVENANCE_GROUPS: &'static [&'static str] = &[
        "name",
        "base_stats",
        "base_experience",
        "types",
        "abilities",
        "growth",
        "held_items",
    ];
}

/// One ability.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct AbilityFact {
    /// Ability identity.
    pub ability: AbilityId,
    /// Display name.
    pub name: String,
    /// Where each group came from.
    pub provenance: Vec<FieldOrigin>,
}

impl AbilityFact {
    /// Field groups this record's provenance must cover.
    pub const PROVENANCE_GROUPS: &'static [&'static str] = &["name"];
}

/// One item the item name bank names.
///
/// The record carries the id and the display name and nothing else. The bank is
/// the family's range: a record is published for exactly the ids the bank names,
/// id zero excluded, because the game's item zero is the name `None` and zero is
/// not an item — the same rule the ability family follows and the same reason
/// the schema's absent-versus-zero rule gives.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct ItemFact {
    /// Item identity.
    pub item: ItemId,
    /// Display name.
    pub name: String,
    /// Where each group came from.
    pub provenance: Vec<FieldOrigin>,
}

impl ItemFact {
    /// Field groups this record's provenance must cover.
    pub const PROVENANCE_GROUPS: &'static [&'static str] = &["name"];
}

/// Which kind of machine a number is.
///
/// A TM and an HM both number from one, so the number alone is not an identity:
/// TM01 and HM01 are different machines, and the kind is what separates them.
#[derive(
    Debug,
    Clone,
    Copy,
    PartialEq,
    Eq,
    PartialOrd,
    Ord,
    Hash,
    Serialize,
    Deserialize,
    schemars::JsonSchema,
)]
#[serde(rename_all = "snake_case")]
pub enum MachineKind {
    /// A Technical Machine.
    Tm,
    /// A Hidden Machine.
    Hm,
}

/// One machine: the move it teaches and the item that teaches it.
///
/// The game reads its machine table at run time — the item's id minus the first
/// machine item's id is the table index — so a machine is a fact about the
/// image rather than a name the item bank holds. The `move` is the table's own
/// value and the `item` is the bank entry the machine's kind and number name.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct MachineFact {
    /// Whether the machine is a TM or an HM.
    pub kind: MachineKind,
    /// The number within that kind.
    pub number: MachineNumber,
    /// The item that teaches it.
    pub item: ItemId,
    /// The move it teaches.
    pub move_id: MoveId,
    /// Where each group came from.
    pub provenance: Vec<FieldOrigin>,
}

impl MachineFact {
    /// Field groups this record's provenance must cover.
    pub const PROVENANCE_GROUPS: &'static [&'static str] = &["item", "move_id"];
}

/// What a move does when it is used.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum MoveKind {
    /// Physical damage.
    Physical,
    /// Special damage.
    Special,
    /// No direct damage.
    Status,
}

/// One move.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct MoveFact {
    /// Move identity.
    pub move_id: MoveId,
    /// Display name.
    pub name: String,
    /// Physical, special, or status.
    pub kind: MoveKind,
    /// Move type.
    pub move_type: TypeId,
    /// Base power, or `null` when the move has none.
    #[schemars(with = "Option<Power>")]
    pub power: Nullable<Power>,
    /// Accuracy in percent, or `null` for a move that cannot miss.
    #[schemars(with = "Option<AccuracyPercent>")]
    pub accuracy: Nullable<AccuracyPercent>,
    /// Base PP.
    pub pp: Pp,
    /// Where each group came from.
    pub provenance: Vec<FieldOrigin>,
}

impl MoveFact {
    /// Field groups this record's provenance must cover.
    pub const PROVENANCE_GROUPS: &'static [&'static str] =
        &["name", "kind", "move_type", "power", "accuracy", "pp"];
}

/// One rung of a level-up learnset.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct LearnsetEntry {
    /// Level the move is learned at.
    pub level: Level,
    /// The move.
    pub move_id: MoveId,
}

/// One species-form's learnable moves.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Learnset {
    /// National Pokédex number.
    pub species: SpeciesId,
    /// Form index.
    pub form: FormId,
    /// Moves learned by level, ordered by level.
    pub level_up: Vec<LearnsetEntry>,
    /// Compatible TMs.
    pub tms: Vec<TmNumber>,
    /// Compatible HMs.
    pub hms: Vec<HmNumber>,
    /// Where each group came from.
    pub provenance: Vec<FieldOrigin>,
}

impl Learnset {
    /// Field groups this record's provenance must cover.
    pub const PROVENANCE_GROUPS: &'static [&'static str] = &["level_up", "tms", "hms"];
}

/// One slot of one encounter method's table.
///
/// The slot carries the method and the time of day rather than sitting under
/// them, so a slot cannot be moved between a table and its rate without the
/// record changing shape.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct EncounterSlot {
    /// Position within the method's table.
    pub slot: SlotIndex,
    /// How the encounter is triggered.
    pub method: crate::scalars::EncounterMethod,
    /// Which part of the day the table applies to.
    pub time_of_day: TimeOfDay,
    /// Probability in basis points.
    pub rate_bp: RateBasisPoints,
    /// Encountered species.
    pub species: SpeciesId,
    /// Encountered form.
    pub form: FormId,
    /// Lowest level in the slot.
    pub min_level: Level,
    /// Highest level in the slot.
    pub max_level: Level,
}

/// Where an area is in the game's progression.
///
/// The order is `Johto`, then `Kanto`, then `Postgame`, which is the order the
/// game's story visits them and the segmentation a consumer's progression
/// window is expressed in.
#[derive(
    Debug,
    Clone,
    Copy,
    PartialEq,
    Eq,
    PartialOrd,
    Ord,
    Hash,
    Serialize,
    Deserialize,
    schemars::JsonSchema,
)]
#[serde(rename_all = "snake_case")]
pub enum Region {
    /// The Johto half of the story.
    Johto,
    /// The Kanto half.
    Kanto,
    /// Everything after the sixteenth badge.
    Postgame,
}

/// The role a category member plays in the frozen reference corpus.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum LocationPageRole {
    /// An article about a physical HeartGold/SoulSilver location.
    LocationArticle,
    /// A category member that is not a physical location.
    NonLocation,
    /// A user-space or editorial category member.
    Editorial,
}

/// How completely one article or geographic section is reconciled to ROM maps.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(tag = "status", rename_all = "snake_case", deny_unknown_fields)]
pub enum LocationCoverage {
    /// Every in-scope map for this article or section is accounted for.
    Verified,
    /// Some map extent remains unknown; `reason` states the evidence gap.
    Unresolved {
        /// Why complete extent could not be verified.
        reason: String,
    },
    /// The page or section has no corresponding HGSS game location.
    NotApplicable {
        /// Why the article or section does not apply to the game.
        reason: String,
    },
}

/// Whether a verified geographic section is represented in the shipped guide.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(tag = "status", rename_all = "snake_case", deny_unknown_fields)]
pub enum GuideScope {
    /// A guide block is expected and has an explicit binding.
    InScope,
    /// The pinned guide has no claim for this geographic section.
    OutOfScope {
        /// Evidence-based reason the guide does not cover the section.
        reason: String,
    },
    /// The guide's coverage could not be established.
    Unresolved {
        /// Why guide applicability remains unknown.
        reason: String,
    },
}

/// One geographic heading in a pinned location article.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct LocationSection {
    /// Opaque key unique within the article revision, including repeated
    /// headings such as `1F`.
    #[schemars(range(min = 1))]
    pub section_id: u32,
    /// Exact article heading path that disambiguates repeated headings.
    pub heading_path: Vec<String>,
    /// Areas whose verified identity includes this section.
    pub area_ids: Vec<AreaId>,
    /// Whether this section's map extent is complete.
    pub coverage: LocationCoverage,
    /// Whether the shipped guide covers this section.
    pub guide_scope: GuideScope,
    /// Sources and map witnesses for the heading, scope, and membership.
    pub provenance: Vec<FieldOrigin>,
}

impl LocationSection {
    /// Field groups this section's provenance must cover.
    pub const PROVENANCE_GROUPS: &'static [&'static str] =
        &["heading_path", "coverage", "guide_scope", "area_ids"];
}

/// Source representation used to pin a category article.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum LocationSourceKind {
    /// A `MediaWiki` revision response.
    MediaWikiRevisionJson,
    /// A raw HTML article snapshot.
    RawHtml,
}

/// One canonical article and its reconciled geographic sections.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct LocationPage {
    /// `MediaWiki` page identity.
    #[schemars(range(min = 1))]
    pub page_id: u32,
    /// `MediaWiki` namespace number.
    pub namespace: u16,
    /// Exact article title; the canonical human-readable location name.
    #[schemars(length(min = 1))]
    pub canonical_title: String,
    /// Pinned `MediaWiki` revision identity.
    pub revision_id: u64,
    /// Permanent URL for that exact revision.
    pub permalink: String,
    /// Representation used for the preserved source snapshot.
    pub source_kind: LocationSourceKind,
    /// Source path relative to the offline article cache.
    pub source_path: String,
    /// SHA-256 of the preserved source snapshot.
    pub source_sha256: Sha256Digest,
    /// Readable extraction path relative to the offline article cache.
    pub readable_path: String,
    /// SHA-256 of the readable extraction.
    pub readable_sha256: Sha256Digest,
    /// Category-member classification.
    pub role: LocationPageRole,
    /// Reconciliation status for the article's complete HGSS map extent.
    pub coverage: LocationCoverage,
    /// Areas whose verified identity includes this article.
    pub area_ids: Vec<AreaId>,
    /// Geographic article sections; non-geographic headings are excluded.
    pub sections: Vec<LocationSection>,
    /// Source and reconciliation witnesses for the published fields.
    pub provenance: Vec<FieldOrigin>,
}

impl LocationPage {
    /// Field groups this page's provenance must cover.
    pub const PROVENANCE_GROUPS: &'static [&'static str] =
        &["article", "coverage", "area_ids", "sections"];
}

/// The pinned `MediaWiki` category and its complete downloaded membership.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct LocationCatalog {
    /// Exact category title.
    pub category_title: String,
    /// Revision id for the category membership listing.
    pub category_revision_id: u64,
    /// Permanent URL for the pinned category revision.
    pub category_permalink: String,
    /// Digest of the deduplicated category inventory.
    pub membership_sha256: Sha256Digest,
    /// Every unique member, including non-location/editorial pages.
    pub pages: Vec<LocationPage>,
    /// Category retrieval and membership provenance.
    pub provenance: Vec<FieldOrigin>,
}

impl LocationCatalog {
    /// Field groups this catalog's provenance must cover.
    pub const PROVENANCE_GROUPS: &'static [&'static str] = &["category", "membership", "pages"];
}

/// The map resources named by one ROM zone header.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct RomMapResources {
    /// Matrix archive member selected by the zone.
    pub matrix_member: u16,
    /// Event archive member containing the zone's map objects and warps.
    pub event_member: u16,
}

/// How the ROM encounter header and encounter archive relate for one area.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(tag = "status", rename_all = "snake_case", deny_unknown_fields)]
pub enum EncounterSource {
    /// The zone header uses the `0xff` no-table sentinel.
    NoTable {
        /// Raw member value, required to preserve the sentinel evidence.
        #[schemars(range(min = 255, max = 255))]
        member: u32,
    },
    /// The zone points to a present encounter archive member.
    Table {
        /// Encounter archive member selected by the zone header.
        #[schemars(range(max = 254))]
        member: u32,
        /// Whether the member was fully read into the encounter family.
        inspection: EncounterInspection,
    },
    /// The source header or referenced table could not be read conclusively.
    Unresolved {
        /// Why encounter-table presence or contents remain unknown.
        reason: String,
    },
}

/// Result of reading a present encounter table.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(tag = "status", rename_all = "snake_case", deny_unknown_fields)]
pub enum EncounterInspection {
    /// The full member was interpreted; an empty slot list is verified empty.
    Complete,
    /// A table member exists, but its contents were not fully interpreted.
    Unresolved {
        /// Why inspection did not complete.
        reason: String,
    },
}

/// A map's identity on the pinned Bulbapedia corpus.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(tag = "status", rename_all = "snake_case", deny_unknown_fields)]
pub enum LocationIdentity {
    /// Verified article identity, optionally narrowed to geographic sections.
    Mapped {
        /// `LocationPage.page_id` for the canonical article.
        #[schemars(range(min = 1))]
        page_id: u32,
        /// Opaque section keys from that article revision; empty means the
        /// identity is article-level, not evidence that no sections exist.
        section_ids: Vec<u32>,
    },
    /// A physical map whose canonical article/section is not established.
    Unresolved {
        /// Why candidate identities were not promoted to a mapping.
        reason: String,
    },
    /// Evidence establishes that this map is not represented by the category.
    NotApplicable {
        /// Why no category article identity applies.
        reason: String,
    },
}

/// Resolution of one exact block in the pinned `Pokemon Locations.pdf`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(tag = "status", rename_all = "snake_case", deny_unknown_fields)]
pub enum GuideLocationResolution {
    /// A verified page/section and exact set of ROM areas for this block.
    Mapped {
        /// Canonical article page id.
        #[schemars(range(min = 1))]
        page_id: u32,
        /// Geographic section key, or `null` for article-level scope.
        #[schemars(with = "crate::scalars::NullableSchema<u32>")]
        section_id: Nullable<u32>,
        /// Exact areas this block describes.
        area_ids: Vec<AreaId>,
        /// True only when each listed area independently carries every guide
        /// claim; aggregate unions are not inferred.
        applies_to_each_area: bool,
    },
    /// No source-backed target was established.
    Unresolved {
        /// Why this exact guide block cannot be mapped.
        reason: String,
    },
    /// The block is outside the set of HGSS location facts.
    NotApplicable {
        /// Evidence-based reason the block does not apply.
        reason: String,
    },
}

/// One exact occurrence of an area block in the pinned guide.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct GuideLocationBinding {
    /// One-based occurrence number in the parsed document.
    #[schemars(range(min = 1, max = 122))]
    pub sequence: u32,
    /// PDF page printed for this block.
    #[schemars(range(min = 1, max = 64))]
    pub page: u16,
    /// Exact parent-area alias printed in the guide.
    pub parent_alias: String,
    /// Exact bracketed subsection alias, or explicit `null`.
    #[schemars(with = "crate::scalars::NullableSchema<String>")]
    pub section_alias: Nullable<String>,
    /// Verified page/section target and exact area scope.
    pub resolution: GuideLocationResolution,
    /// The pinned guide block and crosswalk provenance.
    pub provenance: Vec<FieldOrigin>,
}

impl GuideLocationBinding {
    /// Field groups this binding's provenance must cover.
    pub const PROVENANCE_GROUPS: &'static [&'static str] = &["source", "resolution"];
}

/// Pinned guide document metadata and exact block bindings.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct GuideLocations {
    /// Which shipped document was parsed.
    pub document: DocumentId,
    /// Exact document title.
    pub title: String,
    /// Path to the pinned document in the offline reference cache.
    pub source_path: String,
    /// SHA-256 of the original PDF bytes.
    pub source_sha256: Sha256Digest,
    /// Number of PDF pages in the pinned document.
    pub page_count: u16,
    /// Number of parsed area blocks covered by `bindings`.
    pub block_count: u32,
    /// One binding or explicit unresolved/non-applicable disposition per block.
    pub bindings: Vec<GuideLocationBinding>,
    /// Document source and parser coverage provenance.
    pub provenance: Vec<FieldOrigin>,
}

impl GuideLocations {
    /// Field groups this document's provenance must cover.
    pub const PROVENANCE_GROUPS: &'static [&'static str] = &["document", "bindings"];
}

/// One map area with its ROM display label, canonical identity, and evidence.
///
/// The ROM string is retained as `rom_name`; canonical display comes from the
/// linked `LocationPage.canonical_title`, never from a generic zone label.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct AreaRecord {
    /// Index of the area's map-header record.
    pub area: AreaId,
    /// Place-name bank value stored in the ROM.
    pub rom_name: String,
    /// ROM map matrix and event resources selected by the zone header.
    pub rom_map: RomMapResources,
    /// Canonical article and geographic-section status.
    pub location_identity: LocationIdentity,
    /// Whether the source declares no encounter table, a table, or uncertainty.
    pub encounter_source: EncounterSource,
    /// Progression region.
    pub region: Region,
    /// Where each group came from.
    pub provenance: Vec<FieldOrigin>,
}

impl AreaRecord {
    /// Field groups this record's provenance must cover.
    pub const PROVENANCE_GROUPS: &'static [&'static str] = &[
        "rom_name",
        "rom_map",
        "location_identity",
        "encounter_source",
        "region",
    ];
}

/// One area's wild encounters.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct EncounterArea {
    /// The area this record belongs to.
    pub area: AreaId,
    /// Every slot of every method in the area.
    pub slots: Vec<EncounterSlot>,
    /// Where each group came from.
    pub provenance: Vec<FieldOrigin>,
}

impl EncounterArea {
    /// Field groups this record's provenance must cover.
    pub const PROVENANCE_GROUPS: &'static [&'static str] = &["slots"];
}

/// One slot in a Headbutt encounter table.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct HeadbuttSlot {
    /// Position in the six-slot table.
    pub slot: HeadbuttSlotIndex,
    /// Probability share when a Headbutt encounter occurs, in basis points.
    pub rate_bp: RateBasisPoints,
    /// Encountered species.
    pub species: SpeciesId,
    /// Lowest level in the slot.
    pub min_level: Level,
    /// Highest level in the slot.
    pub max_level: Level,
}

/// One of an area's group-specific Headbutt encounter tables.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct HeadbuttGroupTable {
    /// Group A, B, or C.
    pub group: HeadbuttGroup,
    /// All six source slots in ascending position order.
    pub slots: Vec<HeadbuttSlot>,
}

/// One area's Headbutt encounter data.
///
/// The normal/special tree counts determine which group tables are applicable:
/// A and B are used by normal trees, while C is used by special trees.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct HeadbuttEncounterArea {
    /// The zone whose Headbutt archive member this describes.
    pub area: AreaId,
    /// Number of normal trees declared in this area's Headbutt archive member.
    pub normal_tree_count: HeadbuttTreeCount,
    /// Number of special trees declared in this area's Headbutt archive member.
    pub special_tree_count: HeadbuttTreeCount,
    /// The applicable group tables, in A/B/C order.
    pub groups: Vec<HeadbuttGroupTable>,
    /// Pinned Bulbapedia description of the special-tree positions, when known.
    #[schemars(with = "crate::scalars::NullableSchema<TreeLocation>")]
    pub special_tree_location: Nullable<TreeLocation>,
    /// ROM and article sources for the area's counts, groups, and location text.
    pub provenance: Vec<FieldOrigin>,
}

impl HeadbuttEncounterArea {
    /// Field groups this record's provenance must cover.
    pub const PROVENANCE_GROUPS: &'static [&'static str] =
        &["area", "tree_counts", "groups", "special_tree_location"];
}

/// One encounter method's placement within an area.
///
/// Region membership is explicit when every source tile can be anchored to the
/// conservative access graph. `null` retains a known method whose physical
/// placement could not be resolved.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct EncounterPlacement {
    /// The area whose encounter table is described.
    pub area: AreaId,
    /// The method in that area's encounter table.
    pub method: crate::scalars::EncounterMethod,
    /// Access regions containing the method, or null when unresolvable.
    #[schemars(length(min = 1))]
    #[schemars(with = "Option<Vec<AccessRegionId>>")]
    pub access_regions: Nullable<Vec<AccessRegionId>>,
    /// Field-move gate reported by this placement; `none` does not assert
    /// complete method availability, item possession, or overlay schedules.
    pub condition: Condition,
    /// Where each field group came from.
    pub provenance: Vec<FieldOrigin>,
}

impl EncounterPlacement {
    /// Field groups whose source must be recorded.
    pub const PROVENANCE_GROUPS: &'static [&'static str] =
        &["area", "method", "access_regions", "condition"];
}

/// How a species evolves.
///
/// The variants are the game's own evolution codes, one per mechanism the
/// records hold, and each payload is the parameter that code means: a level for
/// a level-up, an item for an item use, a move for a gate that needs one known,
/// a species for a gate that needs one present. A code the union cannot express
/// is a named error in the extractor rather than a variant of [`Self::Other`],
/// which is published for a future source and emitted by nothing.
#[derive(
    Debug, Clone, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize, schemars::JsonSchema,
)]
#[serde(rename_all = "snake_case", deny_unknown_fields)]
pub enum EvolutionMethod {
    /// At a level.
    LevelUp {
        /// The level.
        level: Level,
    },
    /// By using an item from the menu, which is how the hack replaces several
    /// trade evolutions.
    UseItem {
        /// The item.
        item: ItemId,
    },
    /// By trading while holding an item.
    TradeHolding {
        /// The item.
        item: ItemId,
    },
    /// By trading.
    Trade {},
    /// By friendship, in a game that states no part of the day.
    Friendship {},
    /// By friendship in one part of the day, which is how Eevee becomes Espeon
    /// and Umbreon.
    FriendshipAtTimeOfDay {
        /// The part of the day, where `all` states that the source splits none.
        time_of_day: TimeOfDay,
    },
    /// At a level, for one sex only.
    LevelUpForSex {
        /// The level.
        level: Level,
        /// The sex the gate admits.
        sex: Sex,
    },
    /// By using an item on one sex only.
    UseItemForSex {
        /// The item.
        item: ItemId,
        /// The sex the gate admits.
        sex: Sex,
    },
    /// By leveling up while holding an item, in one part of the day.
    HeldItemAtTimeOfDay {
        /// The item held.
        item: ItemId,
        /// The part of the day, where `all` states that the source splits none.
        time_of_day: TimeOfDay,
    },
    /// At a level, with one stat standing in a stated relation to another.
    LevelUpWithStatRelation {
        /// The level.
        level: Level,
        /// How the two stats compare.
        relation: StatRelation,
    },
    /// At a level, decided by which of the game's personality tests the
    /// Pokémon's own value falls into.
    LevelUpByPersonality {
        /// The level.
        level: Level,
        /// Which test applies.
        test: PersonalityTest,
    },
    /// At a level, with a free place in the party.
    LevelUpWithFreePartySlot {
        /// The level.
        level: Level,
    },
    /// At a level, leaving a spare ball for the shell it leaves behind.
    LevelUpWithSpareBall {
        /// The level.
        level: Level,
    },
    /// With a beauty at or above a threshold.
    BeautyThreshold {
        /// The threshold.
        beauty: BeautyValue,
    },
    /// By leveling up while knowing a move.
    KnowsMove {
        /// The move.
        move_id: MoveId,
    },
    /// By leveling up with another species in the party.
    PartyPresence {
        /// The species that must be there.
        species: SpeciesId,
    },
    /// By leveling up at a place rather than under a condition.
    LevelUpAtSite {
        /// The site.
        site: EvolutionSite,
    },
    /// A method the extractor does not model, named rather than guessed.
    ///
    /// Nothing emits this variant: the extractor refuses a code the variants
    /// above cannot express, naming the code and the member, because a gate
    /// published with an uninterpreted detail would be a fact no consumer could
    /// act on. It stays in the published union so that a consumer which handles
    /// it is not broken by the extraction narrowing.
    Other {
        /// The method, as the source names it.
        detail: String,
    },
}

/// One evolution gate.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct EvolutionGate {
    /// Species that evolves.
    pub from: SpeciesId,
    /// Its form.
    pub from_form: FormId,
    /// Species it becomes.
    pub to: SpeciesId,
    /// Its form.
    pub to_form: FormId,
    /// The gate.
    pub method: EvolutionMethod,
    /// Where each group came from.
    pub provenance: Vec<FieldOrigin>,
}

impl EvolutionGate {
    /// Field groups this record's provenance must cover.
    pub const PROVENANCE_GROUPS: &'static [&'static str] = &["method"];
}

/// How an item is obtained.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum Acquisition {
    /// An item ball in the overworld.
    GroundBall,
    /// A hidden item.
    Hidden,
    /// Purchased.
    Shop,
    /// Given.
    Gift,
    /// From a Rock Smash rock.
    RockSmash,
    /// From an event the story controls.
    EventScript,
}

/// What must be true before an item or event is reachable.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(rename_all = "snake_case", deny_unknown_fields)]
pub enum Prerequisite {
    /// A badge.
    Badge {
        /// Which badge.
        badge: BadgeId,
    },
    /// A point in the story, described as the shipped document describes it.
    Storyline {
        /// The requirement.
        detail: String,
    },
    /// Possession of an item.
    ItemPossession {
        /// The item.
        item: ItemId,
    },
}

/// One item's location.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct ItemLocation {
    /// The item.
    pub item: ItemId,
    /// The area it is found in.
    pub area: AreaId,
    /// How it is obtained.
    pub acquisition: Acquisition,
    /// Access region containing the item source, or explicit `null` if unresolved.
    #[schemars(with = "Option<AccessRegionId>")]
    pub access_region: Nullable<AccessRegionId>,
    /// What must be true first.
    pub prerequisites: Vec<Prerequisite>,
    /// Where each group came from.
    pub provenance: Vec<FieldOrigin>,
}

impl ItemLocation {
    /// Field groups this record's provenance must cover.
    pub const PROVENANCE_GROUPS: &'static [&'static str] = &[
        "item",
        "area",
        "access_region",
        "acquisition",
        "prerequisites",
    ];
}
/// A stable identity for a placed battle, item source, or badge receipt.
#[derive(
    Debug, Clone, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize, schemars::JsonSchema,
)]
#[serde(transparent)]
pub struct OccurrenceId(pub String);

/// A field capability a progression gate may require.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum FieldCapability {
    /// Cut.
    Cut,
    /// Fly.
    Fly,
    /// Surf.
    Surf,
    /// Strength.
    Strength,
    /// Whirlpool.
    Whirlpool,
    /// Waterfall.
    Waterfall,
    /// Rock Smash.
    RockSmash,
    /// Rock Climb.
    RockClimb,
    /// Flash.
    Flash,
}

/// A named story milestone used by an extracted gate.
#[derive(Debug, Clone, PartialEq, Eq, Hash, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum StoryMilestoneId {
    /// Slowpoke Well cleared.
    SlowpokeWellCleared,
    /// Sudowoodo cleared.
    SudowoodoCleared,
    /// Morty defeated.
    MortyDefeated,
    /// Red Gyarados event completed.
    RedGyaradosLakeOfRage,
    /// Rocket Hideout cleared.
    RocketHideoutCleared,
    /// Radio Tower cleared.
    RadioTowerCleared,
    /// Snorlax cleared.
    SnorlaxCleared,
    /// Route 42 opened.
    Route42Open,
    /// Elite Four defeated.
    EliteFourDefeated,
}

/// A declarative, bounded progression condition.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, schemars::JsonSchema)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum Condition {
    /// No gate was stated by the source.
    None,
    /// A badge has been earned.
    Badge {
        /// Which badge.
        badge: BadgeId,
    },
    /// A field capability is available.
    FieldMove {
        /// Which capability.
        capability: FieldCapability,
    },
    /// An item is held.
    ItemPossession {
        /// Which item.
        item: ItemId,
    },
    /// A named story milestone is complete.
    StoryMilestone {
        /// Which milestone.
        milestone: StoryMilestoneId,
    },
    /// A trainer has been defeated.
    DefeatedTrainer {
        /// Which trainer.
        trainer: TrainerId,
    },
    /// Every nested condition must hold.
    AllOf {
        /// Nested conditions.
        conditions: Vec<Self>,
    },
    /// At least one nested condition must hold.
    AnyOf {
        /// Nested conditions.
        conditions: Vec<Self>,
    },
    /// The source gate could not be normalized.
    UnknownGate {
        /// Human-readable source description.
        detail: String,
        /// Raw flag, when present.
        #[schemars(with = "Option<u16>")]
        raw_flag: Nullable<u16>,
        /// Raw variable, when present.
        #[schemars(with = "Option<u16>")]
        raw_variable: Nullable<u16>,
        /// Raw expected value, when present.
        #[schemars(with = "Option<u16>")]
        raw_value: Nullable<u16>,
    },
}

/// The field set for one condition variant, used to validate tagged payloads
/// before converting them into the public model.
#[derive(Debug, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
enum ConditionWire {
    /// No gate.
    None,
    /// Badge gate.
    Badge {
        /// Badge identity.
        badge: BadgeId,
    },
    /// Field capability gate.
    FieldMove {
        /// Capability identity.
        capability: FieldCapability,
    },
    /// Item possession gate.
    ItemPossession {
        /// Item identity.
        item: ItemId,
    },
    /// Story milestone gate.
    StoryMilestone {
        /// Milestone identity.
        milestone: StoryMilestoneId,
    },
    /// Defeated trainer gate.
    DefeatedTrainer {
        /// Trainer identity.
        trainer: TrainerId,
    },
    /// Conjunction gate.
    AllOf {
        /// Nested conditions.
        conditions: Vec<Self>,
    },
    /// Disjunction gate.
    AnyOf {
        /// Nested conditions.
        conditions: Vec<Self>,
    },
    /// Unnormalized source gate.
    UnknownGate {
        /// Human-readable source description.
        detail: String,
        /// Raw flag, when present.
        raw_flag: Nullable<u16>,
        /// Raw variable, when present.
        raw_variable: Nullable<u16>,
        /// Raw expected value, when present.
        raw_value: Nullable<u16>,
    },
}

impl From<ConditionWire> for Condition {
    fn from(value: ConditionWire) -> Self {
        match value {
            ConditionWire::None => Self::None,
            ConditionWire::Badge { badge } => Self::Badge { badge },
            ConditionWire::FieldMove { capability } => Self::FieldMove { capability },
            ConditionWire::ItemPossession { item } => Self::ItemPossession { item },
            ConditionWire::StoryMilestone { milestone } => Self::StoryMilestone { milestone },
            ConditionWire::DefeatedTrainer { trainer } => Self::DefeatedTrainer { trainer },
            ConditionWire::AllOf { conditions } => Self::AllOf {
                conditions: conditions.into_iter().map(Self::from).collect(),
            },
            ConditionWire::AnyOf { conditions } => Self::AnyOf {
                conditions: conditions.into_iter().map(Self::from).collect(),
            },
            ConditionWire::UnknownGate {
                detail,
                raw_flag,
                raw_variable,
                raw_value,
            } => Self::UnknownGate {
                detail,
                raw_flag,
                raw_variable,
                raw_value,
            },
        }
    }
}

impl<'de> Deserialize<'de> for Condition {
    fn deserialize<D>(deserializer: D) -> Result<Self, D::Error>
    where
        D: serde::Deserializer<'de>,
    {
        let value = serde_json::Value::deserialize(deserializer)?;
        validate_condition_fields(&value).map_err(serde::de::Error::custom)?;
        let wire = serde_json::from_value::<ConditionWire>(value)
            .map_err(|error| serde::de::Error::custom(error.to_string()))?;
        Ok(wire.into())
    }
}

/// Reject fields that belong to a different condition variant, including
/// recursively nested conditions.
fn validate_condition_fields(value: &serde_json::Value) -> Result<(), String> {
    let object = value
        .as_object()
        .ok_or_else(|| "condition must be an object".to_owned())?;
    let kind = object
        .get("kind")
        .and_then(serde_json::Value::as_str)
        .ok_or_else(|| "condition kind must be a string".to_owned())?;
    let allowed = match kind {
        "none" => &["kind"][..],
        "badge" => &["kind", "badge"][..],
        "field_move" => &["kind", "capability"][..],
        "item_possession" => &["kind", "item"][..],
        "story_milestone" => &["kind", "milestone"][..],
        "defeated_trainer" => &["kind", "trainer"][..],
        "all_of" | "any_of" => &["kind", "conditions"][..],
        "unknown_gate" => &["kind", "detail", "raw_flag", "raw_variable", "raw_value"][..],
        other => return Err(format!("unknown condition kind {other}")),
    };
    if let Some(field) = object
        .keys()
        .find(|field| !allowed.contains(&field.as_str()))
    {
        return Err(format!(
            "field {field} is not valid for condition kind {kind}"
        ));
    }
    if matches!(kind, "all_of" | "any_of") {
        let conditions = object
            .get("conditions")
            .and_then(serde_json::Value::as_array)
            .ok_or_else(|| "condition conditions must be an array".to_owned())?;
        for nested in conditions {
            validate_condition_fields(nested)?;
        }
    }
    Ok(())
}

/// The currency accepted by an acquisition source.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum Currency {
    /// Pokédollars.
    Pokedollar,
    /// Game Corner coins.
    GameCornerCoin,
    /// Battle Points.
    BattlePoint,
    /// Pokéathlon Points.
    AthletePoint,
}

/// How an item acquisition source behaves.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum ItemSourceKind {
    /// An overworld item ball.
    PlacementBall,
    /// A hidden item.
    PlacementHidden,
    /// A non-gym NPC gift.
    GiftNpc,
    /// A Gym Leader reward.
    GiftGymLeader,
    /// A standard mart.
    ShopMart,
    /// A department-store counter.
    ShopDeptStore,
    /// A Game Corner prize counter.
    ShopGameCorner,
    /// A Battle Frontier exchange counter.
    ShopBattleFrontier,
    /// A Pokéathlon exchange counter.
    ShopPokeathlon,
}

/// Whether a source can be used again after acquisition.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum Repeatability {
    /// The source is consumed after one acquisition.
    FiniteOneTime,
    /// The source remains available for repeated purchases.
    RepeatableStock,
}

/// A price and the currency it consumes.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct AcquisitionCost {
    /// Currency accepted by the source.
    pub currency: Currency,
    /// Units charged for one acquisition.
    pub price: Price,
}

/// One connected tile region within a map area.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct AccessRegion {
    /// Area containing this region.
    pub area: AccessAreaId,
    /// Identity unique within the area.
    pub region_id: AccessRegionId,
    /// Sources for the area and tile membership.
    pub provenance: Vec<FieldOrigin>,
}

impl AccessRegion {
    /// Provenance groups required for an access region.
    pub const PROVENANCE_GROUPS: &'static [&'static str] = &["area", "tiles"];
}

/// A traversable connection between two access regions.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct AccessTransition {
    /// Area containing the source region.
    pub from_area: AccessAreaId,
    /// Area containing the destination region.
    pub to_area: AccessAreaId,
    /// Source access region.
    pub from_region: AccessRegionId,
    /// Destination access region.
    pub to_region: AccessRegionId,
    /// Traversal direction.
    pub direction: ConnectionDirection,
    /// The map mechanism creating the transition.
    pub connection_kind: AccessTransitionKind,
    /// Condition required to use the transition.
    pub condition: Condition,
    /// Sources for topology and gate facts.
    pub provenance: Vec<FieldOrigin>,
}

impl AccessTransition {
    /// Provenance groups required for an access transition.
    pub const PROVENANCE_GROUPS: &'static [&'static str] = &["topology", "gate"];
}

/// A directed or bidirectional map connection.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct AreaConnection {
    /// Origin area.
    pub from_area: AreaId,
    /// Destination area.
    pub to_area: AreaId,
    /// Whether the connection can be traversed in both directions.
    pub direction: ConnectionDirection,
    /// The map mechanism creating the connection.
    pub connection_kind: AreaConnectionKind,
    /// Condition required to use the connection.
    pub condition: Condition,
    /// Sources for the topology and gate.
    pub provenance: Vec<FieldOrigin>,
}

impl AreaConnection {
    /// Provenance groups required for a connection.
    pub const PROVENANCE_GROUPS: &'static [&'static str] = &["topology", "gate"];
}

/// Traversal direction of an area connection.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum ConnectionDirection {
    /// The game supports both directions.
    BothWays,
    /// The game supports only the stated direction.
    OneWay,
}

/// The map feature that connects two areas.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum AreaConnectionKind {
    /// A warp record.
    Warp,
    /// An outdoor matrix boundary.
    MatrixBoundary,
    /// A surf boundary.
    SurfWater,
    /// A ledge traversal.
    OneWayLedge,
}

/// The mechanism connecting two access regions.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum AccessTransitionKind {
    /// A warp record.
    Warp,
    /// An outdoor matrix boundary.
    MatrixBoundary,
    /// A surf boundary.
    SurfWater,
}

/// A required text field whose absent value is explicit `null`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(transparent)]
pub struct NullableText(Option<String>);

impl<'de> Deserialize<'de> for NullableText {
    fn deserialize<D>(deserializer: D) -> Result<Self, D::Error>
    where
        D: serde::Deserializer<'de>,
    {
        crate::scalars::deserialize_nullable(deserializer).map(Self)
    }
}

impl From<Option<String>> for NullableText {
    fn from(value: Option<String>) -> Self {
        Self(value)
    }
}

/// A placed trainer battle occurrence.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct BattleOccurrence {
    /// Stable identity of the placed battle.
    pub occurrence_id: OccurrenceId,
    /// Trainer roster used by the occurrence.
    pub trainer: TrainerId,
    /// Area containing the battle.
    pub area: AreaId,
    /// Battle classification.
    pub battle_kind: BattleKind,
    /// Condition required before the battle can start.
    pub unlock_condition: Condition,
    /// Milestones produced by victory.
    pub victory_milestones: Vec<Condition>,
    /// Item-acquisition occurrence ids produced by victory.
    pub victory_rewards: Vec<OccurrenceId>,
    /// Null for the base fight, otherwise the rematch number.
    #[schemars(with = "Option<u8>")]
    pub rematch_index: Nullable<u8>,
    /// The sourced physical region, or null when no location resolves.
    #[schemars(with = "Option<AccessRegionId>")]
    pub access_region: Nullable<AccessRegionId>,
    /// Sources for each battle occurrence fact.
    pub provenance: Vec<FieldOrigin>,
}

impl BattleOccurrence {
    /// Provenance groups required for a battle occurrence.
    pub const PROVENANCE_GROUPS: &'static [&'static str] =
        &["placement", "access_region", "unlock", "rewards"];
}

/// A trainer battle classification.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum BattleKind {
    /// Gym Leader.
    GymLeader,
    /// Rival.
    Rival,
    /// Rocket executive.
    RocketExecutive,
    /// Elite Four member.
    EliteFour,
    /// Champion.
    Champion,
    /// Ordinary trainer.
    StandardTrainer,
    /// A rematch.
    Rematch,
}

/// One sourced way to acquire an item.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct ItemAcquisition {
    /// Stable identity of this source.
    pub occurrence_id: OccurrenceId,
    /// Item acquired.
    pub item: ItemId,
    /// Area containing the source.
    pub area: AreaId,
    /// Source category.
    pub source_kind: ItemSourceKind,
    /// Quantity acquired per use.
    pub quantity: Quantity,
    /// Whether the source remains available.
    pub repeatability: Repeatability,
    /// Price, or explicit null for a free source.
    #[schemars(with = "Option<AcquisitionCost>")]
    pub cost: Nullable<AcquisitionCost>,
    /// Condition required before acquisition.
    pub condition: Condition,
    /// Identifier shared by mutually exclusive branches, when applicable.
    #[schemars(with = "Option<String>")]
    pub mutual_exclusion_group: NullableText,
    /// Access region containing the source, or explicit `null` if unresolved.
    #[schemars(with = "Option<AccessRegionId>")]
    pub access_region: Nullable<AccessRegionId>,
    /// Sources for item, area, price, stock, gate, and access-region facts.
    pub provenance: Vec<FieldOrigin>,
}

impl ItemAcquisition {
    /// Provenance groups required for an item acquisition.
    pub const PROVENANCE_GROUPS: &'static [&'static str] =
        &["item", "area", "price", "stock", "gate", "access_region"];
}

/// One badge-setting event reached through a bounded source trigger.
///
/// Multiple physical setter instructions can be normalized to this one
/// occurrence when they are branch copies of the same source event.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct BadgeReceipt {
    /// Stable identity of the badge receipt source.
    pub occurrence_id: OccurrenceId,
    /// Badge flag set by the source.
    pub badge: BadgeId,
    /// Area containing the source trigger.
    pub area: AreaId,
    /// Entry and script conditions retained from the source.
    pub condition: Condition,
    /// Access region containing the badge trigger, or explicit `null` if unresolved.
    #[schemars(with = "Option<AccessRegionId>")]
    pub access_region: Nullable<AccessRegionId>,
    /// Sources for badge, area, entry, and branch-path facts.
    pub provenance: Vec<FieldOrigin>,
}

impl BadgeReceipt {
    /// Provenance groups required for a badge receipt.
    pub const PROVENANCE_GROUPS: &'static [&'static str] = &[
        "badge",
        "area",
        "level_entry",
        "script_branches",
        "access_region",
    ];
}

/// One member of a trainer's party.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct PartyMember {
    /// Species.
    pub species: SpeciesId,
    /// Form.
    pub form: FormId,
    /// Level.
    pub level: Level,
    /// Held item, or `null`.
    #[schemars(with = "Option<ItemId>")]
    pub held_item: Nullable<ItemId>,
    /// Moves assigned to this slot, in order. An empty list means the trainer's
    /// party uses the species' own move selection rather than assigned moves,
    /// which is a fact about the record and not an absent list.
    pub moves: Vec<MoveId>,
}

/// Why a trainer's nominal prize money is absent.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum TrainerPrizeMoneyAbsence {
    /// The trainer class byte has no row in the game's payout table.
    ClassNotInPayoutTable,
    /// The trainer has no declared party member whose level sets the award.
    EmptyParty,
}

/// One trainer's party and image-defined nominal prize money.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct TrainerRoster {
    /// Trainer identity.
    pub trainer: TrainerId,
    /// Trainer class id byte stored by the image.
    pub class_id: TrainerClassId,
    /// Trainer class, as the game names it.
    pub class_name: String,
    /// Display name.
    pub name: String,
    /// Party in slot order.
    pub party: Vec<PartyMember>,
    /// Nominal award in Pokédollars, before player-held item bonuses.
    #[schemars(with = "Option<PrizeMoney>")]
    pub prize_money: Nullable<PrizeMoney>,
    /// Explicit reason when `prize_money` cannot be resolved.
    #[schemars(with = "Option<TrainerPrizeMoneyAbsence>")]
    pub prize_money_absence: Nullable<TrainerPrizeMoneyAbsence>,
    /// Where each group came from.
    pub provenance: Vec<FieldOrigin>,
}

impl TrainerRoster {
    /// Field groups this record's provenance must cover.
    pub const PROVENANCE_GROUPS: &'static [&'static str] =
        &["class_id", "class_name", "name", "party", "prize_money"];
}

/// What kind of one-time encounter an event is.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum EventKind {
    /// Stands in the overworld and is battled where it stands.
    Static,
    /// Handed to the player.
    Gift,
    /// A legendary.
    Legendary,
}

/// A one-time encounter with its prerequisites.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct EventEncounter {
    /// Species.
    pub species: SpeciesId,
    /// Form.
    pub form: FormId,
    /// Static, gift, or legendary.
    pub kind: EventKind,
    /// The level the encounter is at.
    pub level: Level,
    /// Area it happens in, or `null` when the event is not tied to a wild area.
    #[schemars(with = "Option<AreaId>")]
    pub location: Nullable<AreaId>,
    /// Whether it can happen only once.
    pub one_time: bool,
    /// What must be true first.
    pub prerequisites: Vec<Prerequisite>,
    /// Access region containing the event, or explicit `null` if unresolved.
    #[schemars(with = "Option<AccessRegionId>")]
    pub access_region: Nullable<AccessRegionId>,
    /// Where each group came from.
    pub provenance: Vec<FieldOrigin>,
}

impl EventEncounter {
    /// Field groups this record's provenance must cover.
    pub const PROVENANCE_GROUPS: &'static [&'static str] = &[
        "species",
        "kind",
        "level",
        "location",
        "one_time",
        "prerequisites",
        "access_region",
    ];
}

/// A parsed dataset: one hack, its fact families, and their schema version.
impl Dataset {
    /// Parse a dataset document, rejecting an unsupported schema version before
    /// any other value is read.
    ///
    /// A consumer's first question is which schema it is holding, so the
    /// version is answered from a probe that carries nothing else. Parsing the
    /// whole document first would report a range error in a document whose
    /// version is not supported at all, which sends the reader to the wrong
    /// problem — and a consumer that parsed first would have read values from a
    /// schema it does not implement.
    ///
    /// # Errors
    ///
    /// Returns [`crate::error::ConformanceError::SchemaVersion`] when the
    /// declared version is one this build does not implement, and
    /// [`crate::error::ConformanceError::Type`] when the document does not
    /// conform to the schema's types.
    pub fn parse(text: &str) -> Result<Self, crate::error::ConformanceError> {
        /// A lightweight probe reads the declared version before full parsing.
        #[derive(Deserialize)]
        struct VersionProbe {
            /// Version identifier declared by the document.
            schema_version: SchemaVersion,
        }

        let probe: VersionProbe =
            serde_json::from_str(text).map_err(|source| crate::error::ConformanceError::Type {
                path: "dataset".to_owned(),
                source,
            })?;
        let supported = SchemaVersion::SUPPORTED;
        if !supported.accepts(probe.schema_version) {
            return Err(crate::error::ConformanceError::SchemaVersion {
                found: probe.schema_version.to_string(),
                expected: supported.to_string(),
            });
        }
        serde_json::from_str(text).map_err(|source| crate::error::ConformanceError::Type {
            path: "dataset".to_owned(),
            source,
        })
    }
}

/// The whole dataset: one hack, every promised fact family, and the version
/// that fixes their shape.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Dataset {
    /// Schema version this document conforms to.
    pub schema_version: SchemaVersion,
    /// Who produced it.
    pub producer: Producer,
    /// Which ROM it came from.
    pub game: GameIdentity,
    /// Pinned Bulbapedia category inventory and verified page identities.
    pub location_catalog: LocationCatalog,
    /// Pinned `Pokemon Locations.pdf` blocks and explicit crosswalk bindings.
    pub guide_locations: GuideLocations,
    /// One record per map area.
    pub areas: Vec<AreaRecord>,
    /// Connected tile regions within each map area.
    pub access_regions: Vec<AccessRegion>,
    /// Traversable transitions between access regions.
    pub access_transitions: Vec<AccessTransition>,
    /// One record per species and form.
    pub species: Vec<SpeciesFact>,
    /// The ability table.
    pub abilities: Vec<AbilityFact>,
    /// The move table.
    pub moves: Vec<MoveFact>,
    /// The item table.
    pub items: Vec<ItemFact>,
    /// The machine table: the move each TM and HM teaches.
    pub machines: Vec<MachineFact>,
    /// One record per species and form.
    pub learnsets: Vec<Learnset>,
    /// One record per area.
    pub encounters: Vec<EncounterArea>,
    /// Headbutt tables for each area, separated into groups A, B, and C.
    pub headbutt_encounters: Vec<HeadbuttEncounterArea>,

    /// Per-area encounter-method placement in access regions.
    pub encounter_placements: Vec<EncounterPlacement>,
    /// One record per evolution gate.
    pub evolution_gates: Vec<EvolutionGate>,
    /// One record per item location.
    pub item_locations: Vec<ItemLocation>,
    /// One record per trainer.
    pub trainers: Vec<TrainerRoster>,
    /// One record per one-time encounter.
    pub event_encounters: Vec<EventEncounter>,
    /// Area-to-area traversal facts.
    pub area_connections: Vec<AreaConnection>,
    /// Placed trainer battle occurrences.
    pub battle_occurrences: Vec<BattleOccurrence>,
    /// Separately sourced badge receipt events.
    pub badge_receipts: Vec<BadgeReceipt>,
    /// Sourced item acquisition facts.
    pub item_acquisitions: Vec<ItemAcquisition>,
}
/// Declare the dataset's exhaustively destructured record families.
macro_rules! dataset_families {
    ($(($variant:ident, $field:ident $(.$nested:ident)?, $record:ty)),+ $(,)?) => {
        /// One dataset family, borrowed from its owning dataset.
        #[derive(Debug, Clone, Copy)]
        pub enum DatasetFamily<'a> {
            $(
                /// A borrowed record slice for this family.
                $variant(&'a [$record]),
            )+
        }

        impl DatasetFamily<'_> {
            /// Number of records in this family.
            #[must_use]
            pub const fn record_count(self) -> usize {
                match self {
                    $(Self::$variant(records) => records.len(),)+
                }
            }
        }

        impl Dataset {
            /// Every record family, in conformance diagnostic order.
            pub fn families(&self) -> impl Iterator<Item = DatasetFamily<'_>> {
                [
                    $(DatasetFamily::$variant(self.$field$(.$nested)?.as_slice()),)+
                ]
                .into_iter()
            }
        }
    };
}

dataset_families![
    (Areas, areas, AreaRecord),
    (LocationPages, location_catalog.pages, LocationPage),
    (
        GuideBindings,
        guide_locations.bindings,
        GuideLocationBinding
    ),
    (AccessRegions, access_regions, AccessRegion),
    (AccessTransitions, access_transitions, AccessTransition),
    (Species, species, SpeciesFact),
    (Abilities, abilities, AbilityFact),
    (Moves, moves, MoveFact),
    (Learnsets, learnsets, Learnset),
    (Encounters, encounters, EncounterArea),
    (
        HeadbuttEncounters,
        headbutt_encounters,
        HeadbuttEncounterArea
    ),
    (
        EncounterPlacements,
        encounter_placements,
        EncounterPlacement
    ),
    (EvolutionGates, evolution_gates, EvolutionGate),
    (ItemLocations, item_locations, ItemLocation),
    (Trainers, trainers, TrainerRoster),
    (EventEncounters, event_encounters, EventEncounter),
    (Items, items, ItemFact),
    (Machines, machines, MachineFact),
    (AreaConnections, area_connections, AreaConnection),
    (BattleOccurrences, battle_occurrences, BattleOccurrence),
    (BadgeReceipts, badge_receipts, BadgeReceipt),
    (ItemAcquisitions, item_acquisitions, ItemAcquisition),
];
