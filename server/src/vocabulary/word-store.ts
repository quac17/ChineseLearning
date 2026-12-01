import { BadRequestException, NotFoundException } from '@nestjs/common';
import { PoolClient } from 'pg';
import { StorageService } from '../common/storage/storage.service';
import { generateId } from '../common/types/domain.types';
import { DatabaseService } from '../database/database.service';
import { audioContentType, AUDIO_FORMATS_MESSAGE, decodeUploadName } from './audio-upload';
import { VocabularyItemDto } from './dto/vocabulary.dto';
import { normalizePinyin } from './pinyin';

/**
 * Shared storage for word lists: lesson vocabulary and the words of a general
 * practice set have the same columns, only the table and parent column differ.
 * Table and column names are hard-coded constants, never user input.
 */
export interface WordTable {
  table: 'lesson_vocabulary' | 'practice_set_words';
  parent: 'lesson_id' | 'set_id';
  idPrefix: string;
}

export const LESSON_WORDS: WordTable = { table: 'lesson_vocabulary', parent: 'lesson_id', idPrefix: 'vocab' };
export const SET_WORDS: WordTable = { table: 'practice_set_words', parent: 'set_id', idPrefix: 'psw' };

/** Tables with the four override-audio columns (words and manual quiz questions). */
export interface AudioTable {
  table: 'lesson_vocabulary' | 'practice_set_words' | 'lesson_quiz_questions' | 'practice_set_questions';
  parent: 'lesson_id' | 'set_id';
}

export interface NormalizedWord {
  id: string | null;
  hanzi: string;
  pinyin: string;
  meaningVi: string;
  exampleZh: string | null;
  exampleVi: string | null;
  audioOverride?: boolean;
}

/** Trims every row, converts tone numbers to marks and refuses duplicate ids. */
export function normalizeWordItems(items: VocabularyItemDto[]): NormalizedWord[] {
  const words = items.map((item, i) => {
    const hanzi = item.hanzi.trim();
    const pinyin = normalizePinyin(item.pinyin);
    const meaningVi = item.meaningVi.trim();
    if (!hanzi || !pinyin || !meaningVi) {
      throw new BadRequestException(`Dòng ${i + 1}: cần đủ chữ Hán, pinyin và nghĩa.`);
    }
    return {
      id: item.id?.trim() || null,
      hanzi,
      pinyin,
      meaningVi,
      exampleZh: item.exampleZh?.trim() || null,
      exampleVi: item.exampleVi?.trim() || null,
      audioOverride: item.audioOverride,
    };
  });
  const ids = words.map((w) => w.id).filter((id): id is string => Boolean(id));
  if (new Set(ids).size !== ids.length) {
    throw new BadRequestException('Danh sách có một từ bị gửi hai lần.');
  }
  return words;
}

/**
 * Replaces a parent's whole word list inside a transaction: words sent with
 * their id are updated in place (so learners keep their review boxes), words
 * without one are added, and words left out are deleted.
 * Returns the storage keys of audio files that belonged to deleted words.
 */
export async function replaceWords(
  tx: PoolClient,
  t: WordTable,
  parentId: string,
  words: NormalizedWord[],
): Promise<string[]> {
  const existingRows = (
    await tx.query(
      `SELECT id, audio_override, audio_storage_key FROM ${t.table} WHERE ${t.parent} = $1 FOR UPDATE`,
      [parentId],
    )
  ).rows as Array<{ id: string; audio_override: boolean; audio_storage_key: string | null }>;
  const existing = new Map(existingRows.map((r) => [r.id, r]));

  // An id from another parent (or a stale one) is treated as a new word.
  const keep = words.map((w) => w.id).filter((id): id is string => Boolean(id) && existing.has(id!));
  const keepSet = new Set(keep);
  const removedAudioKeys = existingRows
    .filter((r) => !keepSet.has(r.id) && r.audio_storage_key)
    .map((r) => r.audio_storage_key!);

  // Only words the author removed are deleted, so only they lose learners' progress.
  await tx.query(`DELETE FROM ${t.table} WHERE ${t.parent} = $1 AND NOT (id = ANY($2::varchar[]))`, [parentId, keep]);
  for (const [i, w] of words.entries()) {
    if (w.id && existing.has(w.id)) {
      const nextOverride = w.audioOverride ?? existing.get(w.id)!.audio_override;
      await tx.query(
        `UPDATE ${t.table}
         SET hanzi = $1, pinyin = $2, meaning_vi = $3, example_zh = $4, example_vi = $5,
             audio_override = $6, sort_order = $7, updated_at = now()
         WHERE id = $8 AND ${t.parent} = $9`,
        [w.hanzi, w.pinyin, w.meaningVi, w.exampleZh, w.exampleVi, nextOverride, i, w.id, parentId],
      );
    } else {
      await tx.query(
        `INSERT INTO ${t.table}
           (id, ${t.parent}, hanzi, pinyin, meaning_vi, example_zh, example_vi, audio_override, sort_order)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [generateId(t.idPrefix), parentId, w.hanzi, w.pinyin, w.meaningVi, w.exampleZh, w.exampleVi, Boolean(w.audioOverride), i],
      );
    }
  }
  return removedAudioKeys;
}

/**
 * Saves an uploaded override audio for one row (word or quiz question) and
 * turns the override on. The new file is removed again if the update fails;
 * the previous file is removed once the row points at the new one.
 */
export async function saveOverrideAudio(
  db: DatabaseService,
  storage: StorageService,
  t: AudioTable,
  parentId: string,
  rowId: string,
  file: Express.Multer.File | undefined,
  notFoundMessage: string,
): Promise<any> {
  if (!file) {
    throw new BadRequestException('Vui lòng chọn tệp âm thanh để tải lên.');
  }
  const existing = await db.queryOne(`SELECT audio_storage_key FROM ${t.table} WHERE id = $1 AND ${t.parent} = $2`, [
    rowId,
    parentId,
  ]);
  if (!existing) throw new NotFoundException(notFoundMessage);

  const originalName = decodeUploadName(file.originalname);
  const contentType = audioContentType(originalName);
  if (!contentType) throw new BadRequestException(AUDIO_FORMATS_MESSAGE);

  const key = storage.generateStorageKey('audio', originalName);
  await storage.saveBuffer(key, file.buffer, contentType);
  let updated: any;
  try {
    updated = await db.queryOne(
      `UPDATE ${t.table}
       SET audio_storage_key = $1, audio_mime_type = $2, audio_original_name = $3,
           audio_override = TRUE, updated_at = now()
       WHERE id = $4 AND ${t.parent} = $5
       RETURNING *`,
      [key, contentType, originalName.slice(0, 255), rowId, parentId],
    );
  } catch (err) {
    await storage.deleteFile(key);
    throw err;
  }
  if (existing.audio_storage_key) await storage.deleteFile(existing.audio_storage_key);
  return updated;
}

/** Removes a row's override audio file; playback falls back to the built-in voice. */
export async function clearOverrideAudio(
  db: DatabaseService,
  storage: StorageService,
  t: AudioTable,
  parentId: string,
  rowId: string,
  notFoundMessage: string,
): Promise<any> {
  const existing = await db.queryOne(`SELECT audio_storage_key FROM ${t.table} WHERE id = $1 AND ${t.parent} = $2`, [
    rowId,
    parentId,
  ]);
  if (!existing) throw new NotFoundException(notFoundMessage);
  const updated = await db.queryOne(
    `UPDATE ${t.table}
     SET audio_storage_key = NULL, audio_mime_type = NULL, audio_original_name = NULL,
         audio_override = FALSE, updated_at = now()
     WHERE id = $1 AND ${t.parent} = $2
     RETURNING *`,
    [rowId, parentId],
  );
  await storage.deleteFile(existing.audio_storage_key);
  return updated;
}
