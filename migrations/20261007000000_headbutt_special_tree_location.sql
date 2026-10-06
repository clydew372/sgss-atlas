-- Producer schema v11 publishes where an area's special (Group C) trees are.
-- Rows imported from v10 predate the field and stay NULL; a v11 area without
-- special trees is also NULL, so the column never describes absent trees.
ALTER TABLE headbutt_encounter_areas
    ADD COLUMN special_tree_location TEXT
        CHECK (
            special_tree_location IS NULL
            OR (special_tree_count > 0 AND char_length(special_tree_location) BETWEEN 1 AND 256)
        );
