'use client';

import { useMemo } from 'react';
import { MODE_LABELS, PRACTICE_MODES, type PracticeMode } from '@/lib/practice';
import { PracticeSession } from './PracticeRoute';
import s from './practice.module.css';
import { PracticeNavProvider, SaveHint, type PracticeNav } from './shared';

const MODE_HINTS: Record<PracticeMode, string> = {
  flashcards: 'Lật thẻ, tự chấm đã nhớ hay chưa',
  quiz: 'Trắc nghiệm, nghe, sắp xếp, điền từ, nối cặp',
  writing: 'Viết chữ Hán theo thứ tự nét',
};

/**
 * "Luyện tập theo bài": the lesson's flashcards, quiz and writing, run inside
 * the lesson player. Only rendered for a lesson the viewer can watch; the API
 * checks the same access again (free lesson or `can_view`).
 */
export function LessonPractice({
  lessonId,
  wordCount,
  manualQuizCount,
  mode,
  onModeChange,
}: {
  lessonId: string;
  wordCount: number;
  /** Questions of a MANUAL lesson quiz (0 when the quiz is generated from words). */
  manualQuizCount: number;
  /** The running session, or null for the mode picker. */
  mode: PracticeMode | null;
  onModeChange: (mode: PracticeMode | null) => void;
}) {
  const available = PRACTICE_MODES.filter((m) => (m === 'quiz' ? wordCount > 0 || manualQuizCount > 0 : wordCount > 0));
  const nav = useMemo<PracticeNav>(
    () => ({
      embedded: true,
      back: { label: 'Chọn cách luyện khác', onClick: () => onModeChange(null) },
      mode: (m) => (available.includes(m) ? { onClick: () => onModeChange(m) } : null),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [onModeChange, available.join()],
  );

  if (available.length === 0) return <p className={s.muted}>Bài học này chưa có từ vựng hay câu hỏi để luyện tập.</p>;

  if (mode && available.includes(mode)) {
    return (
      <PracticeNavProvider value={nav}>
        <PracticeSession key={`${lessonId}-${mode}`} mode={mode} src={{ lessonId }} />
      </PracticeNavProvider>
    );
  }

  const counts: Record<PracticeMode, string> = {
    flashcards: `${wordCount} từ`,
    quiz: manualQuizCount > 0 ? `${manualQuizCount} câu hỏi` : 'Tự tạo từ từ vựng',
    writing: `${wordCount} từ`,
  };
  return (
    <div className={s.embedded}>
      <div className={s.modes}>
        {available.map((m) => (
          <button key={m} type="button" className={s.modeCard} onClick={() => onModeChange(m)}>
            <b>{MODE_LABELS[m]}</b>
            <span>{MODE_HINTS[m]}</span>
            <span>{counts[m]}</span>
          </button>
        ))}
      </div>
      <SaveHint />
    </div>
  );
}
