CREATE TABLE datasets (
    id UUID PRIMARY KEY,
    schema_version TEXT NOT NULL,
    producer_name TEXT NOT NULL,
    producer_version TEXT NOT NULL,
    hack TEXT NOT NULL CHECK (hack IN ('sacred_gold', 'storm_silver')),
    hack_version TEXT NOT NULL,
    rom_title TEXT NOT NULL,
    game_code TEXT NOT NULL CHECK (char_length(game_code) = 4),
    CONSTRAINT datasets_identity_unique UNIQUE (
        schema_version,
        producer_name,
        producer_version,
        hack,
        hack_version,
        rom_title,
        game_code
    )
);

CREATE INDEX datasets_hack_idx ON datasets (hack, hack_version);

CREATE TABLE areas (
    dataset_id UUID NOT NULL REFERENCES datasets (id) ON DELETE CASCADE,
    area_id INTEGER NOT NULL CHECK (area_id BETWEEN 0 AND 65535),
    name TEXT NOT NULL,
    region TEXT NOT NULL CHECK (region IN ('johto', 'kanto', 'postgame')),
    provenance JSONB NOT NULL,
    PRIMARY KEY (dataset_id, area_id)
);

CREATE INDEX areas_dataset_region_idx ON areas (dataset_id, region);

CREATE TABLE species_forms (
    dataset_id UUID NOT NULL REFERENCES datasets (id) ON DELETE CASCADE,
    species_id SMALLINT NOT NULL CHECK (species_id BETWEEN 1 AND 493),
    form_id SMALLINT NOT NULL CHECK (form_id BETWEEN 0 AND 31),
    name TEXT NOT NULL,
    name_provenance JSONB NOT NULL,
    PRIMARY KEY (dataset_id, species_id, form_id)
);

CREATE TABLE encounter_tables (
    dataset_id UUID NOT NULL,
    area_id INTEGER NOT NULL,
    provenance JSONB NOT NULL,
    PRIMARY KEY (dataset_id, area_id),
    FOREIGN KEY (dataset_id, area_id)
        REFERENCES areas (dataset_id, area_id) ON DELETE CASCADE
);

CREATE TABLE encounter_slots (
    dataset_id UUID NOT NULL,
    area_id INTEGER NOT NULL,
    method TEXT NOT NULL CHECK (method IN (
        'grass', 'cave', 'building', 'surf', 'rock_smash', 'old_rod',
        'good_rod', 'super_rod', 'swarm', 'meridian_sound', 'pastoral_sound'
    )),
    time_of_day TEXT NOT NULL CHECK (time_of_day IN ('morning', 'day', 'night', 'all')),
    slot_index SMALLINT NOT NULL CHECK (slot_index BETWEEN 0 AND 255),
    rate_bp SMALLINT NOT NULL CHECK (rate_bp BETWEEN 0 AND 10000),
    species_id SMALLINT NOT NULL,
    form_id SMALLINT NOT NULL,
    min_level SMALLINT NOT NULL CHECK (min_level BETWEEN 1 AND 100),
    max_level SMALLINT NOT NULL CHECK (max_level BETWEEN min_level AND 100),
    PRIMARY KEY (dataset_id, area_id, method, time_of_day, slot_index),
    FOREIGN KEY (dataset_id, area_id)
        REFERENCES encounter_tables (dataset_id, area_id) ON DELETE CASCADE,
    FOREIGN KEY (dataset_id, species_id, form_id)
        REFERENCES species_forms (dataset_id, species_id, form_id)
);
