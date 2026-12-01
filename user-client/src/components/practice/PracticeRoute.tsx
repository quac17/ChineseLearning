'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { practiceRoutes, sourceKey, type PracticeMode, type PracticeSource } from '@/lib/practice';
import { FlashcardSession } from './FlashcardSession';
import { QuizSession } from './QuizSession';
import { pageNav, PracticeNavProvider, SetState, SetsHub, usePracticeSet, usePracticeSource } from './shared';
import { WritingSession } from './WritingSession';

const EYEBROW: Record<PracticeMode, string> = { flashcards: 'Flashcard', quiz: 'Quiz', writing: 'Luyện viết' };

/** One session in the given mode. Navigation comes from the surrounding PracticeNavProvider. */
export function PracticeSession({ mode, src }: { mode: PracticeMode; src: PracticeSource }) {
  if (mode === 'quiz') return <QuizSession src={src} />;
  if (mode === 'writing') return <WritingSession src={src} />;
  return <FlashcardSession src={src} />;
}

/**
 * The menu pages /flashcards, /quiz and /writing:
 * - no query: the list of general sets ("Bộ đề chung"),
 * - ?set=<id>: a session on that set (free, logged-out visitors included),
 * - ?due=true: today's due lesson words ("Ôn từ đến hạn", linked from the reminder email),
 * - ?lesson=<id> (old links): moves to the lesson player's "Luyện tập" tab,
 *   after the same access check as the lesson.
 */
export function PracticeRoute({ mode }: { mode: PracticeMode }) {
  const src = usePracticeSource();
  if (!src) return <SetsHub focus={mode} />;
  if ('lessonId' in src) return <LessonRedirect key={src.lessonId} lessonId={src.lessonId} mode={mode} />;
  return (
    <PracticeNavProvider value={pageNav(src)}>
      <PracticeSession key={sourceKey(src)} mode={mode} src={src} />
    </PracticeNavProvider>
  );
}

function LessonRedirect({ lessonId, mode }: { lessonId: string; mode: PracticeMode }) {
  const router = useRouter();
  const { set, error } = usePracticeSet({ lessonId });

  useEffect(() => {
    if (set?.courseId) router.replace(practiceRoutes.lesson(set.courseId, lessonId, mode));
  }, [set, lessonId, mode, router]);

  return <SetState set={null} error={error} eyebrow={EYEBROW[mode]} />;
}
