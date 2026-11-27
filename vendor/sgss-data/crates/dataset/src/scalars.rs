//! Validated scalar quantities.
//!
//! Each quantity has exactly one representation and one range, and its
//! constructor is the only way to make one. Deserialization routes through the
//! same constructor (`#[serde(try_from = "u64")]`), so an out-of-range number
//! in a dataset fails at parse with the quantity named — there is no second
//! validation path to keep in step.
//!
//! Range policy: a numeric quantity's bound is a byte width, a bit width, a
//! closed enumeration, or a value a shipped document states. It is never
//! guessed. Where the real bound is a table length, the type states its
//! structural bound and the extractor checks the table — the same reason a
//! field with no source has no place in the schema.

use serde::Deserialize;
use serde::Serialize;

use crate::error::{ConformanceError, Range};

/// Declare a bounded integer quantity with one constructor and one range.
macro_rules! bounded {
    ($(#[$doc:meta])* $name:ident, $underlying:ty, $min:literal, $max:literal, $quantity:literal) => {
        $(#[$doc])*
        #[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize, schemars::JsonSchema)]
        #[serde(try_from = "u64", into = "u64")]
        #[schemars(with = "u64")]
        pub struct $name($underlying);

        impl $name {
            /// Smallest value this quantity admits.
            pub const MIN: $underlying = $min;
            /// Largest value this quantity admits.
            pub const MAX: $underlying = $max;
            /// The range this quantity admits.
            pub const RANGE: Range = Range::new($min, $max);

            /// The value, as its underlying integer.
            #[must_use]
            pub const fn get(self) -> $underlying {
                self.0
            }
        }

        impl TryFrom<u64> for $name {
            type Error = ConformanceError;

            fn try_from(value: u64) -> Result<Self, Self::Error> {
                if !($min..=$max).contains(&value) {
                    return Err(ConformanceError::Range {
                        quantity: $quantity,
                        value,
                        range: Self::RANGE,
                    });
                }
                let narrowed = <$underlying>::try_from(value).map_err(|_| ConformanceError::Range {
                    quantity: $quantity,
                    value,
                    range: Self::RANGE,
                })?;
                Ok(Self(narrowed))
            }
        }

        impl From<$name> for u64 {
            fn from(value: $name) -> Self {
                u64::from(value.0)
            }
        }
    };
}

bounded!(
    /// National Pokédex number. The shipped `Pokemon Changes` document is keyed
    /// `#001` through `#493`, so 493 is the hack's last species.
    SpeciesId,
    u16,
    1,
    493,
    "SpeciesId"
);

bounded!(
    /// Form index within a species.
    ///
    /// Zero is the default form, and the stored form field is five bits, so 31
    /// is the bound the source can encode; a wider byte would publish values no
    /// extraction can produce.
    FormId,
    u16,
    0,
    31,
    "FormId"
);

bounded!(
    /// Move identity.
    ///
    /// Zero is not a move: a party slot with no assigned move is an absent
    /// entry, not a zero, so the sentinel the game stores is not representable
    /// here. A level-up entry's move is nine bits wide in the learnset archive,
    /// so 511 is the bound the source can encode.
    MoveId,
    u16,
    1,
    511,
    "MoveId"
);

bounded!(
    /// A Pokémon's beauty, the contest condition one evolution gate compares.
    ///
    /// The gate stores a threshold and the game holds the condition in one byte
    /// per stat, which a value of 170 — the shipped threshold for Feebas — can
    /// only occupy unsigned; 255 is therefore the bound the source can encode.
    /// Zero is a threshold, not an absence: a gate that admits any beauty says
    /// so, and the hack's own record holds zero where the base game holds 170.
    BeautyValue,
    u8,
    0,
    255,
    "BeautyValue"
);

bounded!(
    /// Ability identity.
    ///
    /// The personal-data record stores each ability slot as a byte, so 255 is
    /// the structural ceiling; the table's real length is checked by the
    /// extractor against the archive.
    AbilityId,
    u16,
    1,
    255,
    "AbilityId"
);

bounded!(
    /// Item identity.
    ///
    /// Zero is not an item: a slot holding nothing is `null`, never `0`, so the
    /// game's sentinel is not representable here.
    ItemId,
    u16,
    1,
    65535,
    "ItemId"
);

bounded!(
    /// A map zone's identity, which the game stores as a 16-bit zone number.
    ///
    /// The decompilation's zone table runs from 0 to 539, so a byte would not
    /// hold it; the extractor checks the value against that table, and a
    /// consumer may treat the table's range as the domain it must accept.
    AreaId,
    u16,
    0,
    65535,
    "AreaId"
);
bounded!(
    /// A traversable access-graph zone identity.
    ///
    /// Zone zero is the ROM's no-zone placeholder, not a physical access
    /// region. Other zone existence is checked against the area's family.
    AccessAreaId,
    u16,
    1,
    65535,
    "AccessAreaId"
);

bounded!(
    /// Position of a slot within one encounter method's table. Zero is the
    /// first slot; a byte bounds the table.
    SlotIndex,
    u16,
    0,
    255,
    "SlotIndex"
);

bounded!(
    /// Number of normal or special trees declared in a Headbutt member, stored as a halfword.
    HeadbuttTreeCount,
    u16,
    0,
    65535,
    "HeadbuttTreeCount"
);

bounded!(
    /// Position in a Headbutt table, which has six source slots.
    HeadbuttSlotIndex,
    u8,
    0,
    5,
    "HeadbuttSlotIndex"
);

bounded!(
    /// A level. The game's cap is 100, and the shipped `Special Event Guide`
    /// states fixed encounter levels well inside it.
    Level,
    u16,
    1,
    100,
    "Level"
);

bounded!(
    /// An encounter rate in basis points of one percent. `10_000` is 100.00%,
    /// which is the whole and therefore the ceiling.
    RateBasisPoints,
    u16,
    0,
    10_000,
    "RateBasisPoints"
);

bounded!(
    /// A base stat or a stat floor. Base stats are bytes in the personal-data
    /// record, and zero is not a base stat any species has.
    StatValue,
    u16,
    1,
    255,
    "StatValue"
);

bounded!(
    /// A species' base experience yield: what defeating it is worth.
    ///
    /// The personal-data record stores it as a byte, and zero is never a yield,
    /// so the bound is structural. It is a species field because the shipped
    /// `Pokemon Changes` document states it per species and a consumer building
    /// an experience curve needs it; it is not an aggregate of anything else.
    BaseExperience,
    u16,
    1,
    255,
    "BaseExperience"
);

bounded!(
    /// A move's base power.
    ///
    /// The range admits zero because a consumer declared that its domain does,
    /// and the extraction never publishes one: a move that has no base power —
    /// a status move, or one of the moves whose damage comes from the level, the
    /// target's weight, or the user's health — is stated as absent, so a
    /// consumer never reads a marker as a damage of one.
    Power,
    u16,
    0,
    255,
    "Power"
);

bounded!(
    /// A move's accuracy, in percent. A move that cannot miss has no accuracy,
    /// which is a `null` and not a zero: the two mean different things in a
    /// battle.
    AccuracyPercent,
    u16,
    1,
    100,
    "AccuracyPercent"
);

bounded!(
    /// A move's base PP. PP is a byte in the move record and zero is never a
    /// PP, so the bound is structural; the highest PP any move has is a fact
    /// the move table carries, not a constant this crate can state.
    Pp,
    u16,
    1,
    255,
    "Pp"
);

bounded!(
    /// Trainer identity. Zero is not an identity; the archive's length is
    /// checked by the extractor.
    TrainerId,
    u16,
    1,
    65535,
    "TrainerId"
);
bounded!(
    /// Trainer class id stored in the trainer properties record as one byte.
    TrainerClassId,
    u8,
    0,
    255,
    "TrainerClassId"
);

bounded!(
    /// Trainer prize money in Pokédollars, without player-side item bonuses.
    ///
    /// The greatest structurally expressible base award is a u16 class value
    /// times the level cap (100), the game multiplier (4), and the double-battle
    /// multiplier (2).
    PrizeMoney,
    u32,
    0,
    52_428_000,
    "PrizeMoney"
);

bounded!(
    /// A TM number. The shipped `Important Item Locations` document lists
    /// `TM01` through `TM92`.
    TmNumber,
    u16,
    1,
    92,
    "TmNumber"
);

bounded!(
    /// An HM number. HGSS ships eight.
    HmNumber,
    u16,
    1,
    8,
    "HmNumber"
);

bounded!(
    /// A machine number within its kind.
    ///
    /// The bound is the larger of the two kinds: the games ship ninety-two TMs
    /// and eight HMs, and a machine's kind says which of the two it is, so
    /// ninety-two is the widest a number can be. Zero is not a machine number:
    /// the game's own lookup subtracts the first machine's item id, so the first
    /// machine is index zero and is published as number one.
    MachineNumber,
    u16,
    1,
    92,
    "MachineNumber"
);

bounded!(
    /// Number of items handed out by one acquisition source.
    Quantity,
    u16,
    1,
    65535,
    "Quantity"
);

bounded!(
    /// Price charged by an acquisition source, in its declared currency.
    Price,
    u32,
    0,
    4_294_967_295,
    "Price"
);

bounded!(
    /// Identity of an access region within an area.
    ///
    /// The id is opaque: it is an area-scoped ordinal recomputed from the image
    /// on every producer release, not a stable key. A consumer may resolve it
    /// against the document that states it but must never persist it across
    /// releases.
    AccessRegionId,
    u32,
    0,
    4_294_967_295,
    "AccessRegionId"
);

/// A pinned Bulbapedia description of where an area's special Headbutt trees are.
///
/// This is source prose, not a ROM coordinate or inferred route.
#[derive(
    Debug, Clone, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize, schemars::JsonSchema,
)]
#[serde(try_from = "String", into = "String")]
#[schemars(with = "String")]
pub struct TreeLocation(String);

impl TreeLocation {
    /// Longest published description, in Unicode scalar values.
    pub const MAX_CHARS: usize = 256;

    /// Construct a bounded location description.
    ///
    /// # Errors
    ///
    /// Returns a conformance error when the description is empty, longer than
    /// [`Self::MAX_CHARS`], starts or ends with whitespace (including U+FEFF,
    /// which `JavaScript` trimming also removes), or contains a control character.
    pub fn new(value: String) -> Result<Self, ConformanceError> {
        let edge = |character: char| character.is_whitespace() || character == '\u{feff}';
        let well_formed = !value.is_empty()
            && value.chars().count() <= Self::MAX_CHARS
            && !value.starts_with(edge)
            && !value.ends_with(edge)
            && !value.chars().any(char::is_control);
        if !well_formed {
            return Err(ConformanceError::Text {
                quantity: "TreeLocation",
                value,
                expected: "1 to 256 characters without surrounding whitespace or control characters",
            });
        }
        Ok(Self(value))
    }

    /// The exact source wording.
    #[must_use]
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

impl TryFrom<String> for TreeLocation {
    type Error = ConformanceError;

    fn try_from(value: String) -> Result<Self, Self::Error> {
        Self::new(value)
    }
}

impl From<TreeLocation> for String {
    fn from(value: TreeLocation) -> Self {
        value.0
    }
}
/// A field that must be present in the JSON and may hold `null`.
///
/// `Option<T>` is not enough. Serde's derive handles a missing `Option` field
/// by yielding `None`, which makes an absent key and an explicit `null`
/// indistinguishable — a consumer could not tell a document that deliberately
/// states "none" from one whose producer forgot the field. This type keeps the
/// key mandatory: `null` deserializes to `None`, a value deserializes to
/// `Some`, and a missing key is a parse failure naming the field.
///
/// The distinction is not free. A type whose `Deserialize` reaches
/// `deserialize_option` cannot see the difference, because serde answers a
/// missing field with a deserializer that only supports that one method. This
/// type therefore deserializes through a JSON value: the missing key is
/// answered with the field's name, and a present value is handed to the inner
/// type unchanged.
///
/// The JSON and the published schema are unchanged: the type serializes
/// transparently over `Option<T>`, and each field declares
/// `#[schemars(with = "Option<T>")]` so the generated union is the one a plain
/// `Option` would produce.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize)]
#[serde(transparent)]
pub struct Nullable<T>(Option<T>);
/// Deserialize a required JSON field that may explicitly be `null`.
///
/// Missing keys fail during `serde_json::Value` parsing, while explicit `null`
/// maps to `None` and non-null values are parsed as `T`.
pub(crate) fn deserialize_nullable<'de, D, T>(deserializer: D) -> Result<Option<T>, D::Error>
where
    D: serde::Deserializer<'de>,
    T: Deserialize<'de>,
{
    let value = serde_json::Value::deserialize(deserializer)?;
    if value.is_null() {
        return Ok(None);
    }
    T::deserialize(value)
        .map(Some)
        .map_err(|error| <D::Error as serde::de::Error>::custom(error.to_string()))
}

impl<'de, T: Deserialize<'de>> Deserialize<'de> for Nullable<T> {
    fn deserialize<D>(deserializer: D) -> Result<Self, D::Error>
    where
        D: serde::Deserializer<'de>,
    {
        deserialize_nullable(deserializer).map(Self)
    }
}

impl<T> Nullable<T> {
    /// The value, or `None` when the JSON held `null`.
    #[must_use]
    pub fn get(self) -> Option<T> {
        self.0
    }
    /// Borrow the value, or return `None` when the JSON held `null`.
    #[must_use]
    pub const fn as_ref(&self) -> Option<&T> {
        self.0.as_ref()
    }
}

impl<T> From<Option<T>> for Nullable<T> {
    fn from(value: Option<T>) -> Self {
        Self(value)
    }
}

/// Schema view for a required serialized field whose value may be `null`.
///
/// Unlike `Option<T>`, this marker does not make the containing object property
/// optional; it only emits the nullable value schema.
pub(crate) struct NullableSchema<T>(std::marker::PhantomData<T>);

impl<T: schemars::JsonSchema> schemars::JsonSchema for NullableSchema<T> {
    fn schema_name() -> std::borrow::Cow<'static, str> {
        std::borrow::Cow::Owned(format!("Nullable{}", T::schema_name()))
    }

    fn json_schema(generator: &mut schemars::SchemaGenerator) -> schemars::Schema {
        <Option<T> as schemars::JsonSchema>::json_schema(generator)
    }
}

/// Every bounded quantity's published range, keyed by the type name that
/// appears in the generated schema.
///
/// Schema generation uses these bounds, so consumers see the range each
/// constructor enforces. Every published integer definition must appear here.
pub const BOUNDED_QUANTITIES: &[(&str, Range)] = &[
    ("SpeciesId", SpeciesId::RANGE),
    ("FormId", FormId::RANGE),
    ("MoveId", MoveId::RANGE),
    ("AbilityId", AbilityId::RANGE),
    ("ItemId", ItemId::RANGE),
    ("AreaId", AreaId::RANGE),
    ("AccessRegionId", AccessRegionId::RANGE),
    ("AccessAreaId", AccessAreaId::RANGE),
    ("SlotIndex", SlotIndex::RANGE),
    ("HeadbuttTreeCount", HeadbuttTreeCount::RANGE),
    ("HeadbuttSlotIndex", HeadbuttSlotIndex::RANGE),
    ("Level", Level::RANGE),
    ("RateBasisPoints", RateBasisPoints::RANGE),
    ("StatValue", StatValue::RANGE),
    ("BeautyValue", BeautyValue::RANGE),
    ("BaseExperience", BaseExperience::RANGE),
    ("Power", Power::RANGE),
    ("AccuracyPercent", AccuracyPercent::RANGE),
    ("Pp", Pp::RANGE),
    ("TrainerId", TrainerId::RANGE),
    ("TmNumber", TmNumber::RANGE),
    ("HmNumber", HmNumber::RANGE),
    ("MachineNumber", MachineNumber::RANGE),
    ("Quantity", Quantity::RANGE),
    ("Price", Price::RANGE),
    ("TrainerClassId", TrainerClassId::RANGE),
    ("PrizeMoney", PrizeMoney::RANGE),
];

/// Four ASCII uppercase letters or digits — the shape a game code has.
pub const GAME_CODE_PATTERN: &str = "^[A-Z0-9]{4}$";

/// Three dot-separated numbers — the shape a schema version has.
pub const SCHEMA_VERSION_PATTERN: &str = "^[0-9]+\\.[0-9]+\\.[0-9]+$";

/// Sixty-four lowercase hexadecimal characters — a canonical SHA-256 digest.
pub const SHA256_PATTERN: &str = "^[0-9a-f]{64}$";

/// No control character anywhere and no whitespace (including U+FEFF) at
/// either end — the [`TreeLocation`] text rule; its length bounds are
/// published separately as `minLength`/`maxLength`.
pub const TREE_LOCATION_PATTERN: &str =
    "^[^\\s\\uFEFF\\p{Cc}](?:[^\\p{Cc}]*[^\\s\\uFEFF\\p{Cc}])?$";

/// String quantities whose shape the published schema states as a pattern.
///
/// The pattern is the constructor's rule written in the one regular-expression
/// form a consumer's validator can use, so a document that fails the pattern
/// fails this crate's parser for the same reason.
pub const PATTERNED_QUANTITIES: &[(&str, &str)] = &[
    ("GameCode", GAME_CODE_PATTERN),
    ("SchemaVersion", SCHEMA_VERSION_PATTERN),
    ("Sha256Digest", SHA256_PATTERN),
    ("TreeLocation", TREE_LOCATION_PATTERN),
];

/// A Pokémon's elemental type, as Gen 4 knows them.
///
/// Gen 4 is before the Fairy type, and the shipped `Pokemon Changes` document
/// states type changes in this vocabulary. The set is closed, so a value
/// outside it cannot be expressed at all.
///
/// The one non-elemental type the games ship is here too, because the ROM
/// stores it: Curse is typed `???`, which has no effect on the type chart but is
/// still a fact about the move. A vocabulary that left it out could not describe
/// that move at all.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum TypeId {
    /// Normal.
    Normal,
    /// Fighting.
    Fighting,
    /// Flying.
    Flying,
    /// Poison.
    Poison,
    /// Ground.
    Ground,
    /// Rock.
    Rock,
    /// Bug.
    Bug,
    /// Ghost.
    Ghost,
    /// Steel.
    Steel,
    /// The non-elemental `???` type, which Curse carries and the type chart
    /// does not list.
    Unknown,
    /// Fire.
    Fire,
    /// Water.
    Water,
    /// Grass.
    Grass,
    /// Electric.
    Electric,
    /// Psychic.
    Psychic,
    /// Ice.
    Ice,
    /// Dragon.
    Dragon,
    /// Dark.
    Dark,
}

/// A species' experience curve, one of the eight growth tables the game ships.
///
/// The archive holds eight tables; six are the curves the games use, and the
/// enum carries exactly those six rather than admitting the two spare slots.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum GrowthRate {
    /// Fast.
    Fast,
    /// Medium fast.
    MediumFast,
    /// Medium slow.
    MediumSlow,
    /// Slow.
    Slow,
    /// Erratic.
    Erratic,
    /// Fluctuating.
    Fluctuating,
}

/// Which half of a day an encounter table applies to.
///
/// The shipped `Pokemon Locations` document splits grass, cave, and building
/// slots into `Morning`/`Day` and `Night`, and gives one undivided list for surf
/// and rods. `All` records the second case: the source states no split, which
/// is a fact, and is not the same as a split that was not recorded.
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
pub enum TimeOfDay {
    /// The morning slot set.
    Morning,
    /// The day slot set.
    Day,
    /// The night slot set.
    Night,
    /// One set covering every time of day.
    All,
}

/// How an encounter is triggered.
///
/// Headbutt-tree tables use separate group names, so they are represented by
/// `headbutt_encounters` rather than this map-wide method vocabulary.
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
pub enum EncounterMethod {
    /// Tall grass.
    Grass,
    /// Cave floor.
    Cave,
    /// Building floor.
    Building,
    /// Surfing.
    Surf,
    /// Rock Smash.
    RockSmash,
    /// Old Rod.
    OldRod,
    /// Good Rod.
    GoodRod,
    /// Super Rod.
    SuperRod,
    /// A ground encounter replaced by the swarm ground overlay.
    Swarm,
    /// A Surf slot replaced by the swarm Surf overlay.
    SurfSwarm,
    /// Good Rod and Super Rod slots replaced by the night-fishing overlay.
    NightFishing,
    /// The Wednesday radio channel's overlay.
    MeridianSound,
    /// The Thursday radio channel's overlay.
    PastoralSound,
}

/// One of the three Headbutt encounter tables.
///
/// `C` is the special-tree table that the decompilation stores as `MonsDatD`;
/// the published A/B/C labels follow the Generation IV table in the
/// Headbutt-tree reference.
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
pub enum HeadbuttGroup {
    /// Normal-tree encounter table A.
    A,
    /// Normal-tree encounter table B.
    B,
    /// Special-tree encounter table; `MonsDatD` in the ROM.
    C,
}

/// The sex an evolution gate applies to.
///
/// The game's own evolution codes separate four gates by sex: a level-up that
/// only a female reaches, one only a male does, and the two item uses that only
/// one sex can perform. The discriminator is part of the gate, not of the
/// species, so it is stated rather than folded into the method.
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
pub enum Sex {
    /// Only a male evolves through this gate.
    Male,
    /// Only a female evolves through this gate.
    Female,
}

/// How an evolution gate compares two stats.
///
/// The three codes are Tyrogue's: one gate for each way its attack can stand
/// against its defense, and each leads to a different species.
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
pub enum StatRelation {
    /// Attack above defense.
    AttackAboveDefense,
    /// Attack equal to defense.
    AttackEqualsDefense,
    /// Attack below defense.
    AttackBelowDefense,
}

/// The place a level-up gate requires.
///
/// Three codes name a site rather than a level, and each is witnessed by the
/// species it leads to: the two that need a magnetic field, and the two that
/// need a moss rock and an ice rock. The record states no site of its own, so
/// the code is the site.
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
pub enum EvolutionSite {
    /// A magnetic field, where Magneton and Nosepass evolve.
    MagneticField,
    /// A moss rock, where Eevee becomes Leafeon.
    MossRock,
    /// An ice rock, where Eevee becomes Glaceon.
    IceRock,
}

/// Which of the game's two personality tests a gate applies.
///
/// Wurmple holds both codes: its own personality value decides which of the two
/// cases it falls into, and each case leads to a different species.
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
pub enum PersonalityTest {
    /// The first test.
    First,
    /// The second test.
    Second,
}

/// A badge, in the order the game awards them.
///
/// The shipped `Special Event Guide` states requirements as badges by name, so
/// the vocabulary is the sixteen names rather than an integer.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum BadgeId {
    /// Zephyr Badge, Violet City.
    Zephyr,
    /// Hive Badge, Azalea Town.
    Hive,
    /// Plain Badge, Goldenrod City.
    Plain,
    /// Fog Badge, Ecruteak City.
    Fog,
    /// Storm Badge, Cianwood City.
    Storm,
    /// Mineral Badge, Olivine City.
    Mineral,
    /// Glacier Badge, Mahogany Town.
    Glacier,
    /// Rising Badge, Blackthorn City.
    Rising,
    /// Boulder Badge, Pewter City.
    Boulder,
    /// Cascade Badge, Cerulean City.
    Cascade,
    /// Thunder Badge, Vermilion City.
    Thunder,
    /// Rainbow Badge, Celadon City.
    Rainbow,
    /// Soul Badge, Fuchsia City.
    Soul,
    /// Marsh Badge, Saffron City.
    Marsh,
    /// Volcano Badge, Cinnabar Island.
    Volcano,
    /// Earth Badge, Viridian City.
    Earth,
}

/// A four-character game code from a ROM header, such as `IPKE`.
#[derive(Debug, Clone, PartialEq, Eq, Hash, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(try_from = "String", into = "String")]
pub struct GameCode(String);

impl GameCode {
    /// Number of characters in an NDS game code.
    pub const LENGTH: usize = 4;

    /// Read the four characters, if they are a well-formed game code.
    ///
    /// # Errors
    ///
    /// Returns [`ConformanceError::Text`] when the value is not exactly four
    /// ASCII uppercase letters or digits — the alphabet retail and hacked
    /// headers use.
    pub fn new(value: &str) -> Result<Self, ConformanceError> {
        let count = value.chars().count();
        let well_formed = count == Self::LENGTH
            && value
                .chars()
                .all(|character| character.is_ascii_uppercase() || character.is_ascii_digit());
        if !well_formed {
            return Err(ConformanceError::Text {
                quantity: "GameCode",
                value: value.to_owned(),
                expected: "exactly four ASCII uppercase letters or digits, such as IPKE",
            });
        }
        Ok(Self(value.to_owned()))
    }

    /// The code as text.
    #[must_use]
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

impl TryFrom<String> for GameCode {
    type Error = ConformanceError;

    fn try_from(value: String) -> Result<Self, Self::Error> {
        Self::new(&value)
    }
}

impl From<GameCode> for String {
    fn from(value: GameCode) -> Self {
        value.0
    }
}

/// A lowercase SHA-256 digest of a byte sequence.
#[derive(Debug, Clone, PartialEq, Eq, Hash, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(try_from = "String", into = "String")]
pub struct Sha256Digest(String);

impl Sha256Digest {
    /// Construct a digest from its canonical hexadecimal form.
    ///
    /// # Errors
    ///
    /// Returns [`ConformanceError::Text`] unless the value contains exactly 64
    /// lowercase hexadecimal characters.
    pub fn new(value: &str) -> Result<Self, ConformanceError> {
        if value.len() != 64
            || !value
                .bytes()
                .all(|byte| byte.is_ascii_digit() || (b'a'..=b'f').contains(&byte))
        {
            return Err(ConformanceError::Text {
                quantity: "Sha256Digest",
                value: value.to_owned(),
                expected: "exactly 64 lowercase hexadecimal characters",
            });
        }
        Ok(Self(value.to_owned()))
    }

    /// Format a SHA-256 byte array as canonical lowercase hexadecimal.
    #[must_use]
    pub fn from_bytes(bytes: [u8; 32]) -> Self {
        let mut value = String::with_capacity(64);
        for byte in bytes {
            value.push(char::from(Self::hex_digit(byte >> 4)));
            value.push(char::from(Self::hex_digit(byte & 0x0f)));
        }
        Self(value)
    }

    /// Encode one four-bit value as a lowercase hexadecimal byte.
    const fn hex_digit(nibble: u8) -> u8 {
        if nibble < 10 {
            nibble.saturating_add(b'0')
        } else {
            nibble.saturating_add(87)
        }
    }

    /// The canonical hexadecimal representation.
    #[must_use]
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

impl TryFrom<String> for Sha256Digest {
    type Error = ConformanceError;

    fn try_from(value: String) -> Result<Self, Self::Error> {
        Self::new(&value)
    }
}

impl From<Sha256Digest> for String {
    fn from(value: Sha256Digest) -> Self {
        value.0
    }
}

/// The crate's scalar invariants, exercised where a boundary is worth pinning.
#[cfg(test)]
mod tests {
    use super::{
        AccessRegionId, GameCode, Level, RateBasisPoints, Sha256Digest, SpeciesId, TreeLocation,
        deserialize_nullable,
    };

    #[test]
    fn deserialize_nullable_handles_null_values_and_missing_keys() -> Result<(), serde_json::Error>
    {
        #[derive(serde::Deserialize)]
        struct Required {
            #[serde(deserialize_with = "deserialize_nullable")]
            field: Option<String>,
        }

        let absent = serde_json::from_str::<Required>(r#"{"field":null}"#)?;
        assert_eq!(absent.field, None);

        let present = serde_json::from_str::<Required>(r#"{"field":"item"}"#)?;
        assert_eq!(present.field.as_deref(), Some("item"));

        let missing = serde_json::from_str::<Required>(r#"{"other":1}"#);
        assert!(missing.is_err_and(|error| error.to_string().contains("field")));
        Ok(())
    }

    #[test]
    fn tree_location_keeps_its_on_points_and_rejects_its_off_points() {
        // Two-byte characters: a byte-length implementation rejects the on-point.
        let longest = "é".repeat(TreeLocation::MAX_CHARS);
        for accepted in ["x", "north-west corner", longest.as_str()] {
            assert!(
                TreeLocation::new(accepted.to_owned())
                    .is_ok_and(|value| value.as_str() == accepted),
                "{accepted:?} was rejected"
            );
        }
        let overlong = format!("{longest}é");
        for rejected in [
            "",
            " x",
            "x ",
            "\u{feff}x",
            "x\n",
            "a\u{7}b",
            overlong.as_str(),
        ] {
            assert!(
                TreeLocation::new(rejected.to_owned()).is_err(),
                "{rejected:?} was accepted"
            );
        }
        assert!(serde_json::from_str::<TreeLocation>("\"\"").is_err());
    }
    #[test]
    fn admits_both_ends_of_a_quantitys_range() {
        assert!(SpeciesId::try_from(1).is_ok());
        assert!(SpeciesId::try_from(493).is_ok());
        assert!(Level::try_from(100).is_ok());
        assert!(RateBasisPoints::try_from(0).is_ok());
        assert!(RateBasisPoints::try_from(10_000).is_ok());
    }

    #[test]
    fn access_region_ids_are_checked_u32_values() -> Result<(), Box<dyn std::error::Error>> {
        let max = AccessRegionId::try_from(u64::from(u32::MAX))?;
        assert_eq!(max.get(), u32::MAX);
        assert!(AccessRegionId::try_from(4_294_967_296).is_err());
        assert_eq!(serde_json::from_str::<AccessRegionId>("4294967295")?, max);
        assert!(serde_json::from_str::<AccessRegionId>("4294967296").is_err());
        Ok(())
    }

    #[test]
    fn rejects_one_step_past_either_end() {
        assert!(SpeciesId::try_from(0).is_err());
        assert!(SpeciesId::try_from(494).is_err());
        assert!(Level::try_from(0).is_err());
        assert!(Level::try_from(101).is_err());
        assert!(RateBasisPoints::try_from(10_001).is_err());
    }

    #[test]
    fn a_game_code_is_four_upper_alphanumerics() {
        assert!(GameCode::new("IPKE").is_ok());
        assert!(GameCode::new("IPGE").is_ok());
        assert!(GameCode::new("IPK").is_err());
        assert!(GameCode::new("IPKE5").is_err());
        assert!(GameCode::new("ipke").is_err());
        assert!(GameCode::new("IPK\0").is_err());
    }

    #[test]
    fn sha256_digest_is_canonical_and_round_trips() -> Result<(), Box<dyn std::error::Error>> {
        let digest = Sha256Digest::from_bytes([0xab; 32]);
        assert_eq!(digest.as_str(), "ab".repeat(32));
        assert_eq!(Sha256Digest::new(digest.as_str())?, digest);
        assert!(Sha256Digest::new(&"AB".repeat(32)).is_err());
        assert!(Sha256Digest::new("abc").is_err());
        let json = serde_json::to_string(&digest)?;
        assert_eq!(serde_json::from_str::<Sha256Digest>(&json)?, digest);
        Ok(())
    }
}
