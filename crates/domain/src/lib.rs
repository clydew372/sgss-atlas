//! Domain types shared by the SGSS Atlas API and extraction pipeline.
//!
//! Service identity types: the version and build-time git commit reported by
//! the API.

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
    /// Validated lowercase hexadecimal object name captured at build time.
    ObjectName(&'static str),
    /// No accepted object name was available when the binary was built.
    Absent,
}

/// The commit the running binary was built from.
///
/// Reports a validated 40-character lowercase hexadecimal object name unchanged.
/// Missing or malformed values are reported as [`UNKNOWN_COMMIT`].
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

/// Check the exact lowercase hexadecimal format accepted for a commit.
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

    /// Valid 40-character lowercase hexadecimal object name.
    const OBJECT_NAME: &str = "4f3a1c2b9d8e7f6a5b4c3d2e1f0a9b8c7d6e5f4a";

    /// One character below the required length.
    const SHORT: &str = "4f3a1c2b9d8e7f6a5b4c3d2e1f0a9b8c7d6e5f4";

    /// One character above the required length.
    const LONG: &str = "4f3a1c2b9d8e7f6a5b4c3d2e1f0a9b8c7d6e5f4ab";

    /// Correct length, but one hexadecimal digit is uppercase.
    const MIXED_CASE: &str = "4F3a1c2b9d8e7f6a5b4c3d2e1f0a9b8c7d6e5f4a";

    /// Correct length and case, but one character is not hexadecimal.
    const NON_HEX: &str = "4f3a1c2b9d8e7f6a5b4c3d2e1f0a9b8c7d6e5f4z";

    /// Distinguish accepted metadata from the missing-metadata sentinel.
    #[test]
    fn accepted_object_name_is_echoed_unchanged() {
        assert_eq!(Commit::decode(Some(OBJECT_NAME)).as_str(), OBJECT_NAME);
        assert_ne!(Commit::decode(Some(OBJECT_NAME)).as_str(), UNKNOWN_COMMIT);
    }

    #[test]
    fn absent_metadata_reports_the_sentinel() {
        assert_eq!(Commit::decode(None).as_str(), UNKNOWN_COMMIT);
    }

    #[test]
    fn empty_metadata_reports_the_sentinel() {
        assert_eq!(Commit::decode(Some("")).as_str(), UNKNOWN_COMMIT);
    }

    #[test]
    fn short_metadata_reports_the_sentinel() {
        assert_eq!(Commit::decode(Some(SHORT)).as_str(), UNKNOWN_COMMIT);
    }

    /// Reject a valid prefix followed by an extra character.
    #[test]
    fn long_metadata_reports_the_sentinel() {
        assert_eq!(Commit::decode(Some(LONG)).as_str(), UNKNOWN_COMMIT);
    }

    #[test]
    fn mixed_case_metadata_reports_the_sentinel() {
        assert_eq!(Commit::decode(Some(MIXED_CASE)).as_str(), UNKNOWN_COMMIT);
    }

    /// Reject alphanumeric characters outside the hexadecimal alphabet.
    #[test]
    fn non_hex_metadata_reports_the_sentinel() {
        assert_eq!(Commit::decode(Some(NON_HEX)).as_str(), UNKNOWN_COMMIT);
    }

    /// Different validation failures share the same sentinel.
    #[test]
    fn rejected_inputs_share_one_value() {
        assert_eq!(Commit::decode(Some(SHORT)), Commit::decode(Some(NON_HEX)));
    }

    /// Serialize the commit as a string, not its internal enum representation.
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

    /// Keep additions to the public response schema deliberate.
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
