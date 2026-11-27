# Build on Fedora

This guide covers current Fedora Workstation releases. Atlas needs Git, a C
toolchain for linking Rust, rustup, Bun, uv and PostgreSQL 14 or newer.

## Install the tools

1. Install the system packages. Bun's installer needs `unzip`.

   ```sh
   sudo dnf install gcc git unzip uv postgresql-server
   ```

2. Install rustup and Bun with their official installers. Accept the
   defaults when rustup asks.

   ```sh
   curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
   curl -fsSL https://bun.sh/install | bash
   ```

3. Install Python 3.14 for the map builder's checks. Its pinned dependencies
   support Python 3.12 to 3.14, which can be older than Fedora's system
   Python, and Fedora's `uv` downloads an interpreter only when you ask it
   to.

   ```sh
   uv python install 3.14
   ```

4. Open a new terminal, so that your `PATH` includes `~/.cargo/bin` and
   `~/.bun/bin`.

## Set up PostgreSQL

Fedora installs PostgreSQL without a database cluster. Create one, start the
service, then create a role with your login name. Atlas then connects as you
through the local socket, with no password.

```sh
sudo postgresql-setup --initdb
sudo systemctl enable --now postgresql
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
`rust-toolchain.toml` names. When `bun run check` passes, continue with the
[quick start](../../README.md#quick-start) or [Development](../development.md).
