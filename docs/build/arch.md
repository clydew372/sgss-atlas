# Build on Arch Linux

Atlas needs Git, a C toolchain for linking Rust, rustup, Bun, uv and
PostgreSQL 14 or newer. Every one of them is in the official repositories.

## Install the tools

```sh
sudo pacman -S --needed base-devel git rustup bun uv postgresql
```

## Set up PostgreSQL

Arch installs PostgreSQL without a database cluster. Create one as the
`postgres` user, start the service, then create a role with your login name.
Atlas then connects as you through the local socket, with no password.

```sh
sudo -iu postgres initdb --locale=C.UTF-8 --encoding=UTF8 -D /var/lib/postgres/data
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
`rust-toolchain.toml` names. If no Python from 3.12 to 3.14 is installed, the
first `bun run check` has uv download one for the map builder's checks. When it
passes, continue with the [quick start](../../README.md#quick-start) or
[Development](../development.md).