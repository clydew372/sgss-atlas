# Lint policy

Every checker covers the whole tree and treats warnings as errors, and the
tree has zero violations, so there's no baseline file. This page records each
deliberate exception and why it's justified.

## Rules for suppressions

* A suppression names one rule in one place and carries its reason inline.
  Rust uses `#[expect(..., reason = "...")]`, which fails once the condition
  it excuses goes away.
* A new suppression or disabled rule needs a row on this page and a review.
  Lowering a lint level is never the fix for a failing build.
* Nothing checks this page against the source, so reviewers compare each
  change with it.

## Rust

The workspace lints in `Cargo.toml` are the static-verification set from the
[Pragmatic Rust Guidelines](https://microsoft.github.io/rust-guidelines/)
(M-STATIC-VERIFICATION). `clippy.toml` bans names that say nothing, such as
`data`, `helper` and `util`. The vendored `sgss-data` crate keeps its own lint
table and isn't part of the Atlas workspace.

| Relief | Scope | Reason |
| --- | --- | --- |
| Allow `literal_string_with_formatting_args` | Workspace | The guidelines allow it, because log templates contain braces. |
| Allow `multiple_crate_versions` | Workspace | Two `syn` major versions arrive transitively through derive macros and can't converge here (d18). |
| Add `float_arithmetic` and `unsafe_code = "forbid"` | Workspace | Rates are exact basis points, and nothing needs `unsafe` (d14). |
| Expect `map_err_ignore` | The `area` module (`crates/api/src/area.rs` and `area/location.rs`) | Request rejections map to fixed, client-safe errors on purpose. |
| Expect `too_many_lines` | `exercise_location_lifecycle` in `crates/api/src/tests.rs` | One regression proves replacement, reads, identity switching and rollback together. |

## TypeScript

`tsconfig.json` is strict, including `noUncheckedIndexedAccess`,
`exactOptionalPropertyTypes` and `noPropertyAccessFromIndexSignature`.
`skipLibCheck` skips only declaration files. Biome formats and ESLint lints.

| Relief | Scope | Reason |
| --- | --- | --- |
| `no-console` off | `scripts/**/*.ts`, `vite.config.ts` | Command-line tools report on standard streams. It stays an error in `src/`. |
| `restrict-template-expressions` allows numbers | Project | Measurements and status codes are interpolated; objects and booleans stay errors. |
| `ban-ts-comment` | Project | `@ts-ignore` is banned, and `@ts-expect-error` needs a reason of at least 20 characters. |
| `no-unused-vars` ignores names starting with `_` | Project | A leading underscore marks a binding that's unused on purpose. |

ESLint skips `dist/`, dependencies, `target/`, `vendor/`, declaration files
and the map builder's `.venv/`. Biome skips the same directories and anything
`.gitignore` lists.

## Python

The map builder runs Ruff format, Ruff check (rule sets E, F, W, I, B, UP,
SIM, RUF, PERF, NPY and PL), basedpyright in `standard` mode, vulture at 60%
confidence and `unittest`.

| Relief | Scope | Reason |
| --- | --- | --- |
| `PLR2004` off | Whole tool | Binary layouts are parsed at fixed offsets, and each literal names its source structure in a comment. |
| `B018` off | `vulture_allowlist.py` | The allowlist format is bare expressions (moderngl GL-state attributes). |
| `pyright: ignore[reportArgumentType]` | `Renderer.__init__` in `render_gl.py` | moderngl's stub types `create_context(backend=...)` wrongly. |
