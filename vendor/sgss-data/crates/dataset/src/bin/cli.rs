//! The `sgss-data` command line.
//!
//! Three subcommands, each of which the gate runs: `schema` prints the
//! canonical schema, `check-schema` fails when the committed copy has drifted,
//! and `attest` validates fixture datasets and recipes. Case recipes materialize
//! against `valid.json`; standalone `invalid-*.json` datasets remain supported
//! for external `--fixtures DIR` users.
//!
//! Output goes through the locked standard streams rather than the printing
//! macros, because the crate denies `print_stdout` and `print_stderr` so that
//! no library code can write to a consumer's terminal.

use std::collections::BTreeMap;
use std::io::{self, Write as _};
use std::path::{Path, PathBuf};
use std::process::ExitCode;

use serde_json::Value;
use sgss_data::cli::option;
use sgss_data::conformance::{Report, attest};
use sgss_data::contract::Expectations;
use sgss_data::error::ConformanceError;

use sgss_data::fixtures;
use sgss_data::model::{Dataset, SchemaVersion};
use sgss_data::schema;

/// Default directory containing committed dataset fixtures.
const DEFAULT_FIXTURES: &str = "fixtures/dataset-v3";

/// Default path to the consumer input-domain contract.
const DEFAULT_CONTRACT: &str = "contract/consumer-expectations.json";

/// File recording the expected rejection for each invalid fixture.
const EXPECTATIONS_FILE: &str = "rejections.json";

fn main() -> ExitCode {
    let mut out = io::stdout().lock();
    let mut err = io::stderr().lock();
    match run(&mut out) {
        Ok(()) => ExitCode::SUCCESS,
        Err(error) => {
            let _ = writeln!(err, "error: {error}");
            ExitCode::FAILURE
        }
    }
}

/// Run the selected CLI command and write its result to `out`.
fn run(out: &mut impl io::Write) -> Result<(), ConformanceError> {
    let arguments = arguments()?;
    let Some((command, rest)) = arguments.split_first() else {
        return Err(usage());
    };

    match command.as_str() {
        "schema" => {
            let text = schema::canonical(&schema::generate()?)?;
            let _ = out.write_all(text.as_bytes());
            Ok(())
        }
        "check-schema" => {
            let path = option(rest, "--path")
                .unwrap_or_else(|| schema::path(SchemaVersion::SUPPORTED.major));
            schema::check_committed(&path)?;
            let _ = writeln!(out, "schema up to date: {path}");
            Ok(())
        }
        "attest" => {
            let contract =
                option(rest, "--contract").unwrap_or_else(|| DEFAULT_CONTRACT.to_owned());
            if let Some(path) = option(rest, "--dataset") {
                return attest_one(&path, &contract, out);
            }
            let fixtures = PathBuf::from(
                option(rest, "--fixtures").unwrap_or_else(|| DEFAULT_FIXTURES.to_owned()),
            );
            attest_command(&fixtures, &contract, out)
        }
        other => Err(ConformanceError::Usage(format!(
            "unknown command {other:?}; expected schema, check-schema, or attest"
        ))),
    }
}

/// Read process arguments and reject values that are not valid UTF-8.
fn arguments() -> Result<Vec<String>, ConformanceError> {
    sgss_data::cli::arguments().map_err(|rejected| {
        ConformanceError::Usage(format!(
            "argument {} is not valid text",
            rejected.to_string_lossy()
        ))
    })
}

/// Describe the commands and options accepted by this binary.
fn usage() -> ConformanceError {
    ConformanceError::Usage(
        "usage: sgss-data <schema|check-schema|attest> [--path P] [--fixtures DIR] [--dataset P] [--contract P]"
            .to_owned(),
    )
}

/// Attest one dataset document and check the consumer-domain span.
///
/// A producer points this at what it just wrote: the same checks the fixtures
/// exercise, over a document nobody curated. The dataset is derived from a ROM
/// image and is never committed, so this is the command a run ends with rather
/// than one the gate runs.
fn attest_one(
    path: &str,
    contract_path: &str,
    out: &mut impl io::Write,
) -> Result<(), ConformanceError> {
    let text = std::fs::read_to_string(path).map_err(|source| ConformanceError::Io {
        path: path.to_owned(),
        source,
    })?;
    let dataset = Dataset::parse(&text)?;
    let report = attest(&dataset)?;
    let _ = writeln!(
        out,
        "{path}: {} record(s), {} provenance entries, {} standard-data fallback(s)",
        report.records, report.provenance_entries, report.fallbacks
    );
    let tree = schema::generate()?;
    let contract =
        std::fs::read_to_string(contract_path).map_err(|source| ConformanceError::Io {
            path: contract_path.to_owned(),
            source,
        })?;
    let expectations = Expectations::parse(&contract, contract_path)?;
    let checked = sgss_data::contract::check_span(&tree, &expectations)?;
    let _ = writeln!(
        out,
        "consumer domain: {checked} requirement(s) spanned across {} consumer(s)",
        expectations.consumers.len()
    );
    Ok(())
}

/// Attest fixtures and verify that the schema spans consumer expectations.
fn attest_command(
    fixtures: &Path,
    contract_path: &str,
    out: &mut impl io::Write,
) -> Result<(), ConformanceError> {
    let (accepted, rejected, totals) = attest_fixtures(fixtures, out)?;
    if accepted == 0 {
        return Err(ConformanceError::Usage(format!(
            "{} contains no valid fixture",
            fixtures.display()
        )));
    }
    if rejected == 0 {
        return Err(ConformanceError::Usage(format!(
            "{} contains no invalid fixture, so no rule is pinned",
            fixtures.display()
        )));
    }

    let tree = schema::generate()?;
    let text = std::fs::read_to_string(contract_path).map_err(|source| ConformanceError::Io {
        path: contract_path.to_owned(),
        source,
    })?;
    let expectations = Expectations::parse(&text, contract_path)?;
    let checked = sgss_data::contract::check_span(&tree, &expectations)?;

    let _ = writeln!(
        out,
        "accepted {accepted} fixture(s), rejected {rejected}: {} records, {} provenance entries, {} standard-data fallback(s)",
        totals.records, totals.provenance_entries, totals.fallbacks
    );
    let _ = writeln!(
        out,
        "consumer domain: {checked} requirement(s) spanned across {} consumer(s)",
        expectations.consumers.len()
    );
    Ok(())
}

/// Result of validating one fixture against its recorded expectation.
#[derive(Debug)]
enum FixtureAttestation {
    /// The fixture passed validation and its report totals were accepted.
    Accepted(Report),
    /// The fixture was rejected for its recorded reason.
    Rejected,
}
/// Shared inputs for validating each fixture in one directory.
struct FixtureContext<'a> {
    /// Recorded rejection substrings.
    expectations: &'a BTreeMap<String, String>,
    /// Path to the rejection mapping file.
    expectations_path: &'a Path,
    /// Accepted dataset used as the base for case recipes.
    base: Option<&'a Value>,
}

/// Read all JSON fixture paths from a directory, sorted by path.
///
/// # Errors
///
/// Returns [`ConformanceError::Io`] if the directory cannot be read.
fn fixture_paths(directory: &Path) -> Result<Vec<PathBuf>, ConformanceError> {
    let mut names: Vec<PathBuf> = Vec::new();
    let entries = std::fs::read_dir(directory).map_err(|source| ConformanceError::Io {
        path: directory.display().to_string(),
        source,
    })?;
    for entry in entries {
        let entry = entry.map_err(|source| ConformanceError::Io {
            path: directory.display().to_string(),
            source,
        })?;
        let path = entry.path();
        if path
            .extension()
            .is_some_and(|extension| extension == "json")
        {
            names.push(path);
        }
    }
    names.sort();
    Ok(names)
}

/// Materialize and attest a fixture, preserving the rejection case it exercises.
///
/// # Errors
/// Returns [`ConformanceError::Io`] if the fixture cannot be read,
/// [`ConformanceError::Usage`] if rejection reasons disagree or rules are unverified,
/// or the underlying [`ConformanceError`] on unexpected validation failure.
fn check_fixture(
    path: &Path,
    name: &str,
    context: &FixtureContext<'_>,
    out: &mut impl io::Write,
) -> Result<FixtureAttestation, ConformanceError> {
    let expects_rejection = name.starts_with("invalid") || name.ends_with(".case.json");
    let path_text = path.display().to_string();
    let text = std::fs::read_to_string(path).map_err(|source| ConformanceError::Io {
        path: path_text.clone(),
        source,
    })?;
    let outcome = if name.ends_with(".case.json") {
        let base = context.base.ok_or_else(|| {
            ConformanceError::Usage(format!(
                "{path_text}: fixture case requires a same-directory valid.json base"
            ))
        })?;
        let materialized = fixtures::apply_case(base, &text, &path_text)?;
        let materialized_text =
            serde_json::to_string(&materialized).map_err(|source| ConformanceError::Json {
                path: path_text,
                source,
            })?;
        Dataset::parse(&materialized_text).and_then(|dataset| attest(&dataset))
    } else {
        Dataset::parse(&text).and_then(|dataset| attest(&dataset))
    };

    match (expects_rejection, outcome) {
        (true, Err(error)) => {
            let expected = context.expectations.get(name).ok_or_else(|| {
                ConformanceError::Usage(format!(
                    "{name} is named invalid but carries no recorded expectation in {}",
                    context.expectations_path.display()
                ))
            })?;
            let reason = error.to_string();
            if !reason.contains(expected.as_str()) {
                return Err(ConformanceError::Usage(format!(
                    "{name} was rejected for the wrong reason: {reason}; expected {expected:?}"
                )));
            }
            let _ = writeln!(out, "rejected {name}: {error}");
            Ok(FixtureAttestation::Rejected)
        }
        (false, Ok(report)) => {
            let _ = writeln!(out, "accepted {name}: {} records", report.records);
            Ok(FixtureAttestation::Accepted(report))
        }
        (true, Ok(_)) => Err(ConformanceError::Usage(format!(
            "{name} is named invalid but was accepted; the rule it pins is unverified"
        ))),
        (false, Err(error)) => Err(error),
    }
}

/// Validate every fixture in a directory against the recorded expectation for
/// its rejection, returning the counts and the totals of the accepted ones.
///
/// An `invalid-*.case.json` recipe is materialized against `valid.json`, and a
/// standalone `invalid-*.json` fixture is also required to fail for its recorded
/// reason. Without the expectation, malformed input could satisfy the check and
/// a case could stop exercising its rule while the gate stayed green.
///
/// # Errors
///
/// Returns [`ConformanceError::Io`] if files cannot be read,
/// [`ConformanceError::Json`] if a case descriptor contains invalid JSON,
/// [`ConformanceError::Type`] if rejection expectations are malformed or contain
/// duplicate keys, or [`ConformanceError::Usage`] on attestation discrepancies.
fn attest_fixtures(
    directory: &Path,
    out: &mut impl io::Write,
) -> Result<(usize, usize, Report), ConformanceError> {
    let names = fixture_paths(directory)?;
    let expectations_path = directory.join(EXPECTATIONS_FILE);
    let expectations_text =
        std::fs::read_to_string(&expectations_path).map_err(|source| ConformanceError::Io {
            path: expectations_path.display().to_string(),
            source,
        })?;
    let expectations_path_text = expectations_path.display().to_string();
    let expectations =
        fixtures::parse_unique_string_map(&expectations_text, &expectations_path_text)?;

    let recipe_path = names.iter().find(|path| {
        path.file_name()
            .is_some_and(|name| name.to_string_lossy().ends_with(".case.json"))
    });
    let base = if let Some(recipe_path) = recipe_path {
        let base_path = directory.join("valid.json");
        if !names
            .iter()
            .any(|path| path.file_name().is_some_and(|name| name == "valid.json"))
        {
            return Err(ConformanceError::Usage(format!(
                "{} requires a same-directory valid.json base",
                recipe_path.display()
            )));
        }
        let base_path_text = base_path.display().to_string();
        let base_text =
            std::fs::read_to_string(&base_path).map_err(|source| ConformanceError::Io {
                path: base_path_text.clone(),
                source,
            })?;
        Some(
            serde_json::from_str(&base_text).map_err(|source| ConformanceError::Json {
                path: base_path_text,
                source,
            })?,
        )
    } else {
        None
    };
    let mut accepted = 0_usize;
    let mut rejected = 0_usize;
    let mut totals = Report::default();
    let mut seen_expectations: Vec<String> = Vec::new();
    let context = FixtureContext {
        expectations: &expectations,
        expectations_path: &expectations_path,
        base: base.as_ref(),
    };
    for path in names {
        let name = path.file_name().map_or_else(
            || path.display().to_string(),
            |file| file.to_string_lossy().into_owned(),
        );
        if name == EXPECTATIONS_FILE {
            continue;
        }
        match check_fixture(&path, &name, &context, out)? {
            FixtureAttestation::Accepted(report) => {
                accepted = accepted.saturating_add(1);
                totals.records = totals.records.saturating_add(report.records);
                totals.provenance_entries = totals
                    .provenance_entries
                    .saturating_add(report.provenance_entries);
                totals.fallbacks = totals.fallbacks.saturating_add(report.fallbacks);
            }
            FixtureAttestation::Rejected => {
                seen_expectations.push(name);
                rejected = rejected.saturating_add(1);
            }
        }
    }

    for recorded in expectations.keys() {
        if !seen_expectations.iter().any(|seen| seen == recorded) {
            return Err(ConformanceError::Usage(format!(
                "{} records an expectation for {recorded}, which is not a rejected fixture",
                expectations_path.display()
            )));
        }
    }
    Ok((accepted, rejected, totals))
}
