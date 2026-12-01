import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { StorageService } from '../common/storage/storage.service';
import { QuizMode, QuizQuestionKind, Role } from '../common/types/domain.types';
import { CoursesService } from '../courses/courses.service';
import { DatabaseService } from '../database/database.service';
import { audioVersionParam, serveAudioFile } from '../vocabulary/audio-upload';
import { clearOverrideAudio, saveOverrideAudio } from '../vocabulary/word-store';
import { SaveLessonQuizDto } from './dto/lesson-quiz.dto';
import { QuizQuestionPayload } from './lesson-quiz.rules';
import { LESSON_QUESTIONS, normalizeQuizQuestions, replaceQuizQuestions } from './quiz-store';

export interface LessonQuizQuestionItem {
  id: string;
  lessonId: string;
  kind: QuizQuestionKind;
  vocabularyId: string | null;
  prompt: string | null;
  payload: QuizQuestionPayload;
  audioOverride: boolean;
  hasAudio: boolean;
  audioOriginalName: string | null;
  /** Media API path when the question has its own uploaded audio with override enabled. */
  audioPath: string | null;
  sortOrder: number;
}

export interface LessonQuizConfig {
  lessonId: string;
  quizMode: QuizMode;
  questions: LessonQuizQuestionItem[];
}

@Injectable()
export class LessonQuizService {
  constructor(
    private readonly db: DatabaseService,
    private readonly courses: CoursesService,
    private readonly storage: StorageService,
  ) {}

  /** Teacher/admin view of a lesson's quiz mode and manual questions. */
  async getForTeacher(lessonId: string, user: AuthUser): Promise<LessonQuizConfig> {
    const lesson = await this.loadLesson(lessonId);
    await this.courses.assertCanManageCourse(lesson.course_id, user);
    return {
      lessonId,
      quizMode: lesson.quiz_mode === QuizMode.MANUAL ? QuizMode.MANUAL : QuizMode.AUTO,
      questions: await this.list(lessonId),
    };
  }

  /** Saves quizMode (AUTO | MANUAL) and replaces the lesson's manual question list in one transaction. */
  async save(lessonId: string, dto: SaveLessonQuizDto, user: AuthUser): Promise<LessonQuizConfig> {
    const lesson = await this.loadLesson(lessonId);
    await this.courses.assertCanManageCourse(lesson.course_id, user);
    const normalized = normalizeQuizQuestions(dto.questions);

    const removedAudioKeys = await this.db.withTransaction(async (tx) => {
      await tx.query('UPDATE lessons SET quiz_mode = $1, updated_at = now() WHERE id = $2', [dto.quizMode, lessonId]);
      return replaceQuizQuestions(tx, LESSON_QUESTIONS, lessonId, normalized);
    });
    for (const key of removedAudioKeys) {
      await this.storage.deleteFile(key);
    }

    return {
      lessonId,
      quizMode: dto.quizMode,
      questions: await this.list(lessonId),
    };
  }

  /** Uploads/replaces custom override audio for one manual quiz question (used by `listen` questions). */
  async uploadAudio(
    lessonId: string,
    questionId: string,
    file: Express.Multer.File | undefined,
    user: AuthUser,
  ): Promise<LessonQuizQuestionItem> {
    if (!file) {
      throw new BadRequestException('Vui lòng chọn tệp âm thanh để tải lên.');
    }
    const lesson = await this.loadLesson(lessonId);
    await this.courses.assertCanManageCourse(lesson.course_id, user);
    const updated = await saveOverrideAudio(
      this.db,
      this.storage,
      LESSON_QUESTIONS,
      lessonId,
      questionId,
      file,
      'Không tìm thấy câu hỏi quiz trong bài học này.',
    );
    return this.mapRow(updated);
  }

  async removeAudio(lessonId: string, questionId: string, user: AuthUser): Promise<LessonQuizQuestionItem> {
    const lesson = await this.loadLesson(lessonId);
    await this.courses.assertCanManageCourse(lesson.course_id, user);
    const updated = await clearOverrideAudio(
      this.db,
      this.storage,
      LESSON_QUESTIONS,
      lessonId,
      questionId,
      'Không tìm thấy câu hỏi quiz trong bài học này.',
    );
    return this.mapRow(updated);
  }

  /** Access-checked custom audio for a manual quiz question. */
  async serveAudio(
    lessonId: string,
    questionId: string,
    user: AuthUser | null,
    req: Request,
    res: Response,
  ): Promise<void> {
    const lesson = await this.loadLesson(lessonId);
    const isManager = Boolean(user) && (user!.role === Role.ADMIN || lesson.teacher_id === user!.id);
    if (!lesson.is_published && !isManager) {
      throw new ForbiddenException('Bạn chưa có quyền nghe âm thanh của bài học này.');
    }
    if (!lesson.is_free && !(await this.courses.checkUserCourseAccess(lesson.course_id, user))) {
      throw new ForbiddenException('Bạn chưa có quyền nghe âm thanh của bài học này.');
    }

    const row = await this.db.queryOne(
      'SELECT audio_storage_key, audio_mime_type FROM lesson_quiz_questions WHERE id = $1 AND lesson_id = $2',
      [questionId, lessonId],
    );
    if (!row?.audio_storage_key || !(await this.storage.fileExists(row.audio_storage_key))) {
      throw new NotFoundException('Câu hỏi này chưa có tệp âm thanh ghi đè.');
    }

    await serveAudioFile(this.storage, row.audio_storage_key, row.audio_mime_type, req, res);
  }

  private mapRow(r: any): LessonQuizQuestionItem {
    const hasAudio = Boolean(r.audio_storage_key);
    const audioOverride = Boolean(r.audio_override);
    return {
      id: r.id,
      lessonId: r.lesson_id,
      kind: r.kind,
      vocabularyId: r.vocabulary_id ?? null,
      prompt: r.prompt ?? null,
      payload: r.payload ?? {},
      audioOverride,
      hasAudio,
      audioOriginalName: r.audio_original_name ?? null,
      audioPath:
        audioOverride && hasAudio
          ? `/lessons/${encodeURIComponent(r.lesson_id)}/quiz/${encodeURIComponent(r.id)}/audio${audioVersionParam(r.audio_storage_key)}`
          : null,
      sortOrder: r.sort_order,
    };
  }

  private async list(lessonId: string): Promise<LessonQuizQuestionItem[]> {
    const rows = await this.db.queryAll(
      `SELECT * FROM lesson_quiz_questions WHERE lesson_id = $1 ORDER BY sort_order ASC, created_at ASC`,
      [lessonId],
    );
    return rows.map((r) => this.mapRow(r));
  }

  private async loadLesson(lessonId: string) {
    const lesson = await this.db.queryOne(
      `SELECT l.id, l.course_id, l.is_free, l.quiz_mode, c.is_published, c.teacher_id
       FROM lessons l JOIN courses c ON c.id = l.course_id
       WHERE l.id = $1`,
      [lessonId],
    );
    if (!lesson) throw new NotFoundException('Không tìm thấy bài học.');
    return lesson;
  }
}
