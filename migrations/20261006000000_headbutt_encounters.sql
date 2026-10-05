CREATE TABLE headbutt_encounter_areas (
    dataset_id UUID NOT NULL,
    area_id INTEGER NOT NULL,
    normal_tree_count INTEGER NOT NULL CHECK (normal_tree_count BETWEEN 0 AND 65535),
    special_tree_count INTEGER NOT NULL CHECK (special_tree_count BETWEEN 0 AND 65535),
    provenance JSONB NOT NULL CHECK (jsonb_typeof(provenance) = 'array'),
    PRIMARY KEY (dataset_id, area_id),
    FOREIGN KEY (dataset_id, area_id)
        REFERENCES areas (dataset_id, area_id) ON DELETE CASCADE
);

CREATE TABLE headbutt_groups (
    dataset_id UUID NOT NULL,
    area_id INTEGER NOT NULL,
    group_name TEXT NOT NULL CHECK (group_name IN ('a', 'b', 'c')),
    PRIMARY KEY (dataset_id, area_id, group_name),
    FOREIGN KEY (dataset_id, area_id)
        REFERENCES headbutt_encounter_areas (dataset_id, area_id) ON DELETE CASCADE
);

CREATE TABLE headbutt_slots (
    dataset_id UUID NOT NULL,
    area_id INTEGER NOT NULL,
    group_name TEXT NOT NULL,
    slot_index SMALLINT NOT NULL CHECK (slot_index BETWEEN 0 AND 5),
    rate_bp SMALLINT NOT NULL CHECK (rate_bp BETWEEN 0 AND 10000),
    species_id SMALLINT NOT NULL,
    form_id SMALLINT NOT NULL DEFAULT 0 CHECK (form_id = 0),
    min_level SMALLINT NOT NULL CHECK (min_level BETWEEN 1 AND 100),
    max_level SMALLINT NOT NULL CHECK (max_level BETWEEN min_level AND 100),
    PRIMARY KEY (dataset_id, area_id, group_name, slot_index),
    FOREIGN KEY (dataset_id, area_id, group_name)
        REFERENCES headbutt_groups (dataset_id, area_id, group_name) ON DELETE CASCADE,
    FOREIGN KEY (dataset_id, species_id, form_id)
        REFERENCES species_forms (dataset_id, species_id, form_id)
);
