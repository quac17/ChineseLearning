-- General practice sets ("Bộ đề chung", issue #86): standalone flashcard/quiz
-- sets made by an admin or teacher, free for everyone once published, with
-- their own words, manual quiz questions and Leitner reviews.
-- Only adds new tables and indexes: existing lesson vocabulary, lesson quizzes
-- and vocab_reviews are not touched.
-- Safe to run multiple times (idempotent).

CREATE TABLE IF NOT EXISTS practice_sets (
  id VARCHAR(64) NOT NULL,
  title VARCHAR(255) NOT NULL,
  description TEXT,
  module VARCHAR(20),
  owner_id VARCHAR(64) NOT NULL,
  is_published BOOLEAN NOT NULL DEFAULT false,
  quiz_mode VARCHAR(20) NOT NULL DEFAULT 'AUTO',
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT practice_sets_pkey PRIMARY KEY (id),
  CONSTRAINT practice_sets_quiz_mode_check CHECK (quiz_mode IN ('AUTO', 'MANUAL')),
  CONSTRAINT practice_sets_module_fkey FOREIGN KEY (module) REFERENCES program_modules(code) ON DELETE SET NULL,
  CONSTRAINT practice_sets_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS practice_set_words (
  id VARCHAR(64) NOT NULL,
  set_id VARCHAR(64) NOT NULL,
  hanzi VARCHAR(50) NOT NULL,
  pinyin VARCHAR(120) NOT NULL,
  meaning_vi VARCHAR(255) NOT NULL,
  example_zh TEXT,
  example_vi TEXT,
  audio_override BOOLEAN NOT NULL DEFAULT false,
  audio_storage_key TEXT,
  audio_mime_type VARCHAR(120),
  audio_original_name VARCHAR(255),
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT practice_set_words_pkey PRIMARY KEY (id),
  CONSTRAINT practice_set_words_set_id_fkey FOREIGN KEY (set_id) REFERENCES practice_sets(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS practice_set_questions (
  id VARCHAR(64) NOT NULL,
  set_id VARCHAR(64) NOT NULL,
  kind VARCHAR(20) NOT NULL,
  word_id VARCHAR(64),
  prompt TEXT,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  audio_override BOOLEAN NOT NULL DEFAULT false,
  audio_storage_key TEXT,
  audio_mime_type VARCHAR(120),
  audio_original_name VARCHAR(255),
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT practice_set_questions_pkey PRIMARY KEY (id),
  CONSTRAINT practice_set_questions_kind_check CHECK (kind IN ('choice', 'listen', 'order', 'fill', 'match')),
  CONSTRAINT practice_set_questions_set_id_fkey FOREIGN KEY (set_id) REFERENCES practice_sets(id) ON DELETE CASCADE,
  CONSTRAINT practice_set_questions_word_id_fkey FOREIGN KEY (word_id) REFERENCES practice_set_words(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS practice_set_reviews (
  id VARCHAR(64) NOT NULL,
  user_id VARCHAR(64) NOT NULL,
  word_id VARCHAR(64) NOT NULL,
  box SMALLINT NOT NULL DEFAULT 1,
  due_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_reviewed_at TIMESTAMPTZ,
  correct_count INTEGER NOT NULL DEFAULT 0,
  wrong_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT practice_set_reviews_pkey PRIMARY KEY (id),
  CONSTRAINT uq_practice_set_reviews_user_word UNIQUE (user_id, word_id),
  CONSTRAINT practice_set_reviews_box_check CHECK (box BETWEEN 1 AND 5),
  CONSTRAINT practice_set_reviews_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT practice_set_reviews_word_id_fkey FOREIGN KEY (word_id) REFERENCES practice_set_words(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_practice_sets_published ON public.practice_sets USING btree (is_published, sort_order);
CREATE INDEX IF NOT EXISTS idx_practice_sets_owner ON public.practice_sets USING btree (owner_id, created_at);
CREATE INDEX IF NOT EXISTS idx_practice_set_words_set ON public.practice_set_words USING btree (set_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_practice_set_questions_set ON public.practice_set_questions USING btree (set_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_practice_set_reviews_user_due ON public.practice_set_reviews USING btree (user_id, due_at);
