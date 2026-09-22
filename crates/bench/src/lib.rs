//! Prototype harness for the SGSS Atlas response-encoding decision.
//!
//! The map API answers with a list of areas, each carrying a fixed number of
//! encounter slots. This crate holds the synthetic payload shape used to
//! compare encoding strategies, so the choice can be made from measurements
//! instead of intuition. See `docs/knowledge/decisions/` for the decision this
//! prototype feeds.
//!
//! Encounter rates are stored as basis points (`u16`, 1/100 of a percent)
//! rather than floating point, so the payload is exactly representable and the
//! crate stays free of float arithmetic.

use serde::Serialize;

/// Number of encounter slots carried by one area in the synthetic payload.
pub const SLOTS_PER_AREA: usize = 6;

/// Encounter rates are basis points: `1000` is 10.00%.
pub const BASIS_POINTS_PER_PERCENT: u16 = 100;

/// One wild-encounter slot inside an area.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct Slot {
    /// National Pokédex number of the species.
    pub species: u16,
    /// Encounter probability in basis points.
    pub rate_bp: u16,
}

/// One area as served to the map.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Area {
    /// Stable area identifier.
    pub id: u16,
    /// Display name.
    pub name: String,
    /// Wild-encounter slots for the area.
    pub slots: Vec<Slot>,
}

/// Build a synthetic payload of `count` areas.
///
/// The shape mirrors the served payload; the values are synthetic and carry no
/// claim about real encounter data.
#[must_use]
pub fn synthetic_areas(count: usize) -> Vec<Area> {
    let mut areas = Vec::with_capacity(count);
    for index in 0..count {
        let species_base = u16::try_from(index).unwrap_or(u16::MAX);
        let mut slots = Vec::with_capacity(SLOTS_PER_AREA);
        for slot in 0..SLOTS_PER_AREA {
            let offset = u16::try_from(slot).unwrap_or(0);
            slots.push(Slot {
                species: species_base.saturating_add(offset),
                rate_bp: BASIS_POINTS_PER_PERCENT.saturating_mul(offset.saturating_add(1)),
            });
        }
        areas.push(Area {
            id: species_base,
            name: format!("Synthetic Area {index}"),
            slots,
        });
    }
    areas
}

/// Strategy A: one `String` for the whole payload, allocated per call.
///
/// # Errors
/// Fails if the payload cannot be serialized.
pub fn encode_whole_string(areas: &[Area]) -> Result<String, serde_json::Error> {
    serde_json::to_string(areas)
}

/// Strategy B: serialize into a caller-owned buffer that is reused across
/// calls, so the allocation is amortized rather than per call.
///
/// # Errors
/// Fails if the payload cannot be serialized.
pub fn encode_into_buffer(
    buffer: &mut Vec<u8>,
    areas: &[Area],
) -> Result<usize, serde_json::Error> {
    buffer.clear();
    serde_json::to_writer(&mut *buffer, areas)?;
    Ok(buffer.len())
}

/// Strategy C: serialize each area on its own and concatenate, the shape a
/// per-record loop produces when it is written without thinking about
/// allocation count.
///
/// # Errors
/// Fails if any record cannot be serialized.
pub fn encode_per_record(areas: &[Area]) -> Result<String, serde_json::Error> {
    let mut body = String::new();
    body.push('[');
    for (index, area) in areas.iter().enumerate() {
        if index > 0 {
            body.push(',');
        }
        body.push_str(&serde_json::to_string(area)?);
    }
    body.push(']');
    Ok(body)
}

#[cfg(test)]
mod tests {
    use super::{
        BASIS_POINTS_PER_PERCENT, SLOTS_PER_AREA, encode_into_buffer, encode_per_record,
        encode_whole_string, synthetic_areas,
    };

    #[test]
    fn every_strategy_produces_the_same_json() {
        let areas = synthetic_areas(8);

        let whole = encode_whole_string(&areas).ok();
        let per_record = encode_per_record(&areas).ok();
        let mut buffer = Vec::new();
        let buffered_len = encode_into_buffer(&mut buffer, &areas).ok();

        assert!(whole.is_some(), "whole-string encoding failed");
        assert_eq!(whole, per_record);
        assert_eq!(buffered_len, Some(buffer.len()));
        assert_eq!(whole.as_deref().map(str::len), Some(buffer.len()));
    }

    #[test]
    fn rates_are_exact_basis_points() {
        let areas = synthetic_areas(1);
        let Some(area) = areas.first() else {
            return;
        };

        assert_eq!(area.slots.len(), SLOTS_PER_AREA);
        for (index, slot) in area.slots.iter().enumerate() {
            let expected = BASIS_POINTS_PER_PERCENT
                .saturating_mul(u16::try_from(index.saturating_add(1)).unwrap_or(u16::MAX));
            assert_eq!(slot.rate_bp, expected);
        }
    }

    #[test]
    fn buffer_encoding_reuses_capacity_across_calls() {
        let areas = synthetic_areas(64);
        let mut buffer = Vec::new();

        let first = encode_into_buffer(&mut buffer, &areas);
        assert!(first.is_ok());
        let capacity = buffer.capacity();
        let second = encode_into_buffer(&mut buffer, &areas);
        assert!(second.is_ok());

        assert_eq!(
            buffer.capacity(),
            capacity,
            "capacity grew on the second call"
        );
    }
}
