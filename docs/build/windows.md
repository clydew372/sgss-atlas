# Build on Windows

This guide covers Windows 10 and 11 with
[winget](https://learn.microsoft.com/windows/package-manager/winget/). Atlas
needs Git, the Microsoft C++ build tools for linking Rust, rustup, Bun, uv and
PostgreSQL 14 or newer. Run the commands in PowerShell.

## Install the tools

1. Install the C++ build tools. This takes several minutes.

   ```powershell
   winget install --id Microsoft.VisualStudio.2022.BuildTools --exact --override "--wait --passive --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended"
   ```

2. Install Git, rustup, Bun and uv:

   ```powershell
   winget install --id Git.Git --exact
   winget install --id Rustlang.Rustup --exact
   winget install --id Oven-sh.Bun --exact
   winget install --id astral-sh.uv --exact
   ```

3. Install PostgreSQL. The installer opens; choose a password for the
   `postgres` superuser, and keep the default port, 5432.

   ```powershell
   winget install --id PostgreSQL.PostgreSQL.18 --exact --interactive
   ```

4. Open a new PowerShell window, so that it sees the updated `PATH`.

## Set up PostgreSQL

The installer runs PostgreSQL as a Windows service but doesn't put its
commands on the `PATH`. Create the database as `postgres`; `createdb` asks for
the password you chose.

```powershell
& "$env:ProgramFiles\PostgreSQL\18\bin\createdb.exe" -U postgres sgss_atlas
```

Atlas connects over TCP with that password. Set `DATABASE_URL` in each
terminal where you run Atlas, replacing `YOUR_PASSWORD`:

```powershell
$env:DATABASE_URL = "postgres://postgres:YOUR_PASSWORD@localhost/sgss_atlas"
```

## Build and check

```powershell
git clone https://github.com/clydew372/sgss-atlas.git
cd sgss-atlas
rustup toolchain install
bun install
bun run check
```

`rustup toolchain install` installs the Rust version and components that
`rust-toolchain.toml` names. If no Python from 3.12 to 3.14 is installed, the
first `bun run check` has uv download one for the map builder's checks. The
repository checks out with LF line endings whatever your Git settings, so the
format checks see the same bytes as on Linux.

## Run Atlas

With `DATABASE_URL` set as above:

```powershell
bun run import vendor/sgss-data/fixtures/dataset-v3/valid.json
bun run serve
```

Open <http://127.0.0.1:8080>. [Development](../development.md) covers the
other tasks. Its examples use `export NAME=value`, which in PowerShell is
`$env:NAME = "value"`.

Rebuilding the overworld map needs Linux, because the renderer uses headless
EGL; see [Map and sprite assets](../assets.md#rebuild-the-overworld-map).
