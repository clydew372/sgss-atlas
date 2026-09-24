# Changelog

Notable changes, newest first. One entry per work item.

## 2026-09-22 — CI: the knowledge gate ran off machine-local paths

* `scripts/okf-validate.ts` resolved `file://` resources against the local
  filesystem, so the bundle's fourteen out-of-repo citations passed on the
  authoring workstation and failed on the runner. `file://` is now rejected as
  a target form, and a source this repository cannot contain is cited by a
  `scope:` descriptor, which is what OKF §5.1 provides for an artifact a
  consumer cannot follow. The accepted forms and the reason are recorded in the
  bundle's policy concept.

## 2026-09-22 — R-01: service identity endpoint

* `GET /api/version` reports `{version, commit}`: the crate version of the
  running binary, and the 40-character lowercase hexadecimal git commit it was
  built from, or `"unknown"` when the build carried no valid commit. The commit
  is captured at build time by `crates/domain/build.rs` and never read at
  request time, so the reported identity cannot drift from the compiled binary.
* The status panel renders the reported commit beside the version.

## 2026-09-22 — Phase 0: workflow established

* Established the OKF knowledge bundle under `docs/knowledge/` and recorded the
  confirmed system concept.
* Recorded the reference audit across all eight reference corpora, with a
  verdict and an enforcement mechanism per row.
* Recorded twenty workflow decisions, one per conflict in the register.
* Configured the Rust and TypeScript gates at maximum strictness, plus the
  non-bypassable pre-commit hook and CI job that run them.
* Measured the response-encoding decision, chose the reused-buffer strategy, and
  wired the allocation-count attestation that enforces it.
* Ran the R-01 work item end to end in a fresh session as the Phase 0 dry run,
  which also surfaced a static-asset path mismatch between the API default and
  the frontend build output; fixed and verified on the running surface.
