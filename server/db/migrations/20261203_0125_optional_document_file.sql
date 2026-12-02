-- A document may be a file, external links, or both. The file columns become
-- optional; a row still needs a stored file or at least one link.
-- Idempotent: safe to run twice on a database that already has data.
-- Apply: psql "$DATABASE_URL" -f server/db/migrations/20261203_0125_optional_document_file.sql

BEGIN;

ALTER TABLE course_documents ALTER COLUMN original_file_name DROP NOT NULL;
ALTER TABLE course_documents ALTER COLUMN storage_key DROP NOT NULL;
ALTER TABLE course_documents ALTER COLUMN file_type DROP NOT NULL;
ALTER TABLE course_documents ALTER COLUMN mime_type DROP NOT NULL;
ALTER TABLE course_documents ALTER COLUMN file_size DROP NOT NULL;
ALTER TABLE course_documents ALTER COLUMN file_size DROP DEFAULT;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'course_documents_has_content_check') THEN
    ALTER TABLE course_documents
      ADD CONSTRAINT course_documents_has_content_check
      CHECK (storage_key IS NOT NULL OR jsonb_array_length(links) > 0);
  END IF;
END $$;

COMMIT;
