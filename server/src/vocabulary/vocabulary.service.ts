import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { StorageService } from '../common/storage/storage.service';
import { Role } from '../common/types/domain.types';
import { CoursesService } from '../courses/courses.service';
import { DatabaseService } from '../database/database.service';
import { audioVersionParam, serveAudioFile } from './audio-upload';
import { SaveVocabularyDto } from './dto/vocabulary.dto';
import { clearOverrideAudio, LESSON_WORDS, normalizeWordItems, replaceWords, saveOverrideAudio } from './word-store';

export interface VocabularyItem {
  id: string;
  lessonId: string;
  hanzi: string;
  pinyin: string;
  meaningVi: string;
  exampleZh: string | null;
  exampleVi: string | null;
  audioOverride: boolean;
  hasAudio: boolean;
  audioOriginalName: string | null;
  /** Media API path when audioOverride is enabled and an audio file exists; null = use built-in TTS. */
  audioPath: string | null;
  sortOrder: number;
}

@Injectable()
export class VocabularyService {
  constructor(
    private readonly db: DatabaseService,
    private readonly courses: CoursesService,
    private readonly storage: StorageService,
  ) {}

  /** Same rule as the video: free lessons in published courses are public, paid ones need access. */
  async listForViewer(lessonId: string, user: AuthUser | null): Promise<VocabularyItem[]> {
    const lesson = await this.loadLesson(lessonId);
    await this.assertCanReadLesson(lesson, user, 'Bạn chưa có quyền xem từ vựng của bài học này.');
    return this.list(lessonId);
  }

  /**
   * Saves the lesson's whole list in one transaction (owner teacher or admin):
   * words sent with their id are updated in place, words without one are
   * added, and words left out are deleted (along with their uploaded audio).
   */
  async save(lessonId: string, dto: SaveVocabularyDto, user: AuthUser): Promise<VocabularyItem[]> {
    const lesson = await this.loadLesson(lessonId);
    await this.courses.assertCanManageCourse(lesson.course_id, user);
    const words = normalizeWordItems(dto.items);
    const removedAudioKeys = await this.db.withTransaction((tx) => replaceWords(tx, LESSON_WORDS, lessonId, words));
    for (const key of removedAudioKeys) {
      await this.storage.deleteFile(key);
    }
    return this.list(lessonId);
  }

  /** Uploads/replaces the custom audio override file for a vocabulary word. */
  async uploadAudio(
    lessonId: string,
    vocabId: string,
    file: Express.Multer.File | undefined,
    user: AuthUser,
  ): Promise<VocabularyItem> {
    if (!file) {
      throw new BadRequestException('Vui lòng chọn tệp âm thanh để tải lên.');
    }
    const lesson = await this.loadLesson(lessonId);
    await this.courses.assertCanManageCourse(lesson.course_id, user);
    const updated = await saveOverrideAudio(
      this.db,
      this.storage,
      LESSON_WORDS,
      lessonId,
      vocabId,
      file,
      'Không tìm thấy từ vựng trong bài học này.',
    );
    return this.mapRow(updated);
  }

  /** Removes the custom audio override file and falls back to built-in TTS. */
  async removeAudio(lessonId: string, vocabId: string, user: AuthUser): Promise<VocabularyItem> {
    const lesson = await this.loadLesson(lessonId);
    await this.courses.assertCanManageCourse(lesson.course_id, user);
    const updated = await clearOverrideAudio(
      this.db,
      this.storage,
      LESSON_WORDS,
      lessonId,
      vocabId,
      'Không tìm thấy từ vựng trong bài học này.',
    );
    return this.mapRow(updated);
  }

  /** Streams or redirects (GCS signed URL) to a vocabulary word's custom audio after checking access. */
  async serveAudio(
    lessonId: string,
    vocabId: string,
    user: AuthUser | null,
    req: Request,
    res: Response,
  ): Promise<void> {
    const lesson = await this.loadLesson(lessonId);
    await this.assertCanReadLesson(lesson, user, 'Bạn chưa có quyền nghe âm thanh của bài học này.');

    const vocab = await this.db.queryOne(
      'SELECT audio_storage_key, audio_mime_type FROM lesson_vocabulary WHERE id = $1 AND lesson_id = $2',
      [vocabId, lessonId],
    );
    if (!vocab?.audio_storage_key || !(await this.storage.fileExists(vocab.audio_storage_key))) {
      throw new NotFoundException('Từ vựng này chưa có tệp âm thanh ghi đè.');
    }

    await serveAudioFile(this.storage, vocab.audio_storage_key, vocab.audio_mime_type, req, res);
  }

  private mapRow(r: any): VocabularyItem {
    const hasAudio = Boolean(r.audio_storage_key);
    const audioOverride = Boolean(r.audio_override);
    return {
      id: r.id,
      lessonId: r.lesson_id,
      hanzi: r.hanzi,
      pinyin: r.pinyin,
      meaningVi: r.meaning_vi,
      exampleZh: r.example_zh,
      exampleVi: r.example_vi,
      audioOverride,
      hasAudio,
      audioOriginalName: r.audio_original_name ?? null,
      audioPath:
        audioOverride && hasAudio
          ? `/lessons/${encodeURIComponent(r.lesson_id)}/vocabulary/${encodeURIComponent(r.id)}/audio${audioVersionParam(r.audio_storage_key)}`
          : null,
      sortOrder: r.sort_order,
    };
  }

  private async list(lessonId: string): Promise<VocabularyItem[]> {
    const rows = await this.db.queryAll(
      `SELECT * FROM lesson_vocabulary WHERE lesson_id = $1 ORDER BY sort_order ASC, created_at ASC`,
      [lessonId],
    );
    return rows.map((r) => this.mapRow(r));
  }

  private async loadLesson(lessonId: string) {
    const lesson = await this.db.queryOne(
      `SELECT l.id, l.course_id, l.is_free, c.is_published, c.teacher_id
       FROM lessons l JOIN courses c ON c.id = l.course_id
       WHERE l.id = $1`,
      [lessonId],
    );
    if (!lesson) throw new NotFoundException('Không tìm thấy bài học.');
    return lesson;
  }

  private async assertCanReadLesson(
    lesson: { course_id: string; is_free: boolean; is_published: boolean; teacher_id: string },
    user: AuthUser | null,
    message: string,
  ) {
    const isManager = Boolean(user) && (user!.role === Role.ADMIN || lesson.teacher_id === user!.id);
    if (!lesson.is_published && !isManager) {
      throw new ForbiddenException(message);
    }
    if (!lesson.is_free && !(await this.courses.checkUserCourseAccess(lesson.course_id, user))) {
      throw new ForbiddenException(message);
    }
  }
}
