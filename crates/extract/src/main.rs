//! Command-line entry point for the SGSS Atlas extraction pipeline.
//!
//! Usage: `sgss-extract <rom-image>`. Reports the ROM's identifying header
//! fields. Table extraction is Phase 1 work.

use std::env;
use std::fs;
use std::process::ExitCode;

use anyhow::Context as _;
use sgss_extract::RomHeader;
use tracing::info;
use tracing_subscriber::EnvFilter;
use tracing_subscriber::layer::SubscriberExt as _;
use tracing_subscriber::util::SubscriberInitExt as _;

/// Read the ROM path from the first positional argument.
fn rom_path() -> anyhow::Result<String> {
    let mut args = env::args().skip(1);
    args.next().context("usage: sgss-extract <rom-image>")
}

fn main() -> ExitCode {
    tracing_subscriber::registry()
        .with(EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new("info")))
        .with(tracing_subscriber::fmt::layer().json())
        .init();

    let Ok(path) = rom_path() else {
        return ExitCode::from(2);
    };

    match inspect(&path) {
        Ok(()) => ExitCode::SUCCESS,
        Err(error) => {
            info!(%error, "extraction failed");
            ExitCode::FAILURE
        }
    }
}

/// Load the ROM and report its header fields.
fn inspect(path: &str) -> anyhow::Result<()> {
    let image = fs::read(path).with_context(|| format!("reading ROM image {path}"))?;
    let header = RomHeader::parse(&image)?;

    info!(
        title = %header.title,
        game_code = %header.game_code,
        bytes = image.len(),
        "read ROM header"
    );

    Ok(())
}
