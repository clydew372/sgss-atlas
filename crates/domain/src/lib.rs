//! Domain types shared by the SGSS Atlas API and extraction pipeline.
//!
//! Phase 0 scaffold. This crate carries service identity: the version of the
//! running binary, and the git commit it was built from. Domain modelling
//! (areas, encounters, items) is Phase 1 work driven by the confirmed
//! requirements concept.

use serde::Serialize;
use serde::ser::Serializer;

/// Version of the binary that answered the request, from the crate manifest.
pub const VERSION: &str = env!("CARGO_PKG_VERSION");

/// Reported for the commit field when the build carried no usable commit.
pub const UNKNOWN_COMMIT: &str = "unknown";

/// Characters in a git object name: lowercase hexadecimal, exactly 40.
const OBJECT_NAME_LENGTH: usize = 40;

/// Commit exported by `build.rs`, or `None` when the build had no usable
/// repository. Read at compile time; never read at request time.
const BUILD_COMMIT: Option<&str> = option_env!("SGSS_GIT_COMMIT");

/// Where the reported commit came from.
///
/// Private, so the invariant [`Commit`] promises — an accepted value is a
/// well-formed object name — is guarded by [`Commit::decode`] alone.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum CommitSource {
    /// A build-time value inside the accepted domain.
    ObjectName(&'static str),
    /// No valid commit was available at build time.
    Absent,
}

/// The commit the running binary was built from.
///
/// Either a validated 40-character lowercase hexadecimal object name, echoed
/// unchanged, or [`UNKNOWN_COMMIT`]. The whole complement of the accepted
/// domain — absent, empty, wrong length, wrong case, wrong alphabet — maps to
/// that one value, so no input lacks a defined answer.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Commit(CommitSource);

impl Commit {
    /// Decode a build-time commit value into the value the endpoint reports.
    #[must_use]
    pub fn decode(build_commit: Option<&'static str>) -> Self {
        match build_commit {
            Some(candidate) if is_object_name(candidate) => {
                Self(CommitSource::ObjectName(candidate))
            }
            _ => Self(CommitSource::Absent),
        }
    }

    /// The value reported for the commit field.
    #[must_use]
    pub const fn as_str(&self) -> &'static str {
        match self.0 {
            CommitSource::ObjectName(name) => name,
            CommitSource::Absent => UNKNOWN_COMMIT,
        }
    }
}

impl Serialize for Commit {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(self.as_str())
    }
}

/// True for exactly 40 lowercase hexadecimal characters.
fn is_object_name(candidate: &str) -> bool {
    candidate.len() == OBJECT_NAME_LENGTH
        && candidate
            .bytes()
            .all(|byte| matches!(byte, b'0'..=b'9' | b'a'..=b'f'))
}

/// Identity payload returned by `GET /api/version`.
///
/// Exactly two keys: the crate version of the running binary, and the commit
/// it was built from.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct VersionInfo {
    /// Version of the running binary.
    pub version: &'static str,
    /// Commit the running binary was built from.
    pub commit: Commit,
}

impl VersionInfo {
    /// Build the identity payload for the running binary.
    #[must_use]
    pub fn current() -> Self {
        Self {
            version: VERSION,
            commit: Commit::decode(BUILD_COMMIT),
        }
    }
}

#[cfg(test)]
mod tests {
    use std::collections::BTreeSet;

    use serde_json::Value;

    use super::{Commit, UNKNOWN_COMMIT, VERSION, VersionInfo};

    /// Interior point of the decision table: 40 lowercase hexadecimal
    /// characters.
    const OBJECT_NAME: &str = "4f3a1c2b9d8e7f6a5b4c3d2e1f0a9b8c7d6e5f4a";

    /// Off-point by length: 39 characters.
    const SHORT: &str = "4f3a1c2b9d8e7f6a5b4c3d2e1f0a9b8c7d6e5f4";

    /// Off-point by length: 41 characters.
    const LONG: &str = "4f3a1c2b9d8e7f6a5b4c3d2e1f0a9b8c7d6e5f4ab";

    /// On-point by length, off-point by case: one uppercase hexadecimal digit.
    const MIXED_CASE: &str = "4F3a1c2b9d8e7f6a5b4c3d2e1f0a9b8c7d6e5f4a";

    /// On-point by length and case, off-point by alphabet: one non-hex
    /// character.
    const NON_HEX: &str = "4f3a1c2b9d8e7f6a5b4c3d2e1f0a9b8c7d6e5f4z";

    /// Interior point: an accepted value is echoed unchanged, and it differs
    /// from the sentinel, so an implementation returning one constant fails
    /// here or in the rejection rows.
    #[test]
    fn accepted_object_name_is_echoed_unchanged() {
        assert_eq!(Commit::decode(Some(OBJECT_NAME)).as_str(), OBJECT_NAME);
        assert_ne!(Commit::decode(Some(OBJECT_NAME)).as_str(), UNKNOWN_COMMIT);
    }

    /// Absent metadata is reported, never guessed.
    #[test]
    fn absent_metadata_reports_the_sentinel() {
        assert_eq!(Commit::decode(None).as_str(), UNKNOWN_COMMIT);
    }

    /// Empty is absent, not a value.
    #[test]
    fn empty_metadata_reports_the_sentinel() {
        assert_eq!(Commit::decode(Some("")).as_str(), UNKNOWN_COMMIT);
    }

    /// Length is part of the format: a 39-character value is rejected. Catches
    /// a length comparison that accepts a short value.
    #[test]
    fn short_metadata_reports_the_sentinel() {
        assert_eq!(Commit::decode(Some(SHORT)).as_str(), UNKNOWN_COMMIT);
    }

    /// Length is part of the format: a 41-character value is rejected. Catches
    /// a prefix-accepting or `>=` length comparison.
    #[test]
    fn long_metadata_reports_the_sentinel() {
        assert_eq!(Commit::decode(Some(LONG)).as_str(), UNKNOWN_COMMIT);
    }

    /// Case is part of the format: a 40-character mixed-case value is rejected.
    /// Catches an alphabet check that accepts uppercase hexadecimal.
    #[test]
    fn mixed_case_metadata_reports_the_sentinel() {
        assert_eq!(Commit::decode(Some(MIXED_CASE)).as_str(), UNKNOWN_COMMIT);
    }

    /// Alphabet is part of the format: a 40-character non-hex value is
    /// rejected. Catches a check that accepts any ASCII alphanumeric.
    #[test]
    fn non_hex_metadata_reports_the_sentinel() {
        assert_eq!(Commit::decode(Some(NON_HEX)).as_str(), UNKNOWN_COMMIT);
    }

    /// Domain closure: two different rejected inputs produce the same value,
    /// so the complement of the accepted domain is reported as one sentinel.
    #[test]
    fn rejected_inputs_share_one_value() {
        assert_eq!(Commit::decode(Some(SHORT)), Commit::decode(Some(NON_HEX)));
    }

    /// Interior point through the response body: the payload carries the
    /// decoded commit as that string, not as a debug rendering of the type.
    #[test]
    fn payload_reports_the_commit_unchanged() {
        let payload = serde_json::to_value(VersionInfo {
            version: VERSION,
            commit: Commit::decode(Some(OBJECT_NAME)),
        })
        .unwrap_or(Value::Null);

        assert_eq!(
            payload.get("commit").and_then(Value::as_str),
            Some(OBJECT_NAME)
        );
    }

    /// Interface: the key set is exactly `{version, commit}`, so adding a
    /// field to the payload is a deliberate change rather than an accident.
    #[test]
    fn payload_has_exactly_the_version_and_commit_keys() {
        let payload = serde_json::to_value(VersionInfo::current()).unwrap_or(Value::Null);
        let keys: Option<BTreeSet<&str>> = payload
            .as_object()
            .map(|object| object.keys().map(String::as_str).collect());
        let expected = BTreeSet::from(["version", "commit"]);

        assert_eq!(keys, Some(expected), "payload was {payload}");
    }
}
