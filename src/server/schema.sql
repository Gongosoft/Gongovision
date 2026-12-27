CREATE TABLE IF NOT EXISTS stream_events (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	status TEXT NOT NULL CHECK (status IN ('online', 'offline')),
	source TEXT NOT NULL CHECK (source IN ('ws', 'poll')),
	occurred_at INTEGER NOT NULL,
	created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
);
-- VOD archive. `vods` and `clips` are the site's own domain objects (unprefixed, like stream_events);
-- everything that supports a VOD keeps the `vod_` prefix.
--
-- The B2 sync (src/server/vods.ts) fills `vods`; `vod_programs` and its tags come from Jellyfin
-- (src/scripts/syncJellyfin.ts). Nothing fills `vod_segments` yet: it is for linking the two, once the
-- scanned VODs are uploaded. That may add rows to `vods` before their upload, so a VOD is playable
-- only when `synced_at IS NOT NULL AND missing_at IS NULL`.
CREATE TABLE IF NOT EXISTS vods (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	-- 'twitch_vods/[2026-01-04] Licensed 2 Gongo.mp4'
	b2_key TEXT NOT NULL UNIQUE,
	-- filename stem without extension: the public /vods/:title key
	name TEXT NOT NULL UNIQUE,
	title TEXT,
	twitch_vod_id TEXT,
	-- 'YYYY-MM-DD', parsed from the name's leading bracket
	aired_on TEXT,
	duration_s REAL,
	size INTEGER NOT NULL DEFAULT 0,
	-- NULL = no chat replay available
	chat_size INTEGER,
	-- last B2 sync that saw the object; NULL = known, but not uploaded yet
	synced_at INTEGER,
	-- set when a sync no longer sees an object it saw before
	missing_at INTEGER,
	created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
	updated_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
);
CREATE TABLE IF NOT EXISTS clips (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	b2_key TEXT NOT NULL UNIQUE,
	name TEXT NOT NULL UNIQUE,
	title TEXT NOT NULL,
	author TEXT,
	aired_on TEXT,
	size INTEGER NOT NULL DEFAULT 0,
	synced_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
	missing_at INTEGER,
	created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
	updated_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
);
CREATE TABLE IF NOT EXISTS vod_programs (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	-- from the Jellyfin folder name; also the AI Search document id and the image folder name
	slug TEXT NOT NULL UNIQUE,
	title TEXT NOT NULL,
	-- raw alternates, one per line
	aliases TEXT,
	-- normalised title + aliases + their compact forms, indexed by AI Search as `keywords` so that
	-- `xplay` still keyword-matches 'X-Play'
	search_text TEXT,
	-- parsed 4-digit year; NULL for '2000s' and unknowns
	year INTEGER,
	-- '1999', '1999?', '2000s'
	year_label TEXT,
	overview TEXT,
	runtime_min INTEGER,
	rating REAL,
	created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
	updated_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
);
-- Every episode of a series, from its TheTVDB guide and the Jellyfin library
-- (src/scripts/syncJellyfin.ts). Not all of them are in the library.
CREATE TABLE IF NOT EXISTS vod_episodes (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	program_id INTEGER NOT NULL REFERENCES vod_programs(id) ON DELETE CASCADE,
	-- 0 for specials; some shows number seasons by year
	season INTEGER NOT NULL,
	number INTEGER NOT NULL,
	title TEXT,
	overview TEXT,
	-- 'YYYY-MM-DD'
	aired_on TEXT,
	-- JSON `EpisodeTrickplay` (src/types/program.d.ts) once its sheets are in R2
	trickplay TEXT,
	UNIQUE (program_id, season, number)
);
CREATE TABLE IF NOT EXISTS vod_segments (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	vod_id INTEGER NOT NULL REFERENCES vods(id) ON DELETE CASCADE,
	program_id INTEGER NOT NULL REFERENCES vod_programs(id) ON DELETE CASCADE,
	start_s REAL NOT NULL CHECK (start_s >= 0),
	end_s REAL NOT NULL CHECK (end_s > start_s),
	-- shown as chapter text when the exact episode isn't known
	episode TEXT,
	episode_id INTEGER REFERENCES vod_episodes(id) ON DELETE SET NULL
);
CREATE TABLE IF NOT EXISTS vod_tags (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	-- 'Type', 'Genre / subject', 'Source', ...
	tag_group TEXT NOT NULL,
	-- export order of the group
	group_position INTEGER NOT NULL DEFAULT 0,
	name TEXT NOT NULL,
	-- order within the group
	position INTEGER NOT NULL DEFAULT 0,
	UNIQUE (tag_group, name)
);
CREATE TABLE IF NOT EXISTS vod_program_tags (
	program_id INTEGER NOT NULL REFERENCES vod_programs(id) ON DELETE CASCADE,
	tag_id INTEGER NOT NULL REFERENCES vod_tags(id) ON DELETE CASCADE,
	PRIMARY KEY (program_id, tag_id)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS vod_program_ids (
	provider TEXT NOT NULL CHECK (provider IN ('imdb', 'tmdb', 'tvdb', 'imvdb')),
	external_id TEXT NOT NULL,
	program_id INTEGER NOT NULL REFERENCES vod_programs(id) ON DELETE CASCADE,
	PRIMARY KEY (provider, external_id)
) WITHOUT ROWID;
-- Search is not done in SQL: the `gongo-programs` AI Search instance indexes one document per
-- vod_programs row through the query in src/scripts/programSearch.ts.
CREATE INDEX IF NOT EXISTS vods_aired_on ON vods (aired_on DESC);
CREATE INDEX IF NOT EXISTS clips_aired_on ON clips (aired_on DESC);
CREATE INDEX IF NOT EXISTS clips_author ON clips (author, aired_on DESC);
CREATE INDEX IF NOT EXISTS vod_segments_vod ON vod_segments (vod_id, start_s);
CREATE INDEX IF NOT EXISTS vod_segments_episode ON vod_segments (episode_id);
CREATE INDEX IF NOT EXISTS vod_segments_program ON vod_segments (program_id, start_s);
-- natural key, so an import can be re-run
CREATE UNIQUE INDEX IF NOT EXISTS vod_segments_unique ON vod_segments (vod_id, program_id, start_s);
CREATE INDEX IF NOT EXISTS vod_programs_year ON vod_programs (year);
CREATE INDEX IF NOT EXISTS vod_program_tags_tag ON vod_program_tags (tag_id, program_id);
CREATE INDEX IF NOT EXISTS vod_program_ids_program ON vod_program_ids (program_id);
