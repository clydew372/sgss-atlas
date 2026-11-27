# Contributing

This page explains how to make a change: workflow, commit messages, code
style and docs style. To set up your machine, follow the build guide for your
system, listed in the [README](README.md#quick-start).

## Workflow

1. Turn on the pre-commit hook once per clone. It runs the same gate as CI:

   ```sh
   git config core.hooksPath .githooks
   ```

2. Before you write code, name the requirement or decision the change serves
   and the oracle that will show it works; see [Testing](docs/testing.md).
3. Make the change and its verification together. A bug fix starts with a
   reproduction that fails.
4. Run `bun run check` until it passes. If the change touches the browser,
   also run the page; see the
   [definition of done](docs/testing.md#definition-of-done).
5. Update the one doc page that owns the behavior you changed, and the
   [changelog](CHANGELOG.md) if users can see the change.
6. Read your whole diff back before you commit.

CI runs the gate on Linux, macOS and Windows, and runs the PostgreSQL test and
a server smoke test on Linux. A change merges only when CI passes.

## Commits

Write each commit message for someone who comes back to the change months
later and needs its context, possibly you.

* **One logical change per commit.** If you can't summarize it in a few
  words, split it with `git add -p`. Never mix reformatting with code
  changes, or a rename with new behavior.
* **Summary line:** 50 characters or fewer, in the imperative present tense,
  with no trailing period. For example, "Reject area ids above 65535", not
  "Fixed area id bug".
* **Body:** after one blank line, explain why the change is needed, how it
  works at a high level, and what effects it has, including caveats and any
  measurements. Wrap the body at 72 characters. Cite a decision or
  requirement by ID, such as d23 or R-02 AC-5, when one applies.
* For a fixed defect, name its class from
  [Testing](docs/testing.md#defect-classes) and the check that should have
  caught it.

The goal is that another developer could reproduce the change from its
message alone.

## Code style

Code should explain itself; a comment should explain what the code can't.

* **Names say what a thing is or does in the problem domain.** Write
  `rate_bp`, not `val`. `clippy.toml` bans names that say nothing, such as
  `data` and `helper`.
* **A routine does one thing that its name states fully.** If the honest name
  needs "and", split the routine.
* **Make illegal states unrepresentable.** Parse input at the boundary into
  types that can't hold invalid values, so code past the boundary has nothing
  to recheck.
* **Comments state intent and reasons**, such as why this approach was chosen,
  what a constant means and which source a fixed offset comes from. Don't
  restate the code, put comments at the end of a line, or add banner comments
  that will go stale.
* **Each module starts with a short doc comment** that says what it's
  responsible for. Don't list authors, dates or change history; Git keeps
  those.
* Formatters own layout. Never hand-align code or comments.
* Lint suppressions follow [Lint policy](docs/lint-policy.md).
* Choose the simple design and measure before optimizing; see
  [Performance](docs/performance.md).

## Docs style

The docs follow the
[Google developer documentation style guide](https://developers.google.com/style).
The rules that come up most in this repository are these.

* **The README is the preface and table of contents.** Each page in `docs/`
  is a chapter that owns one topic. Link to the owner rather than repeating
  its content.
* Address the reader as "you", use the present tense and the active voice,
  and keep sentences short.
* Use sentence case for headings. Use numbered lists for steps that happen in
  order and bulleted lists otherwise.
* Format commands, paths, environment variables and code in `code`, and the
  names of UI elements in **bold**.
* Put commands in fenced blocks that run as written from the repository root.
  Run every command you change.
* Use relative links between pages. `bun run check:web` fails on any link
  whose file or heading doesn't exist.
* Cite sources for claims that the code can't show, such as measurements,
  design references and ROM structures.
