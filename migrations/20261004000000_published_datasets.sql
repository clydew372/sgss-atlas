ALTER TABLE datasets
    ADD CONSTRAINT datasets_id_hack_unique UNIQUE (id, hack);

CREATE TABLE published_datasets (
    hack TEXT PRIMARY KEY CHECK (hack IN ('sacred_gold', 'storm_silver')),
    dataset_id UUID NOT NULL,
    FOREIGN KEY (dataset_id, hack)
        REFERENCES datasets (id, hack) ON DELETE CASCADE
);

INSERT INTO published_datasets (hack, dataset_id)
SELECT hack, id
FROM (
    SELECT id, hack, COUNT(*) OVER (PARTITION BY hack) AS dataset_count
    FROM datasets
) AS histories
WHERE dataset_count = 1;
