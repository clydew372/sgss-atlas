//! Database-to-response projection shared by the area and canonical location handlers: dataset scoping, zone identity, and the joined area-detail read.

use serde::{Deserialize, Serialize};
use serde_json::Value;
use sgss_api::DatasetId;
use sgss_data::model::{EncounterSource, Hack, LocationIdentity, Region};
use sgss_data::provenance::FieldOrigin;
use sgss_data::scalars::{
    AreaId, FormId, HeadbuttGroup, HeadbuttSlotIndex, HeadbuttTreeCount, Level, Nullable,
    RateBasisPoints, SlotIndex, SpeciesId, TreeLocation,
};
use sqlx::FromRow;
use sqlx::types::Json as SqlJson;

use crate::error::ApiError;

/// One explicit dataset selection: the database identity and the hack it must belong to.
#[derive(Debug, Clone, Copy)]
pub(super) struct DatasetScope {
    /// Exact dataset row returned by `/api/datasets`.
    pub(super) dataset_id: DatasetId,
    /// Hack the selected dataset row must carry.
    pub(super) hack: Hack,
}

impl DatasetScope {
    /// Require both halves of a dataset selection, reporting a missing `dataset_id` first.
    pub(super) fn require(
        dataset_id: Option<DatasetId>,
        hack: Option<Hack>,
    ) -> Result<Self, ApiError> {
        let dataset_id = dataset_id.ok_or(ApiError::BadRequest("dataset_id is required"))?;
        let hack = hack.ok_or(ApiError::BadRequest("hack is required"))?;
        Ok(Self { dataset_id, hack })
    }

    /// Reject a stored dataset hack that differs from the selected one.
    pub(super) fn require_hack(self, stored: &str) -> Result<(), ApiError> {
        if stored == self.hack.as_str() {
            Ok(())
        } else {
            Err(ApiError::BadRequest("hack does not match dataset_id"))
        }
    }
}
/// ROM and canonical identity of one zone, shared by index summaries and area detail.
#[derive(Debug, Serialize)]
pub(super) struct ZoneView {
    /// Exact ROM zone identifier.
    id: AreaId,
    /// Display name extracted from the ROM.
    rom_name: String,
    /// Producer region classification.
    region: Region,
    /// Matrix/event resource members selected by the zone.
    rom_map: RomMapView,
    /// Tagged canonical identity state, kept separate from the ROM display name.
    location_identity: LocationIdentity,
    /// Tagged encounter-table source state.
    encounter_source: EncounterSource,
}
/// ROM map resources selected by one zone header.
#[derive(Debug, Serialize)]
struct RomMapView {
    /// ROM matrix archive member.
    matrix_member: u16,
    /// ROM event archive member.
    event_member: u16,
}

/// One area with source status and provenance attached to its identity.
#[derive(Debug, Serialize)]
struct AreaView {
    /// ROM and canonical zone identity.
    #[serde(flatten)]
    zone: ZoneView,
    /// Full producer provenance for area fact groups.
    provenance: Vec<FieldOrigin>,
}

/// One named species/form used by an encounter slot.
#[derive(Debug, Serialize)]
struct SpeciesView {
    /// National Pokédex identity.
    id: SpeciesId,
    /// Producer form id; `name` carries the species/form display string.
    form: FormId,
    /// Producer species/form display string.
    name: String,
    /// Provenance for the displayed name.
    provenance: Value,
}

/// One encounter slot exactly as published by the producer.
#[derive(Debug, Serialize)]
struct SlotView {
    /// Source slot identity within its method table.
    slot: SlotIndex,
    /// Producer encounter method.
    method: String,
    /// Producer time-of-day grouping.
    time_of_day: String,
    /// Slot share in integer basis points, not encounter frequency.
    rate_bp: RateBasisPoints,
    /// Species and form identity/name.
    species: SpeciesView,
    /// Minimum published level.
    min_level: Level,
    /// Maximum published level.
    max_level: Level,
}

/// One published encounter table and all of its slot facts.
#[derive(Debug, Serialize)]
struct EncounterTableView {
    /// Producer provenance for the slot group.
    provenance: Value,
    /// Slots retain their source distinctions; no order is promised.
    slots: Vec<SlotView>,
}
/// Strongly typed database JSONB view of one area's Headbutt encounters.
#[derive(Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct HeadbuttEncountersView {
    /// Number of normal trees declared by the ROM.
    normal_tree_count: HeadbuttTreeCount,
    /// Number of special trees declared by the ROM.
    special_tree_count: HeadbuttTreeCount,
    /// Pinned special-tree description; required and nullable.
    special_tree_location: Nullable<TreeLocation>,
    /// Source provenance for the area's Headbutt table.
    provenance: Value,
    /// Applicable encounter groups, in producer order.
    groups: Vec<HeadbuttGroupView>,
}

/// One applicable Headbutt encounter group.
#[derive(Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct HeadbuttGroupView {
    /// A, B, or C encounter table identity.
    group: HeadbuttGroup,
    /// ROM slot positions in source order.
    slots: Vec<HeadbuttSlotView>,
}

/// One slot in a Headbutt group.
#[derive(Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct HeadbuttSlotView {
    /// Original zero-based position in the six-slot table.
    slot: HeadbuttSlotIndex,
    /// Slot share in integer basis points.
    rate_bp: RateBasisPoints,
    /// Species identity, display name, and name provenance.
    species: HeadbuttSpeciesView,
    /// Lowest encounter level.
    min_level: Level,
    /// Highest encounter level.
    max_level: Level,
}

/// A Headbutt slot's species and producer name evidence.
#[derive(Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct HeadbuttSpeciesView {
    /// National Pokédex identifier.
    id: SpeciesId,
    /// Dataset display name.
    name: String,
    /// Provenance for the displayed name.
    provenance: Value,
}

/// Area detail response. `None` means the producer published no table for it.
#[derive(Debug, Serialize)]
#[expect(
    clippy::redundant_pub_crate,
    reason = "parent-only API visibility; pub is rejected by unreachable_pub"
)]
pub(crate) struct AreaDetail {
    /// Area identity and display facts.
    area: AreaView,
    /// `null` means no encounter record was published; it does not mean none are
    /// possible in the game.
    encounters: Option<EncounterTableView>,
    /// ROM-derived Headbutt tree counts, groups, and slots; null for pre-v10 data.
    headbutt_encounters: Option<HeadbuttEncountersView>,
}
/// Joined area, table, slot, and species row for one constant-query detail read.
#[derive(Debug, FromRow)]
pub(super) struct AreaDetailRow {
    /// Selected dataset's hack spelling.
    dataset_hack: String,
    /// Optional zone id; absent means this dataset does not contain the area.
    area_id: Option<i32>,
    /// Optional ROM display name.
    area_rom_name: Option<String>,
    /// Optional region spelling.
    area_region: Option<String>,
    /// ROM map matrix member.
    rom_matrix_member: Option<i32>,
    /// ROM map event member.
    rom_event_member: Option<i32>,
    /// Tagged canonical identity.
    area_location_identity: Option<SqlJson<Value>>,
    /// Tagged encounter source disposition.
    area_encounter_source: Option<SqlJson<Value>>,
    /// Complete area provenance array.
    area_provenance: Option<SqlJson<Value>>,
    /// Complete encounter-table provenance array, if a table was published.
    encounter_provenance: Option<SqlJson<Value>>,
    /// Grouped ROM-derived Headbutt charts, absent on a pre-v10 dataset.
    headbutt_encounters: Option<SqlJson<HeadbuttEncountersView>>,
    /// Slot identity, absent on the left-join marker row.
    slot_index: Option<i16>,
    /// Method spelling.
    method: Option<String>,
    /// Time-of-day spelling.
    time_of_day: Option<String>,
    /// Integer slot share in basis points.
    rate_bp: Option<i16>,
    /// National Pokédex id.
    species_id: Option<i16>,
    /// Producer form id.
    form_id: Option<i16>,
    /// Lowest level.
    min_level: Option<i16>,
    /// Highest level.
    max_level: Option<i16>,
    /// Species/form display name.
    species_name: Option<String>,
    /// Producer provenance for the displayed species name.
    species_provenance: Option<SqlJson<Value>>,
}
/// Expand to the joined area/table/slot/species query decoded by `AreaDetailRow`.
///
/// The argument is the `areas` join, the only clause that differs between the
/// single-area and page-member reads; `$1` is always the dataset id.
macro_rules! area_detail_sql {
    ($areas_join:literal) => {
        concat!(
            "SELECT d.hack AS dataset_hack,
                    a.area_id, a.rom_name AS area_rom_name, a.region AS area_region,
                    a.rom_matrix_member, a.rom_event_member,
                    a.location_identity AS area_location_identity,
                    a.encounter_source AS area_encounter_source,
                    a.provenance AS area_provenance,
                    t.provenance AS encounter_provenance,
                    (
                        SELECT jsonb_build_object(
                            'normal_tree_count', h.normal_tree_count,
                            'special_tree_count', h.special_tree_count,
                            'special_tree_location', h.special_tree_location,
                            'provenance', h.provenance,
                            'groups', COALESCE((
                                SELECT jsonb_agg(jsonb_build_object(
                                    'group', g.group_name,
                                    'slots', COALESCE((
                                        SELECT jsonb_agg(jsonb_build_object(
                                            'slot', hs.slot_index,
                                            'rate_bp', hs.rate_bp,
                                            'species', jsonb_build_object(
                                                'id', hs.species_id,
                                                'name', hsp.name,
                                                'provenance', hsp.name_provenance
                                            ),
                                            'min_level', hs.min_level,
                                            'max_level', hs.max_level
                                        ) ORDER BY hs.slot_index)
                                        FROM headbutt_slots hs
                                        JOIN species_forms hsp
                                          ON hsp.dataset_id = hs.dataset_id
                                         AND hsp.species_id = hs.species_id
                                         AND hsp.form_id = hs.form_id
                                        WHERE hs.dataset_id = g.dataset_id
                                          AND hs.area_id = g.area_id
                                          AND hs.group_name = g.group_name
                                    ), '[]'::jsonb)
                                ) ORDER BY g.group_name)
                                FROM headbutt_groups g
                                WHERE g.dataset_id = h.dataset_id AND g.area_id = h.area_id
                            ), '[]'::jsonb)
                        )
                        FROM headbutt_encounter_areas h
                        WHERE h.dataset_id = a.dataset_id AND h.area_id = a.area_id
                    ) AS headbutt_encounters,
                    s.slot_index, s.method, s.time_of_day, s.rate_bp,
                    s.species_id, s.form_id, s.min_level, s.max_level,
                    sp.name AS species_name, sp.name_provenance AS species_provenance
             FROM datasets d ",
            $areas_join,
            " LEFT JOIN encounter_tables t
               ON t.dataset_id = a.dataset_id AND t.area_id = a.area_id
             LEFT JOIN encounter_slots s
               ON s.dataset_id = t.dataset_id AND s.area_id = t.area_id
             LEFT JOIN species_forms sp
               ON sp.dataset_id = s.dataset_id
              AND sp.species_id = s.species_id AND sp.form_id = s.form_id
             WHERE d.id = $1"
        )
    };
}

/// One area's rows; the left join keeps the dataset row when the area is absent. `$2` is the area id.
pub(super) const AREA_DETAIL_SQL: &str =
    area_detail_sql!("LEFT JOIN areas a ON a.dataset_id = d.id AND a.area_id = $2");
/// Expand to whether area `a` has at least one ordinary or Headbutt slot: the `has_encounters` contract.
macro_rules! area_has_slots_sql {
    () => {
        "(EXISTS (
             SELECT 1 FROM encounter_slots s
             WHERE s.dataset_id = a.dataset_id AND s.area_id = a.area_id
         ) OR EXISTS (
             SELECT 1 FROM headbutt_slots hs
             WHERE hs.dataset_id = a.dataset_id AND hs.area_id = a.area_id
         ))"
    };
}
pub(super) use area_has_slots_sql;
/// Every listed page member's rows; `$2` is the member area-id array.
pub(super) const PAGE_MEMBER_DETAIL_SQL: &str =
    area_detail_sql!("JOIN areas a ON a.dataset_id = d.id AND a.area_id = ANY($2)");
/// Decode producer JSONB into its strongly typed response value.
pub(super) fn decode_json<T: serde::de::DeserializeOwned>(value: Value) -> Result<T, ApiError> {
    serde_json::from_value(value).map_err(|_| ApiError::Internal)
}

/// Decode producer enum text using the shared wire representation without allocating.
pub(super) fn decode_enum<T: serde::de::DeserializeOwned>(value: &str) -> Result<T, ApiError> {
    T::deserialize(serde::de::value::StrDeserializer::<serde::de::value::Error>::new(value))
        .map_err(|_| ApiError::Internal)
}
/// One area's detail while joined rows are read: identity from the first row, slots from every row.
#[derive(Debug)]
struct PendingAreaDetail {
    /// Area identity and display facts from the first row.
    area: AreaView,
    /// Encounter-table provenance; `None` means no table was published.
    encounter_provenance: Option<Value>,
    /// Grouped Headbutt charts; `None` on a pre-v10 dataset.
    headbutt_encounters: Option<HeadbuttEncountersView>,
    /// Slots collected from every joined row.
    slots: Vec<SlotView>,
}

impl PendingAreaDetail {
    /// Take the area, table, and Headbutt columns from an area's first joined row.
    fn from_first_row(row: &mut AreaDetailRow, slot_capacity: usize) -> Result<Self, ApiError> {
        let headbutt_encounters = row.headbutt_encounters.take().map(|headbutt| headbutt.0);
        let area = area_from_row(row)?;
        let encounter_provenance = row
            .encounter_provenance
            .take()
            .map(|provenance| provenance.0);
        Ok(Self {
            area,
            encounter_provenance,
            headbutt_encounters,
            slots: Vec::with_capacity(slot_capacity),
        })
    }

    /// Append the row's slot unless it is the left-join marker row.
    fn push_slot(&mut self, row: AreaDetailRow) -> Result<(), ApiError> {
        if let Some(slot) = slot_from_row(row)? {
            self.slots.push(slot);
        }
        Ok(())
    }

    /// Close the detail; slots attach only to a published table.
    fn finish(self) -> AreaDetail {
        AreaDetail {
            area: self.area,
            encounters: self
                .encounter_provenance
                .map(|provenance| EncounterTableView {
                    provenance,
                    slots: self.slots,
                }),
            headbutt_encounters: self.headbutt_encounters,
        }
    }
}

/// Assemble one area's detail from its joined rows; every row must carry the selected hack and area.
pub(super) fn area_detail_from_rows(
    rows: Vec<AreaDetailRow>,
    scope: DatasetScope,
) -> Result<AreaDetail, ApiError> {
    let row_count = rows.len();
    let mut rows = rows.into_iter();
    let Some(mut first) = rows.next() else {
        return Err(ApiError::NotFound("dataset not found"));
    };
    scope.require_hack(&first.dataset_hack)?;
    let mut detail = PendingAreaDetail::from_first_row(&mut first, row_count)?;
    let area_id = i32::from(detail.area.zone.id.get());
    detail.push_slot(first)?;
    for row in rows {
        if row.dataset_hack != scope.hack.as_str() || row.area_id != Some(area_id) {
            return Err(ApiError::Internal);
        }
        detail.push_slot(row)?;
    }
    Ok(detail.finish())
}
/// Convert the producer's full area-id range from its PostgreSQL representation.
pub(super) fn area_id_from_database(value: i32) -> Result<AreaId, ApiError> {
    let value = u64::try_from(value).map_err(|_| ApiError::Internal)?;
    AreaId::try_from(value).map_err(|_| ApiError::Internal)
}

/// A ROM matrix member in its PostgreSQL column representation.
pub(super) struct RomMatrixMember(pub(super) i32);

/// A ROM event member in its PostgreSQL column representation.
pub(super) struct RomEventMember(pub(super) i32);

/// Convert the selected ROM matrix/event members; absent columns mean a pre-v9 import.
fn rom_map_from_columns(
    matrix_member: Option<RomMatrixMember>,
    event_member: Option<RomEventMember>,
) -> Result<RomMapView, ApiError> {
    let (Some(RomMatrixMember(matrix_member)), Some(RomEventMember(event_member))) =
        (matrix_member, event_member)
    else {
        return Err(ApiError::CanonicalLocationsUnavailable);
    };
    Ok(RomMapView {
        matrix_member: u16::try_from(matrix_member).map_err(|_| ApiError::Internal)?,
        event_member: u16::try_from(event_member).map_err(|_| ApiError::Internal)?,
    })
}

/// Database columns for one zone's persisted identity, ROM map, and canonical states.
pub(super) struct ZoneColumns<'a> {
    /// Producer area id.
    pub(super) area_id: i32,
    /// ROM display name.
    pub(super) rom_name: String,
    /// Producer region spelling.
    pub(super) region: &'a str,
    /// Selected ROM matrix member; absent on a pre-v9 import.
    pub(super) matrix_member: Option<RomMatrixMember>,
    /// Selected ROM event member; absent on a pre-v9 import.
    pub(super) event_member: Option<RomEventMember>,
    /// Tagged canonical identity; absent on a pre-v9 import.
    pub(super) location_identity: Option<SqlJson<Value>>,
    /// Tagged encounter-table source state; absent on a pre-v9 import.
    pub(super) encounter_source: Option<SqlJson<Value>>,
}
impl ZoneView {
    /// Decode one zone's columns; absent ROM-map or canonical columns mean a pre-v9 import.
    pub(super) fn from_columns(columns: ZoneColumns<'_>) -> Result<Self, ApiError> {
        let rom_map = rom_map_from_columns(columns.matrix_member, columns.event_member)?;
        let (Some(location_identity), Some(encounter_source)) =
            (columns.location_identity, columns.encounter_source)
        else {
            return Err(ApiError::CanonicalLocationsUnavailable);
        };
        Ok(Self {
            id: area_id_from_database(columns.area_id)?,
            rom_name: columns.rom_name,
            region: decode_enum(columns.region)?,
            rom_map,
            location_identity: decode_json(location_identity.0)?,
            encounter_source: decode_json(encounter_source.0)?,
        })
    }
}
/// Build a v9 area response from the first joined row.
fn area_from_row(row: &mut AreaDetailRow) -> Result<AreaView, ApiError> {
    let area_id = row
        .area_id
        .ok_or(ApiError::NotFound("area not found in selected dataset"))?;
    let rom_name = row
        .area_rom_name
        .take()
        .ok_or(ApiError::NotFound("area not found in selected dataset"))?;
    let region = row
        .area_region
        .take()
        .ok_or(ApiError::NotFound("area not found in selected dataset"))?;
    let provenance = row
        .area_provenance
        .take()
        .ok_or(ApiError::NotFound("area not found in selected dataset"))?;
    let zone = ZoneView::from_columns(ZoneColumns {
        area_id,
        rom_name,
        region: &region,
        matrix_member: row.rom_matrix_member.map(RomMatrixMember),
        event_member: row.rom_event_member.map(RomEventMember),
        location_identity: row.area_location_identity.take(),
        encounter_source: row.area_encounter_source.take(),
    })?;
    Ok(AreaView {
        zone,
        provenance: decode_json(provenance.0)?,
    })
}

/// Convert one database slot row, or identify the left-join marker row.
fn slot_from_row(row: AreaDetailRow) -> Result<Option<SlotView>, ApiError> {
    if row.slot_index.is_none()
        && row.method.is_none()
        && row.time_of_day.is_none()
        && row.rate_bp.is_none()
        && row.species_id.is_none()
        && row.form_id.is_none()
        && row.min_level.is_none()
        && row.max_level.is_none()
        && row.species_name.is_none()
        && row.species_provenance.is_none()
    {
        return Ok(None);
    }

    let (
        Some(slot),
        Some(method),
        Some(time_of_day),
        Some(rate_bp),
        Some(species),
        Some(form),
        Some(min_level),
        Some(max_level),
        Some(species_name),
        Some(species_provenance),
    ) = (
        row.slot_index,
        row.method,
        row.time_of_day,
        row.rate_bp,
        row.species_id,
        row.form_id,
        row.min_level,
        row.max_level,
        row.species_name,
        row.species_provenance,
    )
    else {
        return Err(ApiError::Internal);
    };

    Ok(Some(SlotView {
        slot: domain_value(slot)?,
        method,
        time_of_day,
        rate_bp: domain_value(rate_bp)?,
        species: SpeciesView {
            id: domain_value(species)?,
            form: domain_value(form)?,
            name: species_name,
            provenance: species_provenance.0,
        },
        min_level: domain_value(min_level)?,
        max_level: domain_value(max_level)?,
    }))
}

/// Convert a checked PostgreSQL integer into a producer-owned bounded quantity.
fn domain_value<T>(value: i16) -> Result<T, ApiError>
where
    T: TryFrom<u64>,
{
    let value = u64::try_from(value).map_err(|_| ApiError::Internal)?;
    T::try_from(value).map_err(|_| ApiError::Internal)
}
/// Group joined member rows into one independent area detail per page member, in page order.
pub(super) fn member_details_from_rows(
    rows: Vec<AreaDetailRow>,
    hack: Hack,
    area_ids: &[AreaId],
) -> Result<Vec<AreaDetail>, ApiError> {
    let mut member_details = std::collections::HashMap::with_capacity(area_ids.len());
    for mut row in rows {
        if row.dataset_hack != hack.as_str() {
            return Err(ApiError::Internal);
        }
        let area_id = row.area_id.ok_or(ApiError::Internal)?;
        let detail = match member_details.entry(area_id) {
            std::collections::hash_map::Entry::Occupied(entry) => entry.into_mut(),
            std::collections::hash_map::Entry::Vacant(entry) => {
                entry.insert(PendingAreaDetail::from_first_row(&mut row, 0)?)
            }
        };
        detail.push_slot(row)?;
    }
    let mut areas = Vec::with_capacity(area_ids.len());
    for area_id in area_ids {
        let detail = member_details
            .remove(&i32::from(area_id.get()))
            .ok_or(ApiError::Internal)?;
        areas.push(detail.finish());
    }
    if !member_details.is_empty() {
        return Err(ApiError::Internal);
    }
    Ok(areas)
}
