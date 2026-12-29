-- AlgoTrack initial schema. UUIDs use the built-in gen_random_uuid() (PostgreSQL 13+).

CREATE TABLE categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL CHECK (btrim(name) <> ''),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX categories_name_unique_ci ON categories (lower(btrim(name)));

CREATE TABLE problems (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL CHECK (btrim(title) <> ''),
  normalized_title TEXT NOT NULL CHECK (btrim(normalized_title) <> ''),
  platform TEXT NOT NULL DEFAULT 'unspecified'
    CHECK (platform IN ('leetcode', 'geeksforgeeks', 'code360', 'other', 'unspecified')),
  platform_problem_id TEXT,
  slug TEXT,
  problem_url TEXT,
  difficulty TEXT CHECK (difficulty IN ('easy', 'medium', 'hard')),
  is_solved BOOLEAN NOT NULL DEFAULT false,
  solved_at TIMESTAMPTZ,
  last_attempted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (NOT is_solved OR solved_at IS NOT NULL),
  CHECK (platform_problem_id IS NULL OR btrim(platform_problem_id) <> ''),
  CHECK (slug IS NULL OR btrim(slug) <> ''),
  CHECK (problem_url IS NULL OR btrim(problem_url) <> '')
);

CREATE UNIQUE INDEX problems_platform_id_unique
  ON problems (platform, platform_problem_id)
  WHERE platform_problem_id IS NOT NULL;

CREATE UNIQUE INDEX problems_problem_url_unique
  ON problems (problem_url)
  WHERE problem_url IS NOT NULL;

CREATE INDEX problems_normalized_title_idx ON problems (normalized_title);
CREATE INDEX problems_slug_idx ON problems (slug) WHERE slug IS NOT NULL;
CREATE INDEX problems_platform_idx ON problems (platform);
CREATE INDEX problems_difficulty_idx ON problems (difficulty) WHERE difficulty IS NOT NULL;
CREATE INDEX problems_is_solved_idx ON problems (is_solved);
CREATE INDEX problems_last_attempted_at_idx ON problems (last_attempted_at DESC NULLS LAST);

CREATE TABLE category_problems (
  category_id UUID NOT NULL REFERENCES categories (id) ON DELETE CASCADE,
  problem_id UUID NOT NULL REFERENCES problems (id) ON DELETE CASCADE,
  position INTEGER NOT NULL DEFAULT 0 CHECK (position >= 0),
  added_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (category_id, problem_id)
);

CREATE INDEX category_problems_problem_id_idx ON category_problems (problem_id);
CREATE INDEX category_problems_category_position_idx ON category_problems (category_id, position);

CREATE TABLE playlists (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  youtube_playlist_id TEXT NOT NULL UNIQUE CHECK (btrim(youtube_playlist_id) <> ''),
  playlist_url TEXT NOT NULL CHECK (btrim(playlist_url) <> ''),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_synced_at TIMESTAMPTZ
);

CREATE TABLE category_playlists (
  category_id UUID NOT NULL REFERENCES categories (id) ON DELETE CASCADE,
  playlist_id UUID NOT NULL REFERENCES playlists (id) ON DELETE CASCADE,
  added_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (category_id, playlist_id)
);

CREATE INDEX category_playlists_playlist_id_idx ON category_playlists (playlist_id);

CREATE TABLE problem_sources (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  problem_id UUID NOT NULL REFERENCES problems (id) ON DELETE CASCADE,
  playlist_id UUID REFERENCES playlists (id) ON DELETE SET NULL,
  youtube_video_id TEXT,
  video_url TEXT,
  position INTEGER CHECK (position IS NULL OR position >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (youtube_video_id IS NOT NULL OR video_url IS NOT NULL),
  CHECK (youtube_video_id IS NULL OR btrim(youtube_video_id) <> ''),
  CHECK (video_url IS NULL OR btrim(video_url) <> '')
);

-- One source row per video inside an imported playlist (also blocks repeat imports).
CREATE UNIQUE INDEX problem_sources_playlist_video_unique
  ON problem_sources (playlist_id, youtube_video_id)
  WHERE playlist_id IS NOT NULL AND youtube_video_id IS NOT NULL;

-- Manual tutorial links (no playlist) must not duplicate for the same problem.
CREATE UNIQUE INDEX problem_sources_manual_video_unique
  ON problem_sources (problem_id, video_url)
  WHERE playlist_id IS NULL AND video_url IS NOT NULL;

CREATE INDEX problem_sources_problem_id_idx ON problem_sources (problem_id);
CREATE INDEX problem_sources_youtube_video_id_idx ON problem_sources (youtube_video_id)
  WHERE youtube_video_id IS NOT NULL;

CREATE TABLE app_settings (
  key TEXT PRIMARY KEY CHECK (btrim(key) <> ''),
  value TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
