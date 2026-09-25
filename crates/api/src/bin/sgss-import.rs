//! Import one producer-attested dataset document into PostgreSQL.
//!
//! Usage: `DATABASE_URL=... cargo run -p sgss-api --bin sgss-import -- dataset.json`.

use std::env;
use std::fs;
use std::path::PathBuf;

use anyhow::Context as _;
use sgss_api::importer::import_json;
use sqlx::postgres::PgPoolOptions;
use tracing::info;
use tracing_subscriber::EnvFilter;
use tracing_subscriber::layer::SubscriberExt as _;
use tracing_subscriber::util::SubscriberInitExt as _;

/// Read and publish the complete producer document supplied as the only argument.
#[tokio::main]
async fn main() -> anyhow::Result<()> {
    tracing_subscriber::registry()
        .with(EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new("info")))
        .with(tracing_subscriber::fmt::layer().json())
        .init();

    let mut arguments = env::args_os().skip(1);
    let path = arguments
        .next()
        .map(PathBuf::from)
        .context("usage: sgss-import <complete-v4-dataset.json>")?;
    anyhow::ensure!(
        arguments.next().is_none(),
        "usage: sgss-import <complete-v4-dataset.json>"
    );
    let document = fs::read_to_string(&path)
        .with_context(|| format!("reading dataset document {}", path.display()))?;
    let database_url = env::var("DATABASE_URL").context("DATABASE_URL is required")?;
    let pool = PgPoolOptions::new()
        .max_connections(1)
        .connect(&database_url)
        .await
        .context("connecting to PostgreSQL")?;

    let receipt = import_json(&pool, &document, &path.display().to_string()).await?;
    info!(
        dataset_id = %receipt.dataset_id,
        schema_version = %receipt.schema_version,
        hack = receipt.hack.as_str(),
        hack_version = %receipt.hack_version,
        records = receipt.conformance.records,
        provenance_entries = receipt.conformance.provenance_entries,
        fallbacks = receipt.conformance.fallbacks,
        "imported attested dataset"
    );
    pool.close().await;
    Ok(())
}
