//! Strict materialization of negative conformance cases from a shared dataset.
//!
//! A case descriptor is deliberately smaller than a general JSON Patch
//! implementation: it supports only the four operations used by the committed
//! fixture corpus and applies them in order to a fresh clone of `valid.json`.

use std::collections::BTreeMap;

use serde::de::{self, MapAccess, SeqAccess, Visitor};
use serde::{Deserialize, Deserializer};
use serde_json::{Map, Number, Value};

use crate::error::ConformanceError;
/// A JSON value deserialized without silently replacing duplicate object keys.
#[derive(Debug)]
struct UniqueValue(Value);

impl<'de> Deserialize<'de> for UniqueValue {
    fn deserialize<D>(deserializer: D) -> Result<Self, D::Error>
    where
        D: Deserializer<'de>,
    {
        /// Deserialize each JSON value while rejecting duplicate object keys.
        struct UniqueValueVisitor;

        impl<'de> Visitor<'de> for UniqueValueVisitor {
            type Value = UniqueValue;

            fn expecting(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
                formatter.write_str("a JSON value with unique object keys")
            }

            fn visit_unit<E>(self) -> Result<Self::Value, E> {
                Ok(UniqueValue(Value::Null))
            }

            fn visit_bool<E>(self, value: bool) -> Result<Self::Value, E> {
                Ok(UniqueValue(Value::Bool(value)))
            }

            fn visit_i64<E>(self, value: i64) -> Result<Self::Value, E> {
                Ok(UniqueValue(Value::Number(value.into())))
            }

            fn visit_u64<E>(self, value: u64) -> Result<Self::Value, E> {
                Ok(UniqueValue(Value::Number(value.into())))
            }

            fn visit_f64<E>(self, value: f64) -> Result<Self::Value, E>
            where
                E: de::Error,
            {
                Number::from_f64(value)
                    .map(Value::Number)
                    .map(UniqueValue)
                    .ok_or_else(|| E::custom("JSON number is not finite"))
            }

            fn visit_str<E>(self, value: &str) -> Result<Self::Value, E> {
                Ok(UniqueValue(Value::String(value.to_owned())))
            }

            fn visit_string<E>(self, value: String) -> Result<Self::Value, E> {
                Ok(UniqueValue(Value::String(value)))
            }

            fn visit_seq<A>(self, mut sequence: A) -> Result<Self::Value, A::Error>
            where
                A: SeqAccess<'de>,
            {
                let mut values = Vec::new();
                while let Some(value) = sequence.next_element::<UniqueValue>()? {
                    values.push(value.0);
                }
                Ok(UniqueValue(Value::Array(values)))
            }

            fn visit_map<A>(self, mut object: A) -> Result<Self::Value, A::Error>
            where
                A: MapAccess<'de>,
            {
                let mut values = Map::new();
                while let Some(key) = object.next_key::<String>()? {
                    if values.contains_key(&key) {
                        return Err(de::Error::custom(format!("duplicate object key {key:?}")));
                    }
                    let value = object.next_value::<UniqueValue>()?;
                    let _ = values.insert(key, value.0);
                }
                Ok(UniqueValue(Value::Object(values)))
            }
        }

        deserializer.deserialize_any(UniqueValueVisitor)
    }
}
/// A string expectation map parsed with unique keys and non-empty reasons.
#[derive(Debug)]
struct UniqueStringMap(BTreeMap<String, String>);

impl<'de> Deserialize<'de> for UniqueStringMap {
    fn deserialize<D>(deserializer: D) -> Result<Self, D::Error>
    where
        D: Deserializer<'de>,
    {
        /// Deserialize rejection expectations while preserving key uniqueness.
        struct UniqueStringMapVisitor;

        impl<'de> Visitor<'de> for UniqueStringMapVisitor {
            type Value = UniqueStringMap;

            fn expecting(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
                formatter.write_str("an object with unique string keys and non-empty string values")
            }

            fn visit_map<A>(self, mut object: A) -> Result<Self::Value, A::Error>
            where
                A: MapAccess<'de>,
            {
                let mut values = BTreeMap::new();
                while let Some(key) = object.next_key::<String>()? {
                    if values.contains_key(&key) {
                        return Err(de::Error::custom(format!("duplicate object key {key:?}")));
                    }
                    let value = object.next_value::<String>()?;
                    if value.trim().is_empty() {
                        return Err(de::Error::custom(format!(
                            "expectation for case {key:?} must not be empty"
                        )));
                    }
                    let _ = values.insert(key, value);
                }
                Ok(UniqueStringMap(values))
            }
        }

        deserializer.deserialize_map(UniqueStringMapVisitor)
    }
}

/// Parse a rejection expectation map without silently replacing duplicate keys.
///
/// # Errors
///
/// Returns [`ConformanceError::Type`] when the input is malformed, contains
/// duplicate keys, has an empty/whitespace value, or has non-string values.
pub fn parse_unique_string_map(
    document: &str,
    document_path: &str,
) -> Result<BTreeMap<String, String>, ConformanceError> {
    serde_json::from_str::<UniqueStringMap>(document)
        .map(|parsed| parsed.0)
        .map_err(|source| ConformanceError::Type {
            path: document_path.to_owned(),
            source,
        })
}

/// Parse JSON into a value while rejecting duplicate object keys at every depth.
///
/// # Errors
///
/// Returns [`ConformanceError::Json`] when the input is malformed or contains a
/// repeated object key.
fn parse_unique_json(document: &str, document_path: &str) -> Result<Value, ConformanceError> {
    serde_json::from_str::<UniqueValue>(document)
        .map(|parsed| parsed.0)
        .map_err(|source| ConformanceError::Json {
            path: document_path.to_owned(),
            source,
        })
}

/// Apply a checked fixture-case descriptor to a dataset base.
///
/// The descriptor must have exactly `format_version` and `operations` fields,
/// with no duplicate keys at any nesting level. Operations support `replace`,
/// `add`, `remove`, and `copy` with RFC 6901 JSON Pointer paths. Root pointers
/// are not supported.
///
/// # Errors
///
/// Returns [`ConformanceError::Json`] when the descriptor is malformed JSON,
/// and [`ConformanceError::Usage`] when its header, operation, or pointer is
/// invalid or cannot be applied to the base.
pub fn apply_case(
    base: &Value,
    descriptor: &str,
    descriptor_path: &str,
) -> Result<Value, ConformanceError> {
    let parsed = parse_unique_json(descriptor, descriptor_path)?;
    let header = parsed
        .as_object()
        .ok_or_else(|| header_error(descriptor_path, "root must be an object"))?;
    if header.len() != 2
        || header
            .keys()
            .any(|key| key != "format_version" && key != "operations")
    {
        return Err(header_error(
            descriptor_path,
            "expected exactly `format_version` and `operations`",
        ));
    }
    if header.get("format_version").and_then(Value::as_u64) != Some(1) {
        return Err(header_error(
            descriptor_path,
            "unsupported or invalid `format_version`; expected integer 1",
        ));
    }
    let operations = header
        .get("operations")
        .and_then(Value::as_array)
        .ok_or_else(|| header_error(descriptor_path, "`operations` must be an array"))?;

    let mut materialized = base.clone();
    for (index, raw_operation) in operations.iter().enumerate() {
        let operation = Operation::decode(raw_operation, descriptor_path, index)?;
        operation.apply(&mut materialized, descriptor_path, index)?;
    }
    Ok(materialized)
}

/// Report an invalid case-descriptor header with its source path.
fn header_error(path: &str, detail: &str) -> ConformanceError {
    ConformanceError::Usage(format!("{path}: invalid case descriptor header: {detail}"))
}

/// Report a malformed operation with its zero-based position and pointer.
fn operation_error(
    path: &str,
    index: usize,
    pointer: Option<&str>,
    detail: &str,
) -> ConformanceError {
    let pointer = pointer.map_or_else(String::new, |pointer| format!(" at pointer {pointer:?}"));
    ConformanceError::Usage(format!("{path}: operation {index}{pointer}: {detail}"))
}

/// One supported case mutation.
#[derive(Debug)]
enum OperationKind {
    /// Replace an existing value with the supplied JSON value.
    Replace(
        /// Value to write at the destination pointer.
        Value,
    ),
    /// Add or replace an object member, or insert into an array.
    Add(
        /// Value to write at the destination pointer.
        Value,
    ),
    /// Remove an existing value.
    Remove,
    /// Copy an existing value from this pointer to the destination.
    Copy(
        /// Source JSON Pointer.
        String,
    ),
}

/// A decoded descriptor operation before it is applied.
#[derive(Debug)]
struct Operation {
    /// The operation and its operand.
    kind: OperationKind,
    /// Destination JSON Pointer.
    path: String,
}

/// Diagnostic context shared by every mutation step of one operation.
#[derive(Clone, Copy)]
struct OperationContext<'a> {
    /// Path of the case descriptor.
    descriptor_path: &'a str,
    /// Zero-based operation position.
    index: usize,
}

impl Operation {
    /// Decode an operation while preserving its descriptor location.
    fn decode(
        value: &Value,
        descriptor_path: &str,
        index: usize,
    ) -> Result<Self, ConformanceError> {
        let fields = value.as_object().ok_or_else(|| {
            operation_error(descriptor_path, index, None, "operation must be an object")
        })?;
        let path_hint = fields
            .get("path")
            .and_then(Value::as_str)
            .or_else(|| fields.get("from").and_then(Value::as_str));
        let op = fields.get("op").and_then(Value::as_str).ok_or_else(|| {
            operation_error(descriptor_path, index, path_hint, "`op` must be a string")
        })?;
        let expected: &[&str] = match op {
            "replace" | "add" => &["op", "path", "value"],
            "remove" => &["op", "path"],
            "copy" => &["op", "from", "path"],
            _ => {
                return Err(operation_error(
                    descriptor_path,
                    index,
                    path_hint,
                    "unsupported operation",
                ));
            }
        };
        if fields
            .keys()
            .any(|key| !expected.iter().any(|field| key == field))
        {
            return Err(operation_error(
                descriptor_path,
                index,
                path_hint,
                "operation contains an unknown field",
            ));
        }
        if fields.len() != expected.len() {
            return Err(operation_error(
                descriptor_path,
                index,
                path_hint,
                "operation has missing fields",
            ));
        }
        let path = fields.get("path").and_then(Value::as_str).ok_or_else(|| {
            operation_error(descriptor_path, index, path_hint, "`path` must be a string")
        })?;
        let kind = match op {
            "replace" => OperationKind::Replace(
                fields
                    .get("value")
                    .ok_or_else(|| {
                        operation_error(descriptor_path, index, Some(path), "`value` is required")
                    })?
                    .clone(),
            ),
            "add" => OperationKind::Add(
                fields
                    .get("value")
                    .ok_or_else(|| {
                        operation_error(descriptor_path, index, Some(path), "`value` is required")
                    })?
                    .clone(),
            ),
            "remove" => OperationKind::Remove,
            "copy" => {
                let from = fields.get("from").and_then(Value::as_str).ok_or_else(|| {
                    operation_error(
                        descriptor_path,
                        index,
                        Some(path),
                        "`from` must be a string",
                    )
                })?;
                OperationKind::Copy(from.to_owned())
            }
            _ => {
                return Err(operation_error(
                    descriptor_path,
                    index,
                    Some(path),
                    "unsupported operation",
                ));
            }
        };
        Ok(Self {
            kind,
            path: path.to_owned(),
        })
    }

    /// Apply the operation to one materialized document.
    fn apply(
        self,
        root: &mut Value,
        descriptor_path: &str,
        index: usize,
    ) -> Result<(), ConformanceError> {
        let context = OperationContext {
            descriptor_path,
            index,
        };
        match self.kind {
            OperationKind::Replace(value) => {
                let segments = decode_pointer(&self.path, descriptor_path, index)?;
                replace_at(root, &segments, &self.path, value, context)
            }
            OperationKind::Add(value) => {
                let segments = decode_pointer(&self.path, descriptor_path, index)?;
                add_at(root, &segments, &self.path, value, context)
            }
            OperationKind::Remove => {
                let segments = decode_pointer(&self.path, descriptor_path, index)?;
                remove_at(root, &segments, &self.path, descriptor_path, index)
            }
            OperationKind::Copy(from) => {
                let source = decode_pointer(&from, descriptor_path, index)?;
                let copied = value_at(root, &source, &from, descriptor_path, index)?.clone();
                let destination = decode_pointer(&self.path, descriptor_path, index)?;
                add_at(root, &destination, &self.path, copied, context)
            }
        }
    }
}

/// Parse a non-root RFC 6901 pointer into decoded path segments.
fn decode_pointer(
    pointer: &str,
    descriptor_path: &str,
    index: usize,
) -> Result<Vec<String>, ConformanceError> {
    if pointer.is_empty() || !pointer.starts_with('/') {
        return Err(operation_error(
            descriptor_path,
            index,
            Some(pointer),
            "pointer must be a non-root RFC 6901 path beginning with `/`",
        ));
    }
    let body = pointer.strip_prefix('/').ok_or_else(|| {
        operation_error(
            descriptor_path,
            index,
            Some(pointer),
            "pointer must begin with `/`",
        )
    })?;
    body.split('/')
        .map(|segment| decode_segment(segment, pointer, descriptor_path, index))
        .collect()
}

/// Decode the `~0` and `~1` escapes in one pointer token.
fn decode_segment(
    segment: &str,
    pointer: &str,
    descriptor_path: &str,
    index: usize,
) -> Result<String, ConformanceError> {
    let mut decoded = String::new();
    let mut characters = segment.chars();
    while let Some(character) = characters.next() {
        if character != '~' {
            decoded.push(character);
            continue;
        }
        match characters.next() {
            Some('0') => decoded.push('~'),
            Some('1') => decoded.push('/'),
            _ => {
                return Err(operation_error(
                    descriptor_path,
                    index,
                    Some(pointer),
                    "pointer contains a malformed `~` escape",
                ));
            }
        }
    }
    Ok(decoded)
}

/// Resolve an existing immutable value through decoded pointer segments.
fn value_at<'a>(
    root: &'a Value,
    segments: &[String],
    pointer: &str,
    descriptor_path: &str,
    index: usize,
) -> Result<&'a Value, ConformanceError> {
    let context = OperationContext {
        descriptor_path,
        index,
    };
    let mut node = root;
    for segment in segments {
        node = match node {
            Value::Object(object) => object.get(segment),
            Value::Array(array) => {
                let item_index = array_index(segment, array.len(), false, pointer, context)?;
                array.get(item_index)
            }
            _ => None,
        }
        .ok_or_else(|| {
            operation_error(
                descriptor_path,
                index,
                Some(pointer),
                "pointer target does not exist or traverses a non-container",
            )
        })?;
    }
    Ok(node)
}

/// Resolve an existing mutable value through decoded pointer segments.
fn value_at_mut<'a>(
    root: &'a mut Value,
    segments: &[String],
    pointer: &str,
    descriptor_path: &str,
    index: usize,
) -> Result<&'a mut Value, ConformanceError> {
    let context = OperationContext {
        descriptor_path,
        index,
    };
    let mut node = root;
    for segment in segments {
        node = match node {
            Value::Object(object) => object.get_mut(segment),
            Value::Array(array) => {
                let item_index = array_index(segment, array.len(), false, pointer, context)?;
                array.get_mut(item_index)
            }
            _ => None,
        }
        .ok_or_else(|| {
            operation_error(
                descriptor_path,
                index,
                Some(pointer),
                "pointer target does not exist or traverses a non-container",
            )
        })?;
    }
    Ok(node)
}

/// Resolve the parent container and final token of a non-root pointer.
fn parent_mut<'a>(
    root: &'a mut Value,
    segments: &[String],
    pointer: &str,
    descriptor_path: &str,
    index: usize,
) -> Result<(&'a mut Value, String), ConformanceError> {
    let (last, parents) = segments.split_last().ok_or_else(|| {
        operation_error(
            descriptor_path,
            index,
            Some(pointer),
            "root pointers are not supported",
        )
    })?;
    let parent = value_at_mut(root, parents, pointer, descriptor_path, index)?;
    Ok((parent, last.clone()))
}

/// Replace an existing object member or array element.
fn replace_at(
    root: &mut Value,
    segments: &[String],
    pointer: &str,
    value: Value,
    context: OperationContext<'_>,
) -> Result<(), ConformanceError> {
    let (parent, last) = parent_mut(
        root,
        segments,
        pointer,
        context.descriptor_path,
        context.index,
    )?;
    let target = match parent {
        Value::Object(object) => object.get_mut(&last),
        Value::Array(array) => {
            let item_index = array_index(&last, array.len(), false, pointer, context)?;
            array.get_mut(item_index)
        }
        _ => None,
    }
    .ok_or_else(|| {
        operation_error(
            context.descriptor_path,
            context.index,
            Some(pointer),
            "replace target does not exist or parent is not a container",
        )
    })?;
    *target = value;
    Ok(())
}

/// Add a value to an existing object or array parent.
fn add_at(
    root: &mut Value,
    segments: &[String],
    pointer: &str,
    value: Value,
    context: OperationContext<'_>,
) -> Result<(), ConformanceError> {
    let (parent, last) = parent_mut(
        root,
        segments,
        pointer,
        context.descriptor_path,
        context.index,
    )?;
    match parent {
        Value::Object(object) => {
            let _ = object.insert(last, value);
        }
        Value::Array(array) if last == "-" => array.push(value),
        Value::Array(array) => {
            let item_index = array_index(&last, array.len(), true, pointer, context)?;
            array.insert(item_index, value);
        }
        _ => {
            return Err(operation_error(
                context.descriptor_path,
                context.index,
                Some(pointer),
                "add parent is not an object or array",
            ));
        }
    }
    Ok(())
}

/// Remove an existing object member or array element.
fn remove_at(
    root: &mut Value,
    segments: &[String],
    pointer: &str,
    descriptor_path: &str,
    index: usize,
) -> Result<(), ConformanceError> {
    let (parent, last) = parent_mut(root, segments, pointer, descriptor_path, index)?;
    match parent {
        Value::Object(object) => {
            let _ = object.remove(&last).ok_or_else(|| {
                operation_error(
                    descriptor_path,
                    index,
                    Some(pointer),
                    "remove target does not exist",
                )
            })?;
        }
        Value::Array(array) => {
            let item_index = array_index(
                &last,
                array.len(),
                false,
                pointer,
                OperationContext {
                    descriptor_path,
                    index,
                },
            )?;
            if item_index < array.len() {
                array.remove(item_index);
            } else {
                return Err(operation_error(
                    descriptor_path,
                    index,
                    Some(pointer),
                    "remove target does not exist",
                ));
            }
        }
        _ => {
            return Err(operation_error(
                descriptor_path,
                index,
                Some(pointer),
                "remove parent is not an object or array",
            ));
        }
    }
    Ok(())
}

/// Parse and bounds-check a canonical decimal array index.
fn array_index(
    segment: &str,
    length: usize,
    allow_end: bool,
    pointer: &str,
    context: OperationContext<'_>,
) -> Result<usize, ConformanceError> {
    let bytes = segment.as_bytes();
    let canonical = if segment == "0" {
        true
    } else {
        bytes
            .first()
            .is_some_and(|first| (b'1'..=b'9').contains(first))
            && bytes.iter().all(u8::is_ascii_digit)
    };
    if !canonical {
        return Err(operation_error(
            context.descriptor_path,
            context.index,
            Some(pointer),
            "array index must be a canonical decimal integer",
        ));
    }
    let parsed = segment.parse::<usize>().map_err(|_| {
        operation_error(
            context.descriptor_path,
            context.index,
            Some(pointer),
            "array index is outside the supported range",
        )
    })?;
    let in_range = if allow_end {
        parsed <= length
    } else {
        parsed < length
    };
    if !in_range {
        return Err(operation_error(
            context.descriptor_path,
            context.index,
            Some(pointer),
            "array index is outside the existing array",
        ));
    }
    Ok(parsed)
}
#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::apply_case;
    use crate::error::ConformanceError;

    const PATH: &str = "cases/invalid.case.json";

    fn usage_error(descriptor: &str) -> String {
        match apply_case(&json!({"items": [1]}), descriptor, PATH) {
            Ok(_) => String::from("case unexpectedly succeeded"),
            Err(ConformanceError::Usage(message)) => message,
            Err(error) => error.to_string(),
        }
    }

    #[test]
    fn applies_ordered_object_and_array_operations() -> Result<(), ConformanceError> {
        let base = json!({"items": [{"value": 1}, {"value": 2}]});
        let result = apply_case(
            &base,
            r#"{"format_version":1,"operations":[{"op":"replace","path":"/items/0/value","value":3},{"op":"copy","from":"/items/0","path":"/items/-"}]}"#,
            PATH,
        )?;
        assert_eq!(
            result,
            json!({"items": [{"value": 3}, {"value": 2}, {"value": 3}]})
        );
        assert_eq!(base, json!({"items": [{"value": 1}, {"value": 2}]}));
        Ok(())
    }

    #[test]
    fn rejects_missing_targets_malformed_operations_and_bad_pointers_with_location() {
        for (descriptor, pointer) in [
            (
                r#"{"format_version":1,"operations":[{"op":"replace","path":"/missing","value":1}]}"#,
                "/missing",
            ),
            (
                r#"{"format_version":1,"operations":[{"op":"copy","from":"/missing","path":"/items/-"}]}"#,
                "/missing",
            ),
            (
                r#"{"format_version":1,"operations":[{"op":"remove","path":"/bad~2escape"}]}"#,
                "/bad~2escape",
            ),
            (
                r#"{"format_version":1,"operations":[{"op":"remove","path":"/items/00"}]}"#,
                "/items/00",
            ),
            (
                r#"{"format_version":1,"operations":[{"op":"replace","path":"/items/0","value":1,"extra":true}]}"#,
                "/items/0",
            ),
        ] {
            let error = usage_error(descriptor);
            assert!(error.contains(PATH), "{error}");
            assert!(error.contains("operation 0"), "{error}");
            assert!(error.contains(pointer), "{error}");
        }
    }

    #[test]
    fn rejects_unsupported_header_version_with_descriptor_path() {
        let error = usage_error(r#"{"format_version":2,"operations":[]}"#);
        assert!(error.contains(PATH), "{error}");
        assert!(error.contains("header"), "{error}");
        assert!(error.contains("format_version"), "{error}");
    }

    #[test]
    fn malformed_json_uses_descriptor_json_error() {
        let path = match apply_case(&json!({}), "{", PATH) {
            Err(ConformanceError::Json { path, .. }) => Some(path),
            _ => None,
        };
        assert_eq!(path.as_deref(), Some(PATH));
    }

    #[test]
    fn supports_escaped_object_keys_and_array_append() -> Result<(), ConformanceError> {
        let base = json!({"a/b": {"~key": [1]}});
        let result = apply_case(
            &base,
            r#"{"format_version":1,"operations":[{"op":"add","path":"/a~1b/~0key/-","value":2}]}"#,
            PATH,
        )?;
        assert_eq!(result, json!({"a/b": {"~key": [1, 2]}}));
        Ok(())
    }
    #[test]
    fn rejects_duplicate_keys_at_every_descriptor_depth() {
        let base = json!({});
        for (descriptor, duplicate_key) in [
            (
                r#"{"format_version":1,"operations":[],"operations":[]}"#,
                "operations",
            ),
            (
                r#"{"format_version":1,"operations":[{"op":"replace","path":"/missing","p\u0061th":"/game/game_code","value":"IPGE"}]}"#,
                "path",
            ),
            (
                r#"{"format_version":1,"operations":[{"op":"replace","path":"/game","value":{"rom_title":"first","rom_title":"second"}}]}"#,
                "rom_title",
            ),
        ] {
            let error = match apply_case(&base, descriptor, PATH) {
                Err(ConformanceError::Json { source, .. }) => source.to_string(),
                Err(error) => error.to_string(),
                Ok(_) => String::from("descriptor with duplicate keys unexpectedly succeeded"),
            };
            assert!(
                error.contains(&format!("duplicate object key {duplicate_key:?}")),
                "{error}"
            );
        }
    }
    #[test]
    fn rejects_empty_rejection_expectations() {
        for document in [
            r#"{"invalid.case.json":""}"#,
            r#"{"invalid.case.json":" \t\n"}"#,
        ] {
            let error = match super::parse_unique_string_map(document, "rejections.json") {
                Err(error) => error.to_string(),
                Ok(_) => String::from("empty rejection expectation unexpectedly succeeded"),
            };
            assert!(error.contains("must not be empty"), "{error}");
        }
    }
}
