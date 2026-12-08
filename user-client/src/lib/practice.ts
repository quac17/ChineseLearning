import { apiRequest } from './api';
import type { ProgramModule, QuizMode, QuizQuestionKind, QuizQuestionPayload } from './types';

/** GET /practice/decks */
export interface PracticeDecks {
  dueCount: number;
  courses: Array<{
    courseId: string;
    courseTitle: string;
    module: ProgramModule;
    lessons: Array<{
      lessonId: string;
      title: string;
      wordCount: number;
      dueCount: number;
      quizMode?: QuizMode;
      quizCount?: number;
    }>;
  }>;
}

/** A word to practise: a lesson word (lesson fields set) or a word of a general set (setId set). */
export interface PracticeWord {
  id: string;
  lessonId?: string;
  lessonTitle?: string;
  courseId?: string;
  courseTitle?: string;
  setId?: string;
  hanzi: string;
  pinyin: string;
  meaningVi: string;
  exampleZh: string | null;
  exampleVi: string | null;
  audioPath?: string | null;
  box: number | null;
  dueAt: string | null;
}

export interface PracticeManualQuizQuestion {
  id: string;
  kind: QuizQuestionKind;
  vocabularyId: string | null;
  prompt: string | null;
  payload: QuizQuestionPayload;
  audioPath: string | null;
  ttsText: string | null;
}

/**
 * GET /practice/words (a lesson or the due words) or GET /practice-sets/:id/practice
 * (a general set): the session's words, other words as quiz distractors (`pool`)
 * and the manual quiz questions.
 */
export interface PracticeSet {
  title: string;
  /** Set for a general practice set: results go to its own Leitner boxes. */
  setId?: string;
  description?: string | null;
  /** Set for a single lesson, so old links can open the lesson player. */
  lessonId?: string;
  courseId?: string;
  words: PracticeWord[];
  pool: Array<{ id: string; hanzi: string; pinyin: string; meaningVi: string }>;
  quizMode?: QuizMode;
  manualQuestions?: PracticeManualQuizQuestion[];
}

export type ReviewOutcome = 'remembered' | 'forgot' | 'quiz_correct' | 'quiz_wrong';

/** What a session practises: one lesson, the lesson words due today, or one general set. */
export type PracticeSource = { lessonId: string } | { due: true } | { setId: string };

export type PracticeMode = 'flashcards' | 'quiz' | 'writing';

export const PRACTICE_MODES: PracticeMode[] = ['flashcards', 'quiz', 'writing'];

export const MODE_LABELS: Record<PracticeMode, string> = {
  flashcards: 'Flashcard',
  quiz: 'Quiz',
  writing: 'Luyện viết',
};

/** Stable key of a source, for React keys and effects. */
export function sourceKey(src: PracticeSource): string {
  if ('due' in src) return 'due';
  return 'setId' in src ? `set:${src.setId}` : `lesson:${src.lessonId}`;
}

export function practiceQuery(src: PracticeSource): string {
  if ('due' in src) return 'due=true';
  return 'setId' in src ? `set=${encodeURIComponent(src.setId)}` : `lesson=${encodeURIComponent(src.lessonId)}`;
}

export function loadPracticeSet(src: PracticeSource) {
  if ('setId' in src) return apiRequest<PracticeSet>(`/practice-sets/${encodeURIComponent(src.setId)}/practice`);
  const qs = 'due' in src ? 'due=true' : `lessonId=${encodeURIComponent(src.lessonId)}`;
  return apiRequest<PracticeSet>(`/practice/words?${qs}`);
}

/**
 * Saves results for a logged-in learner; a no-op (resolved) when logged out.
 * Words of a general set go to its own Leitner boxes, lesson words to the lesson ones.
 */
export async function saveReviews(
  set: Pick<PracticeSet, 'setId'>,
  loggedIn: boolean,
  results: Array<{ vocabularyId: string; outcome: ReviewOutcome }>,
): Promise<void> {
  if (!loggedIn || results.length === 0) return;
  if (set.setId) {
    const body = { results: results.map((r) => ({ wordId: r.vocabularyId, outcome: r.outcome })) };
    await apiRequest('/practice-sets/reviews', { method: 'POST', body: JSON.stringify(body) });
    return;
  }
  await apiRequest('/practice/reviews', { method: 'POST', body: JSON.stringify({ results }) });
}

export const practiceRoutes = {
  /** The general sets list ("Bộ đề chung"). */
  hub: '/flashcards',
  flashcards: (src: PracticeSource) => `/flashcards?${practiceQuery(src)}`,
  quiz: (src: PracticeSource) => `/quiz?${practiceQuery(src)}`,
  writing: (src: PracticeSource) => `/writing?${practiceQuery(src)}`,
  mode: (mode: PracticeMode, src: PracticeSource) => `/${mode}?${practiceQuery(src)}`,
  /** Lesson practice lives in the lesson player ("Luyện tập" tab). */
  lesson: (courseId: string, lessonId: string, mode?: PracticeMode) =>
    `/learn/${encodeURIComponent(courseId)}/${encodeURIComponent(lessonId)}${mode ? `?practice=${mode}` : ''}`,
};

export function shuffle<T>(items: T[]): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** "Nǐ hǎo" / "ni3 hao3" / "nihao" all compare equal: strip tones, digits, spaces. */
export function looseAnswer(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ü/g, 'u')
    .replace(/[0-9\s'’·.,，。!?！？]/g, '')
    .toLowerCase();
}
