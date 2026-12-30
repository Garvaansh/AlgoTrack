-- Phase 8: separate saved playlists from problem imports.
-- Does not modify earlier migration files.

-- Tutorial source origin:
--   manual         user-created link, never expires
--   playlist       tied to a saved playlist row, expires after 30 days of API retention
--   youtube_import extracted during a problem-only import, also expires after 30 days
ALTER TABLE problem_sources
  ADD COLUMN origin TEXT NOT NULL DEFAULT 'manual'
  CHECK (origin IN ('manual', 'playlist', 'youtube_import'));

UPDATE problem_sources SET origin = 'playlist' WHERE playlist_id IS NOT NULL;

DROP INDEX IF EXISTS problem_sources_manual_video_unique;

CREATE UNIQUE INDEX problem_sources_manual_video_unique
  ON problem_sources (problem_id, video_url)
  WHERE origin = 'manual' AND video_url IS NOT NULL;

-- One problem-only imported source per problem and video.
CREATE UNIQUE INDEX problem_sources_youtube_import_unique
  ON problem_sources (problem_id, youtube_video_id)
  WHERE origin = 'youtube_import' AND youtube_video_id IS NOT NULL;

CREATE INDEX problem_sources_origin_idx ON problem_sources (origin);
