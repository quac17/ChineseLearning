-- Document links: one or more http(s) URLs on a course document, pointing at
-- other academic material. Same access rule as the file (free preview or
-- course access). Idempotent: safe to run twice on a database that already
-- has data.
-- Apply: psql "$DATABASE_URL" -f server/db/migrations/20261203_0040_document_links.sql

BEGIN;

ALTER TABLE course_documents
  ADD COLUMN IF NOT EXISTS links JSONB NOT NULL DEFAULT '[]'::jsonb;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'course_documents_links_check') THEN
    ALTER TABLE course_documents
      ADD CONSTRAINT course_documents_links_check CHECK (jsonb_typeof(links) = 'array');
  END IF;
END $$;

COMMIT;
