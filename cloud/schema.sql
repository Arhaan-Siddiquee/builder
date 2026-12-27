CREATE TABLE IF NOT EXISTS transfers (id int PRIMARY KEY, version bigint NOT NULL, entries jsonb NOT NULL); INSERT INTO transfers VALUES (1, 0, '[]') ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS direct_rooms (id text primary key, owner text not null, client text not null, offer text not null, answer text, expires timestamptz not null default now()+interval '15 minutes');
