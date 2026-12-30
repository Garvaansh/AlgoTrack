-- Phase 7: complete playlist membership and local study state.
-- Does not modify earlier migration files.

-- One row per playlist occurrence (position). API-derived fields expire after the
-- existing 30-day retention window and are cleared by cleanup. User study state
-- (is_watched, watched_at) and canonical problem links are kept separately.
CREATE TABLE playlist_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  playlist_id UUID NOT NULL REFERENCES playlists (id) ON DELETE CASCADE,
  position INTEGER NOT NULL CHECK (position >= 0),
  youtube_video_id TEXT,
  video_url TEXT,
  youtube_title TEXT,
  api_refreshed_at TIMESTAMPTZ,
  problem_id UUID REFERENCES problems (id) ON DELETE SET NULL,
  is_watched BOOLEAN NOT NULL DEFAULT false,
  watched_at TIMESTAMPTZ,
  removed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (youtube_video_id IS NULL OR btrim(youtube_video_id) <> ''),
  CHECK (video_url IS NULL OR btrim(video_url) <> ''),
  CHECK (NOT is_watched OR watched_at IS NOT NULL)
);

CREATE INDEX playlist_entries_playlist_position_idx
  ON playlist_entries (playlist_id, position, created_at);

CREATE INDEX playlist_entries_problem_id_idx
  ON playlist_entries (problem_id)
  WHERE problem_id IS NOT NULL;

CREATE INDEX playlist_entries_playlist_video_idx
  ON playlist_entries (playlist_id, youtube_video_id)
  WHERE youtube_video_id IS NOT NULL;

CREATE INDEX playlist_entries_refreshed_idx
  ON playlist_entries (api_refreshed_at)
  WHERE api_refreshed_at IS NOT NULL;
