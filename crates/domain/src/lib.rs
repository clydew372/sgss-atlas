//! Domain types shared by the SGSS Atlas API and extraction pipeline.
//!
//! Service identity types: the version and build-time git commit reported by
//! the API.

use serde::Serialize;

/// Version of the binary that answered the request, from the crate manifest.
pub const VERSION: &str = env!("CARGO_PKG_VERSION");

/// Reported for the commit field when the build carried no usable commit.
pub const UNKNOWN_COMMIT: &str = "unknown";

/// Commit exported by `build.rs`, or `None` when the build had no usable
/// repository. Read at compile time; never read at request time.
const BUILD_COMMIT: Option<&str> = option_env!("SGSS_GIT_COMMIT");

/// The commit the running binary was built from.
///
/// Holds a validated 40-character lowercase hexadecimal object name, or
/// [`UNKNOWN_COMMIT`] when the build value was missing or malformed. The field
/// is private, so [`Commit::decode`] alone guards that invariant.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(transparent)]
pub struct Commit(&'static str);

impl Commit {
    /// Decode a build-time commit value into the value the endpoint reports.
    #[must_use]
    pub fn decode(build_commit: Option<&'static str>) -> Self {
        match build_commit {
            Some(name)
                if name.len() == 40
                    && name
                        .bytes()
                        .all(|byte| matches!(byte, b'0'..=b'9' | b'a'..=b'f')) =>
            {
                Self(name)
            }
            _ => Self(UNKNOWN_COMMIT),
        }
    }

    /// The value reported for the commit field.
    #[must_use]
    pub const fn as_str(&self) -> &'static str {
        self.0
    }
}

/// Identity payload returned by `GET /api/version`.
///
/// Exactly two keys: the crate version of the running binary, and the commit
/// it was built from.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct ServiceIdentity {
    /// Version of the running binary.
    pub version: &'static str,
    /// Commit the running binary was built from.
    pub commit: Commit,
}

impl ServiceIdentity {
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
    use serde_json::json;

    use super::{Commit, ServiceIdentity, UNKNOWN_COMMIT, VERSION};

    /// Valid 40-character lowercase hexadecimal object name.
    const OBJECT_NAME: &str = "4f3a1c2b9d8e7f6a5b4c3d2e1f0a9b8c7d6e5f4a";

    #[test]
    fn only_a_lowercase_hex_object_name_is_reported_unchanged() {
        assert_eq!(Commit::decode(Some(OBJECT_NAME)).as_str(), OBJECT_NAME);
        for rejected in [
            None,
            Some(""),
            Some("4f3a1c2b9d8e7f6a5b4c3d2e1f0a9b8c7d6e5f4"),
            Some("4f3a1c2b9d8e7f6a5b4c3d2e1f0a9b8c7d6e5f4ab"),
            Some("4F3a1c2b9d8e7f6a5b4c3d2e1f0a9b8c7d6e5f4a"),
            Some("4f3a1c2b9d8e7f6a5b4c3d2e1f0a9b8c7d6e5f4z"),
        ] {
            assert_eq!(
                Commit::decode(rejected),
                Commit(UNKNOWN_COMMIT),
                "{rejected:?}"
            );
        }
    }

    /// The public identity schema is exactly the version and the commit text.
    #[test]
    fn payload_is_the_version_and_commit_text() -> Result<(), serde_json::Error> {
        let payload = ServiceIdentity {
            version: VERSION,
            commit: Commit::decode(Some(OBJECT_NAME)),
        };
        assert_eq!(
            serde_json::to_value(payload)?,
            json!({ "version": VERSION, "commit": OBJECT_NAME })
        );
        Ok(())
    }
}
