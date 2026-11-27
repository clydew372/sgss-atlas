# Build on Ubuntu LTS

This guide covers Ubuntu 24.04 LTS and 26.04 LTS. Atlas needs Git, a C
toolchain for linking Rust, rustup, Bun, uv and PostgreSQL 14 or newer. It's
tested on PostgreSQL 14, 16 and 18; Ubuntu 24.04 ships 16 and 26.04 ships 18.

## Install the tools

1. Install the system packages. Bun's installer needs `unzip`.

   ```sh
   sudo apt update
   sudo apt install build-essential curl git unzip postgresql
   ```

2. Install rustup, Bun and uv with their official installers. Accept the
   defaults when rustup asks.

   ```sh
   curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
   curl -fsSL https://bun.sh/install | bash
   curl -LsSf https://astral.sh/uv/install.sh | sh
   ```

3. Open a new terminal, so that your `PATH` includes `~/.cargo/bin`,
   `~/.bun/bin` and `~/.local/bin`.

## Set up PostgreSQL

The `postgresql` package starts a server and listens on a local socket. Create
a PostgreSQL role with your login name. Atlas then connects as you, with no
password.

```sh
sudo -u postgres createuser --createdb "$USER"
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