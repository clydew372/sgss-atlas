//! Shared database operations used by the API and its dataset import command.

pub mod importer;

use sqlx::PgPool;

/// Apply Atlas's embedded PostgreSQL migrations.
///
/// # Errors
/// Returns an error when a migration cannot be applied to the connected database.
pub async fn migrate_database(pool: &PgPool) -> Result<(), sqlx::migrate::MigrateError> {
    static MIGRATOR: sqlx::migrate::Migrator = sqlx::migrate!("../../migrations");
    MIGRATOR.run(pool).await
}
