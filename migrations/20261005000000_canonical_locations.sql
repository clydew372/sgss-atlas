ALTER TABLE areas RENAME COLUMN name TO rom_name;
ALTER TABLE areas
    ADD COLUMN rom_matrix_member INTEGER CHECK (rom_matrix_member BETWEEN 0 AND 65535),
    ADD COLUMN rom_event_member INTEGER CHECK (rom_event_member BETWEEN 0 AND 65535),
    ADD COLUMN location_identity JSONB CHECK (location_identity IS NULL OR jsonb_typeof(location_identity) = 'object'),
    ADD COLUMN encounter_source JSONB CHECK (encounter_source IS NULL OR jsonb_typeof(encounter_source) = 'object'),
    ADD CONSTRAINT areas_rom_map_members_pair CHECK (
        (rom_matrix_member IS NULL) = (rom_event_member IS NULL)
    );

CREATE TABLE location_catalogs (
    dataset_id UUID PRIMARY KEY REFERENCES datasets (id) ON DELETE CASCADE,
    category_title TEXT NOT NULL,
    category_revision_id TEXT NOT NULL CHECK (
        category_revision_id ~ '^(0|[1-9][0-9]{0,19})$'
        AND category_revision_id::NUMERIC <= 18446744073709551615
    ),
    category_permalink TEXT NOT NULL,
    membership_sha256 TEXT NOT NULL,
    provenance JSONB NOT NULL CHECK (jsonb_typeof(provenance) = 'array')
);

CREATE TABLE location_pages (
    dataset_id UUID NOT NULL,
    page_id BIGINT NOT NULL CHECK (page_id BETWEEN 1 AND 4294967295),
    ordinal INTEGER NOT NULL CHECK (ordinal >= 0),
    namespace INTEGER NOT NULL CHECK (namespace BETWEEN 0 AND 65535),
    canonical_title TEXT NOT NULL,
    revision_id TEXT NOT NULL CHECK (
        revision_id ~ '^(0|[1-9][0-9]{0,19})$'
        AND revision_id::NUMERIC <= 18446744073709551615
    ),
    permalink TEXT NOT NULL,
    source_kind TEXT NOT NULL CHECK (source_kind IN ('media_wiki_revision_json', 'raw_html')),
    source_path TEXT NOT NULL,
    source_sha256 TEXT NOT NULL,
    readable_path TEXT NOT NULL,
    readable_sha256 TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('location_article', 'non_location', 'editorial')),
    coverage JSONB NOT NULL CHECK (jsonb_typeof(coverage) = 'object'),
    provenance JSONB NOT NULL CHECK (jsonb_typeof(provenance) = 'array'),
    PRIMARY KEY (dataset_id, page_id),
    UNIQUE (dataset_id, ordinal),
    FOREIGN KEY (dataset_id) REFERENCES location_catalogs (dataset_id) ON DELETE CASCADE
);

CREATE TABLE location_sections (
    dataset_id UUID NOT NULL,
    page_id BIGINT NOT NULL,
    section_id BIGINT NOT NULL CHECK (section_id BETWEEN 1 AND 4294967295),
    ordinal INTEGER NOT NULL CHECK (ordinal >= 0),
    heading_path JSONB NOT NULL CHECK (jsonb_typeof(heading_path) = 'array'),
    coverage JSONB NOT NULL CHECK (jsonb_typeof(coverage) = 'object'),
    guide_scope JSONB NOT NULL CHECK (jsonb_typeof(guide_scope) = 'object'),
    provenance JSONB NOT NULL CHECK (jsonb_typeof(provenance) = 'array'),
    PRIMARY KEY (dataset_id, page_id, section_id),
    UNIQUE (dataset_id, page_id, ordinal),
    FOREIGN KEY (dataset_id, page_id)
        REFERENCES location_pages (dataset_id, page_id) ON DELETE CASCADE
);

CREATE TABLE location_page_areas (
    dataset_id UUID NOT NULL,
    page_id BIGINT NOT NULL,
    area_id INTEGER NOT NULL,
    PRIMARY KEY (dataset_id, page_id, area_id),
    FOREIGN KEY (dataset_id, page_id)
        REFERENCES location_pages (dataset_id, page_id) ON DELETE CASCADE,
    FOREIGN KEY (dataset_id, area_id)
        REFERENCES areas (dataset_id, area_id) ON DELETE CASCADE
);
CREATE INDEX location_page_areas_dataset_area_idx ON location_page_areas (dataset_id, area_id);

CREATE TABLE location_section_areas (
    dataset_id UUID NOT NULL,
    page_id BIGINT NOT NULL,
    section_id BIGINT NOT NULL,
    area_id INTEGER NOT NULL,
    PRIMARY KEY (dataset_id, page_id, section_id, area_id),
    FOREIGN KEY (dataset_id, page_id, section_id)
        REFERENCES location_sections (dataset_id, page_id, section_id) ON DELETE CASCADE,
    FOREIGN KEY (dataset_id, area_id)
        REFERENCES areas (dataset_id, area_id) ON DELETE CASCADE
);
CREATE INDEX location_section_areas_dataset_area_idx ON location_section_areas (dataset_id, area_id);
