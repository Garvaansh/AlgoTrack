-- Phase 4: playlist import persistence, metadata retention, and provenance.
-- Does not rewrite 001_initial_schema.sql.

-- Distinguish user-created problems from problems created during playlist import.
-- Imported problems still store only user-confirmed metadata, never YouTube titles.
ALTER TABLE problems
  ADD COLUMN provenance TEXT NOT NULL DEFAULT 'manual'
  CHECK (provenance IN ('manual', 'playlist_import'));

-- YouTube playlist title is optional API-derived metadata. It expires 30 days after
-- metadata_refreshed_at. The playlist identifier and URL are kept for resync.
ALTER TABLE playlists
  ADD COLUMN youtube_title TEXT,
  ADD COLUMN metadata_refreshed_at TIMESTAMPTZ;

-- Playlist-managed tutorial sources hold API-derived identifiers and positions.
-- Manual sources (playlist_id IS NULL) are user-created and never expire.
ALTER TABLE problem_sources
  ADD COLUMN api_refreshed_at TIMESTAMPTZ;

CREATE INDEX playlists_metadata_refreshed_at_idx
  ON playlists (metadata_refreshed_at)
  WHERE metadata_refreshed_at IS NOT NULL;

CREATE INDEX problem_sources_playlist_refreshed_idx
  ON problem_sources (playlist_id, api_refreshed_at)
  WHERE playlist_id IS NOT NULL;
