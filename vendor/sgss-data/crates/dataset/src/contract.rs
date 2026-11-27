//! The consumer-domain check: does what the producer declares cover what the
//! consumers require?
//!
//! Two correct sides can still disagree, and that disagreement is invisible to
//! each side's own tests. This module reads the consumers' expected input
//! domain from `contract/consumer-expectations.json` and checks it against the
//! *generated* schema, so the producer side of the comparison is the published
//! document rather than a second hand-kept copy of the ranges.
//!
//! Four things are checked per requirement: the path exists, the JSON type
//! matches, the producer's range contains the consumer's, and the treatment of
//! zero and of absence agrees with what the consumer expects. A closed
//! vocabulary is checked for membership by default, or for exact set equality
//! when the consumer declares `enum_equals`, so an added or removed variant
//! fails rather than passing as a subset.

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::error::ConformanceError;

/// The JSON types and schema bindings a requirement can name.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum FactKind {
    /// A whole-number JSON value.
    Integer,
    /// A JSON string.
    String,
    /// A JSON boolean.
    Boolean,
    /// A JSON array.
    Array,
    /// A JSON object.
    Object,
    /// A JSON Schema `required` list: the property names a record must carry.
    Required,
    /// A JSON Schema reference that must match `Requirement::schema_ref`.
    SchemaReference,
}

impl FactKind {
    /// Return the JSON Schema keyword associated with this fact kind.
    const fn keyword(self) -> &'static str {
        match self {
            Self::Integer => "integer",
            Self::String => "string",
            Self::Boolean => "boolean",
            Self::Array => "array",
            Self::Object => "object",
            Self::Required => "required",
            Self::SchemaReference => "$ref",
        }
    }
}

/// One fact a consumer requires, with the domain it expects.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Requirement {
    /// What the consumer calls the fact.
    pub fact: String,
    /// JSON pointer into the generated schema.
    pub pointer: String,
    /// The JSON type the consumer reads.
    pub kind: FactKind,
    /// Minimum string length or numeric value the consumer expects, when specified.
    pub min: Option<u64>,
    /// Maximum string length or numeric value the consumer expects, when specified.
    pub max: Option<u64>,
    /// Minimum number of elements the consumer requires in an array.
    #[serde(default)]
    pub min_items: Option<u64>,
    /// Whether the consumer expects the value to be absent-able.
    pub nullable: bool,
    /// Whether a zero is a legal fact for this field.
    pub zero_admitted: bool,
    /// Every enumeration value the consumer switches on.
    #[serde(default)]
    pub enum_contains: Vec<String>,
    /// The complete enumeration the consumer requires. The schema's admitted
    /// values must equal this set exactly, in any order, rather than merely
    /// contain it.
    #[serde(default)]
    pub enum_equals: Vec<String>,
    /// Exact `$ref` binding required when `kind` is `schema_reference`.
    #[serde(default)]
    pub schema_ref: Option<String>,
    /// Why the consumer needs it, so a removal is argued rather than deleted.
    pub detail: String,
}

/// One consumer's expected input domain.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ConsumerExpectation {
    /// The consumer repository that owns this expectation.
    pub consumer: String,
    /// The facts and domains it requires.
    pub requires: Vec<Requirement>,
}

/// The committed expectations document.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Expectations {
    /// Version of this contract document.
    pub contract_version: u16,
    /// One entry per consumer repository.
    pub consumers: Vec<ConsumerExpectation>,
}

impl Expectations {
    /// Parse the expectations document.
    ///
    /// # Errors
    ///
    /// Returns [`ConformanceError::Json`] when the document is malformed.
    pub fn parse(text: &str, path: &str) -> Result<Self, ConformanceError> {
        serde_json::from_str(text).map_err(|source| ConformanceError::Json {
            path: path.to_owned(),
            source,
        })
    }
}

/// Check every requirement of every consumer against the generated schema.
///
/// # Errors
///
/// Returns [`ConformanceError::ConsumerSpan`] naming the first requirement the
/// producer's declared domain does not span.
pub fn check_span(schema: &Value, expectations: &Expectations) -> Result<usize, ConformanceError> {
    let mut checked = 0_usize;
    for consumer in &expectations.consumers {
        for requirement in &consumer.requires {
            check_one(&consumer.consumer, requirement, schema)?;
            checked = checked.saturating_add(1);
        }
    }
    Ok(checked)
}

/// Check one consumer requirement against the generated schema.
fn check_one(
    consumer: &str,
    requirement: &Requirement,
    schema: &Value,
) -> Result<(), ConformanceError> {
    let fail = |detail: String| ConformanceError::ConsumerSpan {
        consumer: consumer.to_owned(),
        fact: requirement.fact.clone(),
        detail,
    };

    let node = if requirement.kind == FactKind::SchemaReference {
        schema.pointer(&requirement.pointer)
    } else {
        resolve(schema, &requirement.pointer)
    }
    .ok_or_else(|| fail(format!("no schema node at {}", requirement.pointer)))?;
    if requirement.kind == FactKind::SchemaReference {
        let Some(expected) = requirement.schema_ref.as_deref() else {
            return Err(fail(
                "a schema_reference requirement declares no expected reference".to_owned(),
            ));
        };
        if node.get("$ref").and_then(Value::as_str) != Some(expected) {
            return Err(fail(format!(
                "the reference at {} does not equal {expected}",
                requirement.pointer
            )));
        }
        return Ok(());
    }
    if requirement.schema_ref.is_some() {
        return Err(fail(
            "schema_ref is only valid for a schema_reference requirement".to_owned(),
        ));
    }
    if node.get("$ref").is_some() {
        return Err(fail(format!(
            "the reference at {} could not be resolved, so nothing is checked there",
            requirement.pointer
        )));
    }
    if requirement.kind == FactKind::Required {
        return check_required_keys(consumer, requirement, schema, node);
    }

    let required_kind = requirement.kind.keyword();
    for branch in value_branches(schema, node) {
        let kinds = json_types(schema, branch);
        if kinds.iter().any(|kind| kind == "null") {
            continue;
        }
        if !kinds.iter().any(|admitted| admitted == required_kind) {
            return Err(fail(format!(
                "the schema at {} admits {:?} in one of its branches, not a {}",
                requirement.pointer, kinds, required_kind
            )));
        }
    }
    if requirement.nullable && !admits_null(schema, node) {
        return Err(fail(
            "the consumer expects this value to be absent-able, but the schema admits no null"
                .to_owned(),
        ));
    }
    match requirement.kind {
        FactKind::Integer => check_bounds(requirement, schema, node, &fail)?,
        FactKind::String => check_string_bounds(requirement, node, &fail)?,
        FactKind::Boolean
        | FactKind::Array
        | FactKind::Object
        | FactKind::Required
        | FactKind::SchemaReference => {}
    }
    if let Some(required) = requirement.min_items {
        if requirement.kind != FactKind::Array {
            return Err(fail(
                "min_items is only valid for array requirements".to_owned(),
            ));
        }
        let Some(declared) = node.get("minItems").and_then(Value::as_u64) else {
            return Err(fail(format!(
                "the schema at {} declares no minimum array size",
                requirement.pointer
            )));
        };
        if declared < required {
            return Err(fail(format!(
                "the schema's minimum array size {declared} is below the consumer's {required}"
            )));
        }
    }
    check_enum(requirement, schema, node, &fail)?;
    Ok(())
}

/// Check the enum domain a requirement declares, when it declares one.
///
/// `enum_contains` demands that each named member is admitted, which proves a
/// value the consumer switches on is representable. `enum_equals` demands that
/// the schema admits exactly the named members, in any order, so an added or
/// removed variant fails instead of passing as a subset. A requirement that
/// declares both is rejected rather than silently preferring one check.
fn check_enum<F>(
    requirement: &Requirement,
    schema: &Value,
    node: &Value,
    fail: &F,
) -> Result<(), ConformanceError>
where
    F: Fn(String) -> ConformanceError,
{
    if !requirement.enum_contains.is_empty() && !requirement.enum_equals.is_empty() {
        return Err(fail(
            "a requirement declares both enum_contains and enum_equals; membership and exact equality are different checks"
                .to_owned(),
        ));
    }
    if !requirement.enum_contains.is_empty() {
        let admitted = enum_values(schema, node);
        for expected in &requirement.enum_contains {
            if !admitted.iter().any(|value| value == expected) {
                return Err(fail(format!(
                    "the schema does not admit {expected:?}; it admits {admitted:?}"
                )));
            }
        }
    }
    if !requirement.enum_equals.is_empty() {
        if !enum_is_closed(schema, node, 0) {
            return Err(fail(
                "the schema does not constrain every branch to a finite closed enum".to_owned(),
            ));
        }
        let admitted = enum_values(schema, node);
        let mut expected = requirement.enum_equals.clone();
        expected.sort_unstable();
        expected.dedup();
        let mut actual = admitted;
        actual.sort_unstable();
        actual.dedup();
        if expected != actual {
            let missing: Vec<&str> = expected
                .iter()
                .map(String::as_str)
                .filter(|value| !actual.iter().any(|candidate| candidate.as_str() == *value))
                .collect();
            let unexpected: Vec<&str> = actual
                .iter()
                .map(String::as_str)
                .filter(|value| {
                    !expected
                        .iter()
                        .any(|candidate| candidate.as_str() == *value)
                })
                .collect();
            return Err(fail(format!(
                "the schema's enum must equal the consumer's exactly; the schema omits {missing:?} and admits {unexpected:?} beyond it"
            )));
        }
    }
    Ok(())
}

/// Check that a record's `required` list names every property the consumer
/// needs, which is what makes a missing key a conformance failure rather than a
/// defaulted value.
///
/// The pointer must name a `required` keyword, not merely any array of strings:
/// a requirement pointed at an `enum` would otherwise report that a record
/// requires a property it never mentions.
fn check_required_keys(
    consumer: &str,
    requirement: &Requirement,
    schema: &Value,
    node: &Value,
) -> Result<(), ConformanceError> {
    let fail = |detail: String| ConformanceError::ConsumerSpan {
        consumer: consumer.to_owned(),
        fact: requirement.fact.clone(),
        detail,
    };
    let Some(parent_pointer) = requirement.pointer.strip_suffix("/required") else {
        return Err(fail(format!(
            "{} does not name a `required` keyword",
            requirement.pointer
        )));
    };
    let parent = resolve(schema, parent_pointer)
        .ok_or_else(|| fail(format!("no schema node at {parent_pointer}")))?;
    if parent
        .get("properties")
        .and_then(Value::as_object)
        .is_none()
    {
        return Err(fail(format!(
            "{parent_pointer} is not an object with properties, so its `required` list describes no record"
        )));
    }
    let Value::Array(keys) = node else {
        return Err(fail(format!(
            "{} is not a list of required property names",
            requirement.pointer
        )));
    };
    if !requirement.enum_contains.is_empty() && !requirement.enum_equals.is_empty() {
        return Err(fail(
            "a required-list requirement declares both enum_contains and enum_equals".to_owned(),
        ));
    }
    for expected in &requirement.enum_contains {
        let present = keys
            .iter()
            .any(|key| key.as_str().is_some_and(|name| name == expected));
        if !present {
            return Err(fail(format!(
                "{expected:?} is not a required property at {}",
                requirement.pointer
            )));
        }
    }
    if !requirement.enum_equals.is_empty() {
        let mut actual: Vec<String> = Vec::with_capacity(keys.len());
        for key in keys {
            let Some(name) = key.as_str() else {
                return Err(fail(format!(
                    "{} contains a non-string required property name",
                    requirement.pointer
                )));
            };
            actual.push(name.to_owned());
        }
        actual.sort_unstable();
        actual.dedup();
        let mut expected = requirement.enum_equals.clone();
        expected.sort_unstable();
        expected.dedup();
        if actual != expected {
            return Err(fail(format!(
                "the required property set must equal the consumer's exactly; the schema has {actual:?} and the consumer expects {expected:?}"
            )));
        }
    }
    if let Some(min_items) = requirement.min_items {
        let count = u64::try_from(keys.len())
            .map_err(|_| fail("required property count exceeds u64".to_owned()))?;
        if count < min_items {
            return Err(fail(format!(
                "the schema's required property count {count} is below the consumer's {min_items}"
            )));
        }
    }
    Ok(())
}

/// Compare the schema's admitted integer interval with the consumer's range.
fn check_bounds<F>(
    requirement: &Requirement,
    root: &Value,
    node: &Value,
    fail: &F,
) -> Result<(), ConformanceError>
where
    F: Fn(String) -> ConformanceError,
{
    let (minimum, maximum) = numeric_bounds(root, node);

    if let Some(expected_min) = requirement.min {
        match minimum {
            Some(declared) if declared <= expected_min => {}
            Some(declared) => {
                return Err(fail(format!(
                    "the schema's minimum {declared} is above the consumer's {expected_min}"
                )));
            }
            None => {
                return Err(fail(format!(
                    "the schema declares no minimum, so it admits values below the consumer's {expected_min}"
                )));
            }
        }
    }
    if let Some(expected_max) = requirement.max {
        match maximum {
            Some(declared) if declared >= expected_max => {}
            Some(declared) => {
                return Err(fail(format!(
                    "the schema's maximum {declared} is below the consumer's {expected_max}"
                )));
            }
            None => {
                return Err(fail(format!(
                    "the schema declares no maximum, so it admits values above the consumer's {expected_max}"
                )));
            }
        }
    }
    if !requirement.zero_admitted {
        // Zero is admitted when any branch reaches it: a branch with no minimum
        // reaches it, and so does a branch whose minimum is zero.
        match minimum {
            Some(declared) if declared >= 1 => {}
            _ => {
                return Err(fail(
                    "the consumer treats zero as absent, but the schema admits zero".to_owned(),
                ));
            }
        }
    }
    Ok(())
}

/// Compare the schema's admitted string lengths with the consumer's range.
fn check_string_bounds<F>(
    requirement: &Requirement,
    node: &Value,
    fail: &F,
) -> Result<(), ConformanceError>
where
    F: Fn(String) -> ConformanceError,
{
    let minimum = node.get("minLength").and_then(Value::as_u64);
    let maximum = node.get("maxLength").and_then(Value::as_u64);
    let expected_minimum = requirement
        .min
        .or_else(|| (!requirement.zero_admitted).then_some(1));
    if let Some(expected) = expected_minimum
        && minimum.is_none_or(|declared| declared < expected)
    {
        return Err(fail(format!(
            "the schema's minimum string length {minimum:?} is below the consumer's {expected}"
        )));
    }
    if let Some(expected) = requirement.max
        && maximum.is_none_or(|declared| declared > expected)
    {
        return Err(fail(format!(
            "the schema's maximum string length {maximum:?} exceeds the consumer's {expected}"
        )));
    }
    Ok(())
}

/// The node's own value branches: itself when it carries a type, and otherwise
/// every branch of its unions. Null branches are included so a caller can see
/// that absence is admitted; a caller checking a required type skips them.
fn value_branches<'a>(root: &'a Value, node: &'a Value) -> Vec<&'a Value> {
    let resolved = deref(root, node);
    let mut branches: Vec<&Value> = Vec::new();
    for keyword in ["anyOf", "oneOf"] {
        if let Some(Value::Array(entries)) = resolved.get(keyword) {
            for branch in entries {
                branches.push(deref(root, branch));
            }
        }
    }
    if branches.is_empty() {
        branches.push(resolved);
    }
    branches
}

/// The interval a set of integer branches admits.
///
/// An end with no declared bound is unbounded, which is what the schema really
/// admits: the generator only omits a bound where the Rust type has none, so an
/// interval that silently narrowed there would report a span the document does
/// not guarantee.
#[derive(Debug, Clone, Copy)]
struct Bounds {
    /// Lowest minimum seen, when one was declared.
    lowest: Option<u64>,
    /// Highest maximum seen, when one was declared.
    highest: Option<u64>,
    /// Whether a branch declared no minimum.
    unbounded_below: bool,
    /// Whether a branch declared no maximum.
    unbounded_above: bool,
}

impl Bounds {
    /// An interval with no branch yet.
    const fn new() -> Self {
        Self {
            lowest: None,
            highest: None,
            unbounded_below: false,
            unbounded_above: false,
        }
    }

    /// Widen the interval by one node's declared bounds.
    fn add(&mut self, node: &Value) {
        match node.get("minimum").and_then(Value::as_u64) {
            Some(minimum) => {
                self.lowest = Some(self.lowest.map_or(minimum, |current| current.min(minimum)));
            }
            None => self.unbounded_below = true,
        }
        match node.get("maximum").and_then(Value::as_u64) {
            Some(maximum) => {
                self.highest = Some(self.highest.map_or(maximum, |current| current.max(maximum)));
            }
            None => self.unbounded_above = true,
        }
    }

    /// The interval, with an undeclared end reported as unbounded.
    const fn interval(self) -> (Option<u64>, Option<u64>) {
        let lowest = if self.unbounded_below {
            None
        } else {
            self.lowest
        };
        let highest = if self.unbounded_above {
            None
        } else {
            self.highest
        };
        (lowest, highest)
    }
}

/// Collect integer bounds admitted by a schema node.
fn numeric_bounds(root: &Value, node: &Value) -> (Option<u64>, Option<u64>) {
    let mut bounds = Bounds::new();
    collect_bounds(root, node, &mut bounds, 0);
    bounds.interval()
}

/// Merge bounds from integer branches, following nested unions.
fn collect_bounds(root: &Value, node: &Value, bounds: &mut Bounds, depth: usize) {
    if depth > 16 {
        return;
    }
    let resolved = deref(root, node);
    let is_number = json_types(root, resolved)
        .iter()
        .any(|kind| kind == "integer");
    let mut unioned = false;
    for keyword in ["anyOf", "oneOf"] {
        if let Some(Value::Array(branches)) = resolved.get(keyword) {
            for branch in branches {
                let is_integer_branch = json_types(root, branch)
                    .iter()
                    .any(|kind| kind == "integer");
                if is_integer_branch {
                    unioned = true;
                    collect_bounds(root, branch, bounds, depth.saturating_add(1));
                }
            }
        }
    }
    if is_number && !unioned {
        bounds.add(resolved);
    }
}

/// Walk a JSON pointer, following `$ref` at every step.
///
/// A plain pointer walk cannot reach into an array's element type, because the
/// generator puts a reference there rather than the definition. Following the
/// reference at each step makes a requirement read as the path a consumer
/// walks. A reference is followed at most eight times per step, which is far
/// more than this schema contains and keeps a reference cycle from looping.
fn resolve<'a>(root: &'a Value, pointer: &str) -> Option<&'a Value> {
    let mut node = root;
    for segment in pointer.trim_start_matches('/').split('/') {
        if segment.is_empty() {
            continue;
        }
        let current = deref(root, node);
        node = match current {
            Value::Object(fields) => fields.get(segment)?,
            Value::Array(items) => items.get(segment.parse::<usize>().ok()?)?,
            _ => return None,
        };
    }
    Some(deref(root, node))
}

/// Follow local `$ref` links while leaving external or unresolved references intact.
fn deref<'a>(root: &'a Value, node: &'a Value) -> &'a Value {
    let mut current = node;
    for _ in 0..8 {
        let Some(reference) = current.get("$ref").and_then(Value::as_str) else {
            return current;
        };
        let Some(inner) = reference.strip_prefix('#') else {
            return current;
        };
        let Some(next) = root.pointer(inner) else {
            return current;
        };
        current = next;
    }
    current
}

/// Collect the JSON types accepted by a schema node.
fn json_types(root: &Value, node: &Value) -> Vec<String> {
    let mut kinds: Vec<String> = Vec::new();
    collect_types(root, node, &mut kinds, 0);
    kinds
}

/// Add one node's declared types to `kinds`, following references and union
/// branches. `depth` bounds the walk so a self-referential schema cannot loop.
fn collect_types(root: &Value, node: &Value, kinds: &mut Vec<String>, depth: usize) {
    if depth > 16 {
        return;
    }
    let resolved = deref(root, node);
    match resolved.get("type") {
        Some(Value::String(single)) => push_unique(kinds, single),
        Some(Value::Array(many)) => {
            for entry in many {
                if let Value::String(name) = entry {
                    push_unique(kinds, name);
                }
            }
        }
        _ => {}
    }
    for keyword in ["anyOf", "oneOf"] {
        if let Some(Value::Array(branches)) = resolved.get(keyword) {
            for branch in branches {
                collect_types(root, branch, kinds, depth.saturating_add(1));
            }
        }
    }
}

/// Append a type name only when it is not already present.
fn push_unique(kinds: &mut Vec<String>, name: &str) {
    if !kinds.iter().any(|existing| existing == name) {
        kinds.push(name.to_owned());
    }
}

/// Whether a schema node accepts JSON null.
#[must_use]
pub fn admits_null(root: &Value, node: &Value) -> bool {
    json_types(root, node).iter().any(|kind| kind == "null")
}

/// Collect the enum values accepted by a schema node.
fn enum_values(root: &Value, node: &Value) -> Vec<String> {
    let mut values: Vec<String> = Vec::new();
    collect_enum_values(root, node, &mut values, 0);
    values
}

/// Whether every alternative restricts the admitted strings to a finite set.
fn enum_is_closed(root: &Value, node: &Value, depth: usize) -> bool {
    if depth > 16 {
        return false;
    }
    let resolved = deref(root, node);
    if resolved.get("enum").is_some() || resolved.get("const").is_some() {
        return true;
    }
    let tagged_object = resolved
        .get("properties")
        .and_then(|properties| properties.get("kind"))
        .is_some_and(|tag| tag.get("const").is_some() || tag.get("enum").is_some());
    if tagged_object {
        return true;
    }
    ["anyOf", "oneOf"]
        .iter()
        .filter_map(|keyword| resolved.get(keyword).and_then(Value::as_array))
        .any(|branches| {
            !branches.is_empty()
                && branches
                    .iter()
                    .all(|branch| enum_is_closed(root, branch, depth.saturating_add(1)))
        })
}

/// Collect enum values across referenced and unioned schema nodes.
fn collect_enum_values(root: &Value, node: &Value, values: &mut Vec<String>, depth: usize) {
    if depth > 16 {
        return;
    }
    let resolved = deref(root, node);
    if let Some(Value::Array(entries)) = resolved.get("enum") {
        for entry in entries {
            if let Value::String(name) = entry {
                push_unique(values, name);
            }
        }
    }
    if let Some(Value::String(name)) = resolved.get("const") {
        push_unique(values, name);
    }
    if let Some(tag) = resolved
        .get("properties")
        .and_then(|properties| properties.get("kind"))
    {
        collect_enum_values(root, tag, values, depth.saturating_add(1));
    }
    for keyword in ["anyOf", "oneOf"] {
        if let Some(Value::Array(branches)) = resolved.get(keyword) {
            for branch in branches {
                collect_enum_values(root, branch, values, depth.saturating_add(1));
            }
        }
    }
}
