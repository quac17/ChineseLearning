import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Request, Response } from 'express';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { StorageService } from '../common/storage/storage.service';
import { generateId, QuizMode, QuizQuestionKind, Role } from '../common/types/domain.types';
import { DatabaseService } from '../database/database.service';
import { SaveLessonQuizDto } from '../practice/dto/lesson-quiz.dto';
import { applyReviews, SET_REVIEWS } from '../practice/leitner-store';
import { QuizQuestionPayload } from '../practice/lesson-quiz.rules';
import { normalizeQuizQuestions, replaceQuizQuestions, SET_QUESTIONS } from '../practice/quiz-store';
import { audioVersionParam, serveAudioFile } from '../vocabulary/audio-upload';
import { SaveVocabularyDto } from '../vocabulary/dto/vocabulary.dto';
import { clearOverrideAudio, normalizeWordItems, replaceWords, saveOverrideAudio, SET_WORDS } from '../vocabulary/word-store';
import { CreatePracticeSetDto, SaveSetReviewsDto, UpdatePracticeSetDto } from './dto/practice-set.dto';
import { canManageSet, canPractiseSet } from './practice-sets.rules';

/** One row of the public list on /flashcards and /quiz. */
export interface PracticeSetSummary {
  id: string;
  title: string;
  description: string | null;
  module: string | null;
  ownerName: string;
  quizMode: QuizMode;
  wordCount: number;
  questionCount: number;
  /** Words of this set due for review today (logged-in learners; 0 otherwise). */
  dueCount: number;
}

/** A set in the admin / teacher list and editor. */
export interface ManagedPracticeSet extends Omit<PracticeSetSummary, 'dueCount'> {
  ownerId: string;
  isPublished: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SetWordItem {
  id: string;
  setId: string;
  hanzi: string;
  pinyin: string;
  meaningVi: string;
  exampleZh: string | null;
  exampleVi: string | null;
  audioOverride: boolean;
  hasAudio: boolean;
  audioOriginalName: string | null;
  audioPath: string | null;
  sortOrder: number;
}

export interface SetQuestionItem {
  id: string;
  setId: string;
  kind: QuizQuestionKind;
  vocabularyId: string | null;
  prompt: string | null;
  payload: QuizQuestionPayload;
  audioOverride: boolean;
  hasAudio: boolean;
  audioOriginalName: string | null;
  audioPath: string | null;
  sortOrder: number;
}

const NOT_FOUND = 'Không tìm thấy bộ đề.';

/** Summary columns shared by the public and the managed list ($1 = user id or null). */
const SUMMARY_SQL = `
  SELECT s.*, u.full_name AS owner_name,
         (SELECT count(*)::int FROM practice_set_words w WHERE w.set_id = s.id) AS word_count,
         (SELECT count(*)::int FROM practice_set_questions q WHERE q.set_id = s.id) AS question_count,
         (SELECT count(*)::int FROM practice_set_reviews r JOIN practice_set_words w ON w.id = r.word_id
          WHERE w.set_id = s.id AND r.user_id = $1 AND r.due_at <= now()) AS due_count
  FROM practice_sets s JOIN users u ON u.id = s.owner_id`;

const wordAudioPath = (setId: string, wordId: string, key: string) =>
  `/practice-sets/${encodeURIComponent(setId)}/words/${encodeURIComponent(wordId)}/audio${audioVersionParam(key)}`;
const questionAudioPath = (setId: string, questionId: string, key: string) =>
  `/practice-sets/${encodeURIComponent(setId)}/questions/${encodeURIComponent(questionId)}/audio${audioVersionParam(key)}`;

@Injectable()
export class PracticeSetsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly storage: StorageService,
  ) {}

  // ---------------------------------------------------------------------------
  // Learners (free for everyone, logged-out visitors included)
  // ---------------------------------------------------------------------------

  /** Published sets for /flashcards and /quiz, with today's due count for a logged-in learner. */
  async listPublished(user: AuthUser | null): Promise<PracticeSetSummary[]> {
    const rows = await this.db.queryAll(
      `${SUMMARY_SQL} WHERE s.is_published = TRUE ORDER BY s.sort_order, s.created_at`,
      [user?.id ?? null],
    );
    return rows.map((r) => ({ ...this.summary(r), dueCount: user ? r.due_count : 0 }));
  }

  /**
   * Everything a flashcard / quiz / writing session needs, in the same shape
   * as a lesson's practice words. `pool` holds words of other published sets
   * as quiz distractors. Drafts are only visible to who may edit them.
   */
  async practice(setId: string, user: AuthUser | null) {
    const set = await this.loadSet(setId);
    if (!canPractiseSet(set, user)) throw new NotFoundException(NOT_FOUND);

    const wordRows = await this.db.queryAll(
      `SELECT w.*, r.box, r.due_at
       FROM practice_set_words w
       LEFT JOIN practice_set_reviews r ON r.word_id = w.id AND r.user_id = $2
       WHERE w.set_id = $1
       ORDER BY w.sort_order, w.created_at`,
      [setId, user?.id ?? null],
    );
    const words = wordRows.map((r) => ({
      id: r.id,
      setId,
      hanzi: r.hanzi,
      pinyin: r.pinyin,
      meaningVi: r.meaning_vi,
      exampleZh: r.example_zh,
      exampleVi: r.example_vi,
      audioPath: r.audio_override && r.audio_storage_key ? wordAudioPath(setId, r.id, r.audio_storage_key) : null,
      box: r.box ?? null,
      dueAt: r.due_at ?? null,
    }));

    const pool = await this.db.queryAll(
      `SELECT w.id, w.hanzi, w.pinyin, w.meaning_vi AS "meaningVi"
       FROM practice_set_words w JOIN practice_sets s ON s.id = w.set_id
       WHERE s.is_published = TRUE AND w.set_id <> $1
       ORDER BY random() LIMIT 30`,
      [setId],
    );

    const quizMode = set.quiz_mode === QuizMode.MANUAL ? QuizMode.MANUAL : QuizMode.AUTO;
    let manualQuestions: Array<Record<string, unknown>> = [];
    if (quizMode === QuizMode.MANUAL) {
      const qRows = await this.db.queryAll(
        `SELECT q.*, w.hanzi AS word_hanzi, w.audio_override AS word_audio_override,
                w.audio_storage_key AS word_audio_storage_key
         FROM practice_set_questions q
         LEFT JOIN practice_set_words w ON w.id = q.word_id
         WHERE q.set_id = $1
         ORDER BY q.sort_order, q.created_at`,
        [setId],
      );
      manualQuestions = qRows.map((q) => {
        const payload = q.payload ?? {};
        const own = q.audio_override && q.audio_storage_key ? questionAudioPath(setId, q.id, q.audio_storage_key) : null;
        const linked =
          q.word_id && q.word_audio_override && q.word_audio_storage_key
            ? wordAudioPath(setId, q.word_id, q.word_audio_storage_key)
            : null;
        return {
          id: q.id,
          kind: q.kind,
          vocabularyId: q.word_id ?? null,
          prompt: q.prompt ?? null,
          payload,
          audioPath: own ?? linked,
          ttsText:
            (typeof payload.ttsText === 'string' && payload.ttsText.trim()) ||
            (typeof q.word_hanzi === 'string' && q.word_hanzi.trim()) ||
            null,
        };
      });
    }

    return {
      setId,
      title: set.title,
      description: set.description ?? null,
      module: set.module ?? null,
      isPublished: set.is_published,
      words,
      pool,
      quizMode,
      manualQuestions,
    };
  }

  /** Saves flashcard / quiz results of set words in the learner's Leitner boxes (practice_set_reviews). */
  async saveReviews(user: AuthUser, dto: SaveSetReviewsDto) {
    const ids = [...new Set(dto.results.map((r) => r.wordId))];
    const rows = await this.db.queryAll(
      `SELECT w.id, s.owner_id, s.is_published
       FROM practice_set_words w JOIN practice_sets s ON s.id = w.set_id
       WHERE w.id = ANY($1::varchar[])`,
      [ids],
    );
    if (rows.length !== ids.length || rows.some((r) => !canPractiseSet(r, user))) {
      throw new ForbiddenException('Có từ không thuộc bộ đề đang mở.');
    }
    const saved = await applyReviews(this.db, SET_REVIEWS, user.id, dto.results);
    return { saved };
  }

  async serveWordAudio(setId: string, wordId: string, user: AuthUser | null, req: Request, res: Response) {
    await this.assertCanPractise(setId, user);
    const row = await this.db.queryOne(
      'SELECT audio_storage_key, audio_mime_type FROM practice_set_words WHERE id = $1 AND set_id = $2',
      [wordId, setId],
    );
    await this.serveRowAudio(row, 'Từ này chưa có tệp âm thanh ghi đè.', req, res);
  }

  async serveQuestionAudio(setId: string, questionId: string, user: AuthUser | null, req: Request, res: Response) {
    await this.assertCanPractise(setId, user);
    const row = await this.db.queryOne(
      'SELECT audio_storage_key, audio_mime_type FROM practice_set_questions WHERE id = $1 AND set_id = $2',
      [questionId, setId],
    );
    await this.serveRowAudio(row, 'Câu hỏi này chưa có tệp âm thanh ghi đè.', req, res);
  }

  // ---------------------------------------------------------------------------
  // Admin and teachers (a teacher only their own sets, an admin every set)
  // ---------------------------------------------------------------------------

  async listManaged(user: AuthUser): Promise<ManagedPracticeSet[]> {
    const all = user.role === Role.ADMIN;
    const rows = await this.db.queryAll(
      `${SUMMARY_SQL} WHERE ($2::boolean OR s.owner_id = $1) ORDER BY s.updated_at DESC`,
      [user.id, all],
    );
    return rows.map((r) => this.managed(r));
  }

  async getManaged(setId: string, user: AuthUser): Promise<ManagedPracticeSet> {
    await this.assertCanManage(setId, user);
    return this.managedById(setId, user);
  }

  async create(dto: CreatePracticeSetDto, user: AuthUser): Promise<ManagedPracticeSet> {
    const module = await this.checkModule(dto.module);
    const id = generateId('pset');
    await this.db.query(
      `INSERT INTO practice_sets (id, title, description, module, owner_id) VALUES ($1, $2, $3, $4, $5)`,
      [id, dto.title.trim(), dto.description?.trim() || null, module, user.id],
    );
    return this.managedById(id, user);
  }

  /** Title, description, program and the published flag. Publishing needs at least one word or question. */
  async update(setId: string, dto: UpdatePracticeSetDto, user: AuthUser): Promise<ManagedPracticeSet> {
    await this.assertCanManage(setId, user);
    const sets: string[] = ['updated_at = now()'];
    const params: unknown[] = [];
    const add = (column: string, value: unknown) => {
      params.push(value);
      sets.push(`${column} = $${params.length}`);
    };
    if (dto.title !== undefined) {
      const title = dto.title.trim();
      if (title.length < 3) throw new BadRequestException('Tên bộ đề cần ít nhất 3 ký tự.');
      add('title', title);
    }
    if (dto.description !== undefined) add('description', dto.description?.trim() || null);
    if (dto.module !== undefined) add('module', await this.checkModule(dto.module));
    if (dto.isPublished !== undefined) {
      if (dto.isPublished) {
        const counts = await this.db.queryOne(
          `SELECT (SELECT count(*)::int FROM practice_set_words WHERE set_id = $1) AS words,
                  (SELECT count(*)::int FROM practice_set_questions WHERE set_id = $1) AS questions`,
          [setId],
        );
        if (!counts || (counts.words === 0 && counts.questions === 0)) {
          throw new BadRequestException('Thêm ít nhất một từ hoặc một câu hỏi trước khi xuất bản bộ đề.');
        }
      }
      add('is_published', dto.isPublished);
    }
    params.push(setId);
    await this.db.query(`UPDATE practice_sets SET ${sets.join(', ')} WHERE id = $${params.length}`, params);
    return this.managedById(setId, user);
  }

  /** Deletes the set with its words, questions and learners' reviews, then its audio files. */
  async remove(setId: string, user: AuthUser): Promise<{ deleted: true }> {
    await this.assertCanManage(setId, user);
    const keys = await this.db.queryAll<{ k: string }>(
      `SELECT audio_storage_key AS k FROM practice_set_words WHERE set_id = $1 AND audio_storage_key IS NOT NULL
       UNION ALL
       SELECT audio_storage_key AS k FROM practice_set_questions WHERE set_id = $1 AND audio_storage_key IS NOT NULL`,
      [setId],
    );
    await this.db.query('DELETE FROM practice_sets WHERE id = $1', [setId]);
    for (const { k } of keys) await this.storage.deleteFile(k);
    return { deleted: true };
  }

  async listWords(setId: string, user: AuthUser): Promise<SetWordItem[]> {
    await this.assertCanManage(setId, user);
    return this.words(setId);
  }

  /** Replaces the whole word list (same rules as a lesson's "Lưu từ vựng"). */
  async saveWords(setId: string, dto: SaveVocabularyDto, user: AuthUser): Promise<SetWordItem[]> {
    await this.assertCanManage(setId, user);
    const words = normalizeWordItems(dto.items);
    const removed = await this.db.withTransaction(async (tx) => {
      const keys = await replaceWords(tx, SET_WORDS, setId, words);
      await tx.query('UPDATE practice_sets SET updated_at = now() WHERE id = $1', [setId]);
      return keys;
    });
    for (const key of removed) await this.storage.deleteFile(key);
    return this.words(setId);
  }

  async uploadWordAudio(setId: string, wordId: string, file: Express.Multer.File | undefined, user: AuthUser) {
    if (!file) throw new BadRequestException('Vui lòng chọn tệp âm thanh để tải lên.');
    await this.assertCanManage(setId, user);
    const row = await saveOverrideAudio(this.db, this.storage, SET_WORDS, setId, wordId, file, 'Không tìm thấy từ trong bộ đề này.');
    return this.mapWord(row);
  }

  async removeWordAudio(setId: string, wordId: string, user: AuthUser) {
    await this.assertCanManage(setId, user);
    const row = await clearOverrideAudio(this.db, this.storage, SET_WORDS, setId, wordId, 'Không tìm thấy từ trong bộ đề này.');
    return this.mapWord(row);
  }

  async getQuiz(setId: string, user: AuthUser) {
    const set = await this.assertCanManage(setId, user);
    return { setId, quizMode: set.quiz_mode === QuizMode.MANUAL ? QuizMode.MANUAL : QuizMode.AUTO, questions: await this.questions(setId) };
  }

  /** Saves the quiz mode and replaces the manual questions (same rules as a lesson quiz). */
  async saveQuiz(setId: string, dto: SaveLessonQuizDto, user: AuthUser) {
    await this.assertCanManage(setId, user);
    const normalized = normalizeQuizQuestions(dto.questions);
    const removed = await this.db.withTransaction(async (tx) => {
      await tx.query('UPDATE practice_sets SET quiz_mode = $1, updated_at = now() WHERE id = $2', [dto.quizMode, setId]);
      return replaceQuizQuestions(tx, SET_QUESTIONS, setId, normalized);
    });
    for (const key of removed) await this.storage.deleteFile(key);
    return { setId, quizMode: dto.quizMode, questions: await this.questions(setId) };
  }

  async uploadQuestionAudio(setId: string, questionId: string, file: Express.Multer.File | undefined, user: AuthUser) {
    if (!file) throw new BadRequestException('Vui lòng chọn tệp âm thanh để tải lên.');
    await this.assertCanManage(setId, user);
    const row = await saveOverrideAudio(
      this.db,
      this.storage,
      SET_QUESTIONS,
      setId,
      questionId,
      file,
      'Không tìm thấy câu hỏi trong bộ đề này.',
    );
    return this.mapQuestion(row);
  }

  async removeQuestionAudio(setId: string, questionId: string, user: AuthUser) {
    await this.assertCanManage(setId, user);
    const row = await clearOverrideAudio(this.db, this.storage, SET_QUESTIONS, setId, questionId, 'Không tìm thấy câu hỏi trong bộ đề này.');
    return this.mapQuestion(row);
  }

  // ---------------------------------------------------------------------------

  private async loadSet(setId: string) {
    const set = await this.db.queryOne('SELECT * FROM practice_sets WHERE id = $1', [setId]);
    if (!set) throw new NotFoundException(NOT_FOUND);
    return set;
  }

  private async assertCanPractise(setId: string, user: AuthUser | null) {
    const set = await this.loadSet(setId);
    if (!canPractiseSet(set, user)) throw new NotFoundException(NOT_FOUND);
    return set;
  }

  private async assertCanManage(setId: string, user: AuthUser) {
    const set = await this.loadSet(setId);
    if (!canManageSet(set, user)) throw new ForbiddenException('Bạn chỉ có thể sửa bộ đề do mình tạo.');
    return set;
  }

  /** null / '' = no program; anything else must be an existing program code. */
  private async checkModule(module: string | null | undefined): Promise<string | null> {
    const code = module?.trim();
    if (!code) return null;
    const exists = await this.db.queryOne('SELECT 1 FROM program_modules WHERE code = $1', [code]);
    if (!exists) throw new BadRequestException('Chương trình học không hợp lệ.');
    return code;
  }

  private async managedById(setId: string, user: AuthUser): Promise<ManagedPracticeSet> {
    const row = await this.db.queryOne(`${SUMMARY_SQL} WHERE s.id = $2`, [user.id, setId]);
    if (!row) throw new NotFoundException(NOT_FOUND);
    return this.managed(row);
  }

  private summary(r: any): Omit<PracticeSetSummary, 'dueCount'> {
    return {
      id: r.id,
      title: r.title,
      description: r.description ?? null,
      module: r.module ?? null,
      ownerName: r.owner_name,
      quizMode: r.quiz_mode === QuizMode.MANUAL ? QuizMode.MANUAL : QuizMode.AUTO,
      wordCount: r.word_count,
      questionCount: r.question_count,
    };
  }

  private managed(r: any): ManagedPracticeSet {
    return {
      ...this.summary(r),
      ownerId: r.owner_id,
      isPublished: r.is_published,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  }

  private async words(setId: string): Promise<SetWordItem[]> {
    const rows = await this.db.queryAll('SELECT * FROM practice_set_words WHERE set_id = $1 ORDER BY sort_order, created_at', [
      setId,
    ]);
    return rows.map((r) => this.mapWord(r));
  }

  private async questions(setId: string): Promise<SetQuestionItem[]> {
    const rows = await this.db.queryAll(
      'SELECT * FROM practice_set_questions WHERE set_id = $1 ORDER BY sort_order, created_at',
      [setId],
    );
    return rows.map((r) => this.mapQuestion(r));
  }

  private mapWord(r: any): SetWordItem {
    const hasAudio = Boolean(r.audio_storage_key);
    const audioOverride = Boolean(r.audio_override);
    return {
      id: r.id,
      setId: r.set_id,
      hanzi: r.hanzi,
      pinyin: r.pinyin,
      meaningVi: r.meaning_vi,
      exampleZh: r.example_zh,
      exampleVi: r.example_vi,
      audioOverride,
      hasAudio,
      audioOriginalName: r.audio_original_name ?? null,
      audioPath: audioOverride && hasAudio ? wordAudioPath(r.set_id, r.id, r.audio_storage_key) : null,
      sortOrder: r.sort_order,
    };
  }

  private mapQuestion(r: any): SetQuestionItem {
    const hasAudio = Boolean(r.audio_storage_key);
    const audioOverride = Boolean(r.audio_override);
    return {
      id: r.id,
      setId: r.set_id,
      kind: r.kind,
      vocabularyId: r.word_id ?? null,
      prompt: r.prompt ?? null,
      payload: r.payload ?? {},
      audioOverride,
      hasAudio,
      audioOriginalName: r.audio_original_name ?? null,
      audioPath: audioOverride && hasAudio ? questionAudioPath(r.set_id, r.id, r.audio_storage_key) : null,
      sortOrder: r.sort_order,
    };
  }

  private async serveRowAudio(
    row: { audio_storage_key: string | null; audio_mime_type: string | null } | null,
    missing: string,
    req: Request,
    res: Response,
  ) {
    if (!row?.audio_storage_key || !(await this.storage.fileExists(row.audio_storage_key))) {
      throw new NotFoundException(missing);
    }
    await serveAudioFile(this.storage, row.audio_storage_key, row.audio_mime_type, req, res);
  }
}
