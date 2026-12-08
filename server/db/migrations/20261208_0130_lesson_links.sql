-- Lesson links: one or more http(s) URLs on a lesson ("Link bài tập"),
-- shown in the lesson player's "Luyện tập" tab. Same access rule as the
-- lesson video (free preview or course access).
-- Safe to run multiple times (idempotent).
-- Apply: psql "$DATABASE_URL" -f server/db/migrations/20261208_0130_lesson_links.sql

ALTER TABLE lessons
  ADD COLUMN IF NOT EXISTS links JSONB NOT NULL DEFAULT '[]'::jsonb;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'lessons_links_check') THEN
    ALTER TABLE lessons
      ADD CONSTRAINT lessons_links_check CHECK (jsonb_typeof(links) = 'array');
  END IF;
END $$;
