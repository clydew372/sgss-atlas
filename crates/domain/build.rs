//! Build script for `sgss-domain`: record the git commit this crate was built
//! from.
//!
//! `git rev-parse HEAD` is run at build time and its result is exported as
//! `SGSS_GIT_COMMIT`, which the library reads with `option_env!`. A build with
//! no usable repository — a source tarball, a container without `.git`, an
//! unborn branch — leaves the variable unset, and the library reports its
//! sentinel instead of guessing. The commit is never read at request time, so
//! what the endpoint reports cannot drift from what was compiled.

use std::path::Path;
use std::process::Command;

fn main() {
    // Moving HEAD or any ref invalidates the recorded commit. Watching the
    // `refs` directory also catches the first commit on an unborn branch; an
    // absent path is skipped because Cargo would otherwise rerun every build.
    for input in ["HEAD", "refs", "packed-refs"] {
        let path = Path::new("../../.git").join(input);
        if path.exists() {
            println!("cargo::rerun-if-changed={}", path.display());
        }
    }

    let output = Command::new("git").args(["rev-parse", "HEAD"]).output();
    let commit = output
        .ok()
        .filter(|output| output.status.success())
        .and_then(|output| String::from_utf8(output.stdout).ok());
    if let Some(commit) = commit
        .as_deref()
        .map(str::trim)
        .filter(|commit| !commit.is_empty())
    {
        println!("cargo::rustc-env=SGSS_GIT_COMMIT={commit}");
    }
}
