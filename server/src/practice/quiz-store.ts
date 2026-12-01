import { BadRequestException } from '@nestjs/common';
import { PoolClient } from 'pg';
import { generateId } from '../common/types/domain.types';
import { normalizeQuizQuestion, NormalizedQuizQuestion, RawQuizQuestionInput } from './lesson-quiz.rules';

/**
 * Shared storage for manual quiz questions: a lesson's questions and a general
 * practice set's questions have the same columns, only the table, the parent
 * column and the linked word column differ. Names are hard-coded constants.
 */
export interface QuestionTable {
  table: 'lesson_quiz_questions' | 'practice_set_questions';
  parent: 'lesson_id' | 'set_id';
  wordColumn: 'vocabulary_id' | 'word_id';
  wordTable: 'lesson_vocabulary' | 'practice_set_words';
  idPrefix: string;
}

export const LESSON_QUESTIONS: QuestionTable = {
  table: 'lesson_quiz_questions',
  parent: 'lesson_id',
  wordColumn: 'vocabulary_id',
  wordTable: 'lesson_vocabulary',
  idPrefix: 'quizq',
};

export const SET_QUESTIONS: QuestionTable = {
  table: 'practice_set_questions',
  parent: 'set_id',
  wordColumn: 'word_id',
  wordTable: 'practice_set_words',
  idPrefix: 'psq',
};

/** Validates every question (Vietnamese errors name the row) and refuses duplicate ids. */
export function normalizeQuizQuestions(questions: RawQuizQuestionInput[]): NormalizedQuizQuestion[] {
  const normalized = questions.map((q, i) => normalizeQuizQuestion(q, i));
  const ids = normalized.map((q) => q.id).filter((id): id is string => Boolean(id));
  if (new Set(ids).size !== ids.length) {
    throw new BadRequestException('Danh sách có một câu hỏi bị gửi hai lần.');
  }
  return normalized;
}

/**
 * Replaces a parent's manual question list inside a transaction. A linked
 * word that is not one of the parent's words is dropped (set to null).
 * Returns the storage keys of audio files that belonged to deleted questions.
 */
export async function replaceQuizQuestions(
  tx: PoolClient,
  t: QuestionTable,
  parentId: string,
  questions: NormalizedQuizQuestion[],
): Promise<string[]> {
  const wordRows = (await tx.query(`SELECT id FROM ${t.wordTable} WHERE ${t.parent} = $1`, [parentId])).rows as Array<{
    id: string;
  }>;
  const validWordIds = new Set(wordRows.map((r) => r.id));

  const existingRows = (
    await tx.query(`SELECT id, audio_override, audio_storage_key FROM ${t.table} WHERE ${t.parent} = $1 FOR UPDATE`, [
      parentId,
    ])
  ).rows as Array<{ id: string; audio_override: boolean; audio_storage_key: string | null }>;
  const existing = new Map(existingRows.map((r) => [r.id, r]));

  const keep = questions.map((q) => q.id).filter((id): id is string => Boolean(id) && existing.has(id!));
  const keepSet = new Set(keep);
  const removedAudioKeys = existingRows
    .filter((r) => !keepSet.has(r.id) && r.audio_storage_key)
    .map((r) => r.audio_storage_key!);

  await tx.query(`DELETE FROM ${t.table} WHERE ${t.parent} = $1 AND NOT (id = ANY($2::varchar[]))`, [parentId, keep]);

  for (const [i, q] of questions.entries()) {
    const wordId = q.vocabularyId && validWordIds.has(q.vocabularyId) ? q.vocabularyId : null;
    if (q.id && existing.has(q.id)) {
      const nextOverride = q.audioOverride ?? existing.get(q.id)!.audio_override;
      await tx.query(
        `UPDATE ${t.table}
         SET kind = $1, ${t.wordColumn} = $2, prompt = $3, payload = $4::jsonb,
             audio_override = $5, sort_order = $6, updated_at = now()
         WHERE id = $7 AND ${t.parent} = $8`,
        [q.kind, wordId, q.prompt, JSON.stringify(q.payload), nextOverride, i, q.id, parentId],
      );
    } else {
      await tx.query(
        `INSERT INTO ${t.table}
           (id, ${t.parent}, kind, ${t.wordColumn}, prompt, payload, audio_override, sort_order)
         VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8)`,
        [generateId(t.idPrefix), parentId, q.kind, wordId, q.prompt, JSON.stringify(q.payload), Boolean(q.audioOverride), i],
      );
    }
  }
  return removedAudioKeys;
}
