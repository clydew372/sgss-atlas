//! Generation of the committed JSON Schema.
//!
//! The current artifact path and embedded metadata are derived from the
//! supported major version, and the resulting schema is committed because
//! consumers in other repositories read it. It is verified rather than
//! trusted: the gate compares the committed file with a fresh generation, so
//! a hand edit and a forgotten regeneration both fail.

use schemars::SchemaGenerator;
use serde_json::Value;

use crate::error::ConformanceError;
use crate::model::{Dataset, SchemaVersion};

/// Return the repository-relative artifact path for a schema major version.
#[must_use]
pub fn path(major: u16) -> String {
    format!("schema/v{major}/dataset.schema.json")
}

/// Fields that hold `null` when a fact is absent but may never be omitted.
///
/// The generator leaves a nullable property out of its owner's `required` list,
/// because a plain `Option` field may be absent. A [`crate::scalars::Nullable`]
/// field may not: omitting it is a parse failure. The published schema has to
/// say the same thing, or a consumer validating against this document would
/// accept a dataset the producer rejects.
pub const REQUIRED_NULLABLE: &[(&str, &[&str])] = &[
    ("TypePair", &["secondary"]),
    ("AbilitySlots", &["second"]),
    ("MoveFact", &["power", "accuracy"]),
    ("PartyMember", &["held_item"]),
    ("EventEncounter", &["location", "access_region"]),
    ("BattleOccurrence", &["rematch_index", "access_region"]),
    ("ItemLocation", &["access_region"]),
    (
        "ItemAcquisition",
        &["cost", "mutual_exclusion_group", "access_region"],
    ),
    ("BadgeReceipt", &["access_region"]),
    ("TrainerRoster", &["prize_money", "prize_money_absence"]),
    ("EncounterPlacement", &["access_regions"]),
    ("HeadbuttEncounterArea", &["special_tree_location"]),
];

/// Nullable fields owned by the `unknown_gate` condition variant.
const UNKNOWN_GATE_REQUIRED_NULLABLE: &[&str] = &["raw_flag", "raw_variable", "raw_value"];

/// Return the identifier embedded in the schema for a major version.
fn id(major: u16) -> String {
    format!("https://sgss.local/schema/v{major}/dataset.schema.json")
}

/// Return the title embedded in the schema for a major version.
fn title(major: u16) -> String {
    format!("SGSS dataset schema v{major}")
}

/// Generate the schema for [`Dataset`].
///
/// # Errors
///
/// Returns [`ConformanceError::Json`] if the generated document cannot be
/// represented as JSON, which would be a defect in this crate rather than in a
/// dataset.
pub fn generate() -> Result<Value, ConformanceError> {
    let generated = SchemaGenerator::default().into_root_schema_for::<Dataset>();
    let mut value = serde_json::to_value(generated).map_err(|source| ConformanceError::Json {
        path: "generated schema".to_owned(),
        source,
    })?;
    let major = SchemaVersion::SUPPORTED.major;

    if let Value::Object(root) = &mut value {
        root.insert("$id".to_owned(), Value::String(id(major)));
        root.insert("title".to_owned(), Value::String(title(major)));
        root.insert(
            "description".to_owned(),
            Value::String(
                "Facts, schema version, and per-value provenance for one Sacred Gold or \
                 Storm Silver ROM image. No viability, tier, score, ranking, recommended \
                 set, count, or ordering guarantee crosses this boundary."
                    .to_owned(),
            ),
        );
    }
    patch_quantity_ranges(&mut value);
    patch_required_nullable(&mut value);
    patch_condition_required_nullable(&mut value);
    patch_patterns(&mut value);
    patch_integer_bounds(&mut value);
    patch_nullable_section_id_bounds(&mut value);
    patch_location_section_array_bounds(&mut value);
    patch_tree_location_length(&mut value);
    Ok(value)
}

/// Retain each integer's Rust type bound and any narrower field-level bound.
///
/// The generator publishes `format: "uint32"` for a `u32`, but a JSON Schema
/// validator does not enforce that format. Replace it with numeric bounds,
/// intersecting those type limits with constraints declared by the model.
fn patch_integer_bounds(value: &mut Value) {
    match value {
        Value::Object(map) => {
            let is_integer = match map.get("type") {
                Some(Value::String(kind)) => kind == "integer",
                Some(Value::Array(kinds)) => {
                    kinds.iter().any(|kind| kind.as_str() == Some("integer"))
                }
                _ => false,
            };
            if is_integer {
                let format = map.get("format").and_then(Value::as_str).map(str::to_owned);
                if let Some((type_minimum, type_maximum)) = bounds_for_format(format.as_deref()) {
                    map.remove("format");
                    let minimum = map
                        .get("minimum")
                        .and_then(Value::as_i64)
                        .map_or(type_minimum, |declared| declared.max(type_minimum));
                    let maximum = map
                        .get("maximum")
                        .and_then(Value::as_i64)
                        .map_or(type_maximum, |declared| declared.min(type_maximum));
                    map.insert("minimum".to_owned(), Value::from(minimum));
                    map.insert("maximum".to_owned(), Value::from(maximum));
                }
            }
            for child in map.values_mut() {
                patch_integer_bounds(child);
            }
        }
        Value::Array(entries) => {
            for entry in entries {
                patch_integer_bounds(entry);
            }
        }
        _ => {}
    }
}

/// Publish the valid section-key range in every nullable section-ID schema.
fn patch_nullable_section_id_bounds(value: &mut Value) {
    let Some(Value::Object(definitions)) = value.get_mut("$defs") else {
        return;
    };
    let Some(Value::Object(section_id)) = definitions.get_mut("Nullableuint32") else {
        return;
    };
    section_id.insert("minimum".to_owned(), Value::from(1));
    section_id.insert("maximum".to_owned(), Value::from(i64::from(u32::MAX)));
}

/// Require positive keys in the mapped identity's section-id array.
fn patch_location_section_array_bounds(value: &mut Value) {
    let Some(Value::Object(items)) =
        value.pointer_mut("/$defs/LocationIdentity/oneOf/0/properties/section_ids/items")
    else {
        return;
    };
    items.insert("minimum".to_owned(), Value::from(1));
    items.insert("maximum".to_owned(), Value::from(i64::from(u32::MAX)));
}

/// The bounds a JSON Schema `format` names, as signed integers.
fn bounds_for_format(format: Option<&str>) -> Option<(i64, i64)> {
    match format {
        Some("uint8") => Some((0, i64::from(u8::MAX))),
        Some("uint16") => Some((0, i64::from(u16::MAX))),
        Some("uint32") => Some((0, i64::from(u32::MAX))),
        Some("uint64") => Some((0, i64::MAX)),
        Some("int8") => Some((i64::from(i8::MIN), i64::from(i8::MAX))),
        Some("int16") => Some((i64::from(i16::MIN), i64::from(i16::MAX))),
        Some("int32") => Some((i64::from(i32::MIN), i64::from(i32::MAX))),
        Some("int64") => Some((i64::MIN, i64::MAX)),
        _ => None,
    }
}

/// State the shape of each patterned string quantity in its definition.
///
/// The generator emits `{"type": "string"}` for a type that deserializes
/// through a string, which tells a consumer nothing about which strings are
/// accepted. The pattern is the constructor's rule, so the two agree.
fn patch_patterns(schema: &mut Value) {
    let Some(Value::Object(definitions)) = schema.get_mut("$defs") else {
        return;
    };
    for (name, pattern) in crate::scalars::PATTERNED_QUANTITIES {
        let Some(Value::Object(definition)) = definitions.get_mut(*name) else {
            continue;
        };
        definition.insert("pattern".to_owned(), Value::String((*pattern).to_owned()));
    }
}

/// Publish the constructor's length bounds for tree locations.
fn patch_tree_location_length(schema: &mut Value) {
    for pointer in [
        "/$defs/TreeLocation",
        "/$defs/NullableTreeLocation",
        "/$defs/HeadbuttEncounterArea/properties/special_tree_location",
    ] {
        let Some(definition) = schema.pointer_mut(pointer) else {
            continue;
        };
        if let Value::Object(definition) = definition {
            definition.insert("minLength".to_owned(), Value::from(1));
            definition.insert(
                "maxLength".to_owned(),
                Value::from(crate::scalars::TreeLocation::MAX_CHARS),
            );
        }
    }
}

/// Add every nullable field to its record's `required` list, so the document a
/// consumer validates against requires exactly the keys the parser requires.
fn patch_required_nullable(schema: &mut Value) {
    let Some(Value::Object(definitions)) = schema.get_mut("$defs") else {
        return;
    };
    for (record, fields) in REQUIRED_NULLABLE {
        let Some(Value::Object(definition)) = definitions.get_mut(*record) else {
            continue;
        };
        add_required_fields(definition, fields);
    }
}

/// Add the nullable raw values to the object owned by the `unknown_gate` arm.
fn patch_condition_required_nullable(schema: &mut Value) {
    let Some(Value::Object(definitions)) = schema.get_mut("$defs") else {
        return;
    };
    let Some(Value::Object(condition)) = definitions.get_mut("Condition") else {
        return;
    };
    let Some(Value::Array(variants)) = condition.get_mut("oneOf") else {
        return;
    };
    for variant in variants {
        let Some(variant) = variant.as_object_mut() else {
            continue;
        };
        let is_unknown_gate = variant
            .get("properties")
            .and_then(Value::as_object)
            .and_then(|properties| properties.get("kind"))
            .and_then(Value::as_object)
            .and_then(|kind| kind.get("const"))
            .and_then(Value::as_str)
            == Some("unknown_gate");
        if is_unknown_gate {
            add_required_fields(variant, UNKNOWN_GATE_REQUIRED_NULLABLE);
            break;
        }
    }
}

/// Merge field names into an object's required list in canonical order.
fn add_required_fields(definition: &mut serde_json::Map<String, Value>, fields: &[&str]) {
    let required = definition
        .entry("required".to_owned())
        .or_insert_with(|| Value::Array(Vec::new()));
    let Value::Array(names) = required else {
        return;
    };
    let mut ordered: Vec<String> = names
        .iter()
        .filter_map(|name| name.as_str().map(str::to_owned))
        .collect();
    for field in fields {
        if !ordered.iter().any(|name| name == field) {
            ordered.push((*field).to_owned());
        }
    }
    ordered.sort();
    *names = ordered.into_iter().map(Value::String).collect();
}

/// Write each bounded quantity's range into its definition, replacing the bare
/// `format: uint64` the generator emits for the underlying integer.
///
/// The bounds come from [`crate::scalars::BOUNDED_QUANTITIES`], which the
/// constructors use, so the published range and the enforced range cannot
/// disagree.
fn patch_quantity_ranges(schema: &mut Value) {
    let Some(Value::Object(definitions)) = schema.get_mut("$defs") else {
        return;
    };
    for (name, range) in crate::scalars::BOUNDED_QUANTITIES {
        let Some(Value::Object(definition)) = definitions.get_mut(*name) else {
            continue;
        };
        definition.remove("format");
        definition.insert("minimum".to_owned(), Value::from(range.min));
        definition.insert("maximum".to_owned(), Value::from(range.max));
    }
}

/// The canonical serialization of the schema: two-space indentation and a
/// trailing newline, so a text diff is stable.
///
/// # Errors
///
/// Returns [`ConformanceError::Json`] if the document cannot be serialized.
pub fn canonical(schema: &Value) -> Result<String, ConformanceError> {
    let mut text =
        serde_json::to_string_pretty(schema).map_err(|source| ConformanceError::Json {
            path: "generated schema".to_owned(),
            source,
        })?;
    text.push('\n');
    Ok(text)
}

/// Compare the committed schema with a fresh generation.
///
/// # Errors
///
/// Returns [`ConformanceError::Io`] when the committed file cannot be read, and
/// [`ConformanceError::SchemaDrift`] when it differs from the generated text.
pub fn check_committed(path: &str) -> Result<(), ConformanceError> {
    let committed = std::fs::read_to_string(path).map_err(|source| ConformanceError::Io {
        path: path.to_owned(),
        source,
    })?;
    let expected = canonical(&generate()?)?;
    if committed == expected {
        return Ok(());
    }
    Err(ConformanceError::SchemaDrift {
        path: path.to_owned(),
        detail: describe_drift(&committed, &expected),
    })
}

/// Name the first line that differs, so the report points at the change rather
/// than at the whole document.
fn describe_drift(committed: &str, expected: &str) -> String {
    for (number, (found, wanted)) in committed.lines().zip(expected.lines()).enumerate() {
        if found != wanted {
            let line = number.saturating_add(1);
            return format!("line {line} is {found:?}, generated {wanted:?}");
        }
    }
    format!(
        "committed document has {} lines, generated {}",
        committed.lines().count(),
        expected.lines().count()
    )
}
