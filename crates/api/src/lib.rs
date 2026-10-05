//! Shared database operations used by the API and its dataset import command.

/// Stable identity of one imported producer dataset.
///
/// Bottleneck likelihood is low: this wraps/borrows an immutable UUID, with no
/// query or allocation. Blast radius is the importer and HTTP binaries in this
/// unpublished workspace.
#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
#[serde(transparent)]
pub struct DatasetId(uuid::Uuid);

impl DatasetId {
    /// Wrap a UUID as a dataset identity.
    #[must_use]
    pub const fn new(value: uuid::Uuid) -> Self {
        Self(value)
    }

    /// Borrow the UUID representation for database boundaries.
    #[must_use]
    pub const fn as_uuid(&self) -> &uuid::Uuid {
        &self.0
    }
}

impl std::fmt::Display for DatasetId {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        std::fmt::Display::fmt(&self.0, formatter)
    }
}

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
