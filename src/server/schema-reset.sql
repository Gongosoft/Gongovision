-- Drops the VOD archive tables so `schema.sql` can be re-applied with a new shape.
--
-- `CREATE TABLE IF NOT EXISTS` never alters an existing table, so a column change needs this.
-- Local only: the data is rebuilt from Jellyfin and the bucket with
--   vp exec wrangler d1 execute gongo --local --file src/server/schema-reset.sql
--   vp exec wrangler d1 execute gongo --local --file src/server/schema.sql
--   vp run sync:jellyfin
--   curl -X POST http://localhost:5173/vods/sync
--
-- `clips` is left alone: its shape has not changed and the sync rebuilds it anyway.
--
-- DO NOT run this against the remote database.
-- leftover from the FTS5 search that AI Search replaced
DROP TABLE IF EXISTS vod_program_fts;
DROP TABLE IF EXISTS vod_program_ids;
DROP TABLE IF EXISTS vod_program_tags;
DROP TABLE IF EXISTS vod_segments;
DROP TABLE IF EXISTS vod_episodes;
DROP TABLE IF EXISTS vod_tags;
DROP TABLE IF EXISTS vod_programs;
DROP TABLE IF EXISTS vods;
