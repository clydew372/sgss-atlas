ALTER TABLE encounter_slots
    DROP CONSTRAINT encounter_slots_method_check;

ALTER TABLE encounter_slots
    ADD CONSTRAINT encounter_slots_method_check CHECK (method IN (
        'grass', 'cave', 'building', 'surf', 'rock_smash', 'old_rod',
        'good_rod', 'super_rod', 'swarm', 'surf_swarm', 'night_fishing',
        'meridian_sound', 'pastoral_sound'
    ));
