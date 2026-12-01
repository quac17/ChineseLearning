import { generateId } from '../common/types/domain.types';
import { DatabaseService } from '../database/database.service';
import { nextReview, ReviewOutcome } from './leitner';

/**
 * Where Leitner boxes are stored. Lesson words use `vocab_reviews`, words of
 * general practice sets use `practice_set_reviews`, so the two never collide
 * and "ôn từ đến hạn" / reminders keep meaning lesson words only.
 * Names are hard-coded constants, never user input.
 */
export interface ReviewTable {
  table: 'vocab_reviews' | 'practice_set_reviews';
  wordColumn: 'vocabulary_id' | 'word_id';
}

export const LESSON_REVIEWS: ReviewTable = {
  table: 'vocab_reviews',
  wordColumn: 'vocabulary_id',
};

export const SET_REVIEWS: ReviewTable = {
  table: 'practice_set_reviews',
  wordColumn: 'word_id',
};

export interface SavedReview {
  wordId: string;
  box: number;
  dueAt: string;
}

/**
 * Applies results in order (one session can mark a word wrong then right)
 * and upserts one row per word in a single transaction. The caller has
 * already checked that the user may practise every word.
 */
export async function applyReviews(
  db: DatabaseService,
  t: ReviewTable,
  userId: string,
  results: Array<{ wordId: string; outcome: ReviewOutcome }>,
  now?: Date,
): Promise<SavedReview[]> {
  const ids = [...new Set(results.map((r) => r.wordId))];
  return db.withTransaction(async (tx) => {
    // Schedule on the database clock: "due now" must compare against the same now() the due queries use,
    // even when the API host and the database clocks differ by a few milliseconds.
    const at: Date = now ?? (await tx.query('SELECT now() AS now')).rows[0]?.now ?? new Date();
    const existing = await tx.query(
      `SELECT * FROM ${t.table} WHERE user_id = $1 AND ${t.wordColumn} = ANY($2::varchar[]) FOR UPDATE`,
      [userId, ids],
    );
    const state = new Map(
      existing.rows.map((r) => [
        r[t.wordColumn] as string,
        { box: r.box, dueAt: new Date(r.due_at), correctCount: r.correct_count, wrongCount: r.wrong_count },
      ]),
    );
    for (const r of results) {
      state.set(r.wordId, nextReview(state.get(r.wordId) ?? null, r.outcome, at));
    }
    const saved: SavedReview[] = [];
    for (const id of ids) {
      const s = state.get(id)!;
      const row = (
        await tx.query(
          `INSERT INTO ${t.table} (id, user_id, ${t.wordColumn}, box, due_at, last_reviewed_at, correct_count, wrong_count)
           VALUES ($1, $2, $3, $4, $5, now(), $6, $7)
           ON CONFLICT (user_id, ${t.wordColumn}) DO UPDATE SET
             box = EXCLUDED.box, due_at = EXCLUDED.due_at, last_reviewed_at = now(),
             correct_count = EXCLUDED.correct_count, wrong_count = EXCLUDED.wrong_count, updated_at = now()
           RETURNING ${t.wordColumn} AS word_id, box, due_at`,
          [generateId('rev'), userId, id, s.box, s.dueAt, s.correctCount, s.wrongCount],
        )
      ).rows[0];
      saved.push({ wordId: row.word_id, box: row.box, dueAt: row.due_at });
    }
    return saved;
  });
}
