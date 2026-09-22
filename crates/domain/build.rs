//! Build script for `sgss-domain`: record the git commit this crate was built
//! from.
//!
//! `git rev-parse HEAD` is run at build time and its result is exported as
//! `SGSS_GIT_COMMIT`, which the library reads with `option_env!`. A build with
//! no usable repository — a source tarball, a container without `.git`, an
//! unborn branch — leaves the variable unset, and the library reports its
//! sentinel instead of guessing. The commit is never read at request time, so
//! what the endpoint reports cannot drift from what was compiled.

use std::io::Write as _;
use std::path::{Path, PathBuf};
use std::process::Command;

/// Variable the library reads at compile time.
const COMMIT_VAR: &str = "SGSS_GIT_COMMIT";

/// Repository metadata directory, relative to this crate.
const GIT_DIR: &str = "../../.git";

fn main() {
    let git_dir = PathBuf::from(GIT_DIR);
    announce_inputs(&git_dir);

    let Some(commit) = head_commit() else {
        return;
    };
    emit(&format!("cargo::rustc-env={COMMIT_VAR}={commit}"));
}

/// Resolve the commit `git rev-parse HEAD` reports, if this build has one.
fn head_commit() -> Option<String> {
    let output = Command::new("git")
        .args(["rev-parse", "HEAD"])
        .output()
        .ok()?;
    if !output.status.success() {
        return None;
    }

    let text = String::from_utf8(output.stdout).ok()?;
    let commit = text.trim();
    (!commit.is_empty()).then(|| commit.to_owned())
}

/// Declare the refs whose movement invalidates the recorded commit, so a
/// commit does not leave a stale value in an incremental build.
fn announce_inputs(git_dir: &Path) {
    watch(&git_dir.join("HEAD"));
    watch(&git_dir.join("packed-refs"));

    if let Ok(text) = std::fs::read_to_string(git_dir.join("HEAD"))
        && let Some(reference) = text.strip_prefix("ref: ")
    {
        // Declared unconditionally, including while the branch is unborn and
        // the file does not exist yet. Skipping it here would leave cargo with
        // no input covering the first commit, so the recorded value would stay
        // stale forever after a repository's initial commit.
        emit(&format!(
            "cargo::rerun-if-changed={}",
            git_dir.join(reference.trim()).display()
        ));
    }
}

/// Declare one file cargo must watch. A path that does not exist is skipped, so
/// an unborn branch does not force a rebuild on every invocation.
fn watch(path: &Path) {
    if path.exists() {
        emit(&format!("cargo::rerun-if-changed={}", path.display()));
    }
}

/// Write one cargo directive. A build script that cannot report is not a build
/// failure: the library reports its sentinel instead.
fn emit(directive: &str) {
    let _ = writeln!(std::io::stdout(), "{directive}");
}
