//! Command-line argument decoding and option lookup.

use std::ffi::OsString;

/// Read command-line arguments as Unicode strings, rejecting non-Unicode text.
///
/// # Errors
///
/// Returns the first argument that cannot be converted into a UTF-8 string.
pub fn arguments() -> Result<Vec<String>, OsString> {
    let mut arguments = Vec::new();
    for raw in std::env::args_os().skip(1) {
        arguments.push(raw.into_string()?);
    }
    Ok(arguments)
}

/// Return the value after the first matching option, if it has one.
#[must_use]
pub fn option(arguments: &[String], name: &str) -> Option<String> {
    let position = arguments.iter().position(|entry| entry == name)?;
    arguments.get(position.saturating_add(1)).cloned()
}

#[cfg(test)]
mod tests {
    use super::option;

    #[test]
    fn finds_matching_option() {
        let args = vec![
            "--flag".to_owned(),
            "--path".to_owned(),
            "target.json".to_owned(),
        ];
        assert_eq!(option(&args, "--path"), Some("target.json".to_owned()));
        assert_eq!(option(&args, "--flag"), Some("--path".to_owned()));
        assert_eq!(option(&args, "--missing"), None);
    }

    #[test]
    fn handles_trailing_option_without_value() {
        let args = vec!["--path".to_owned()];
        assert_eq!(option(&args, "--path"), None);
    }
}
