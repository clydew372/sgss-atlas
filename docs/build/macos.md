# Build on macOS

This guide uses [Homebrew](https://brew.sh). Atlas needs Git, Apple's command
line tools for linking Rust, rustup, Bun, uv and PostgreSQL 14 or newer.

## Install the tools

1. Install Apple's command line tools, unless you already have Xcode:

   ```sh
   xcode-select --install
   ```

2. Install the rest with Homebrew:

   ```sh
   brew install git rustup bun uv postgresql@18
   ```

3. Homebrew doesn't link `rustup` or `postgresql@18` into its `bin`
   directory, so that they can't shadow other installations. Add both to your
   `PATH`, then open a new terminal:

   ```sh
   echo 'export PATH="$(brew --prefix rustup)/bin:$(brew --prefix postgresql@18)/bin:$PATH"' >> ~/.zshrc
   ```

## Set up PostgreSQL

Homebrew's PostgreSQL creates a role with your login name when it's installed.
Start the service and create the database; Atlas connects as you through the
local socket, with no password.

```sh
brew services start postgresql@18
createdb sgss_atlas
```

## Build and check

```sh
git clone https://github.com/clydew372/sgss-atlas.git
cd sgss-atlas
rustup toolchain install
bun install
bun run check
```

`rustup toolchain install` installs the Rust version and components that
`rust-toolchain.toml` names. If no Python from 3.12 to 3.14 is installed, the
first `bun run check` has uv download one for the map builder's checks. When it
passes, continue with the [quick start](../../README.md#quick-start) or
[Development](../development.md).