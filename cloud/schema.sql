CREATE TABLE IF NOT EXISTS transfers (id int PRIMARY KEY, version bigint NOT NULL, entries jsonb NOT NULL); INSERT INTO transfers VALUES (1, 0, '[]') ON CONFLICT DO NOTHING;
