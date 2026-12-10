'use client';

import { useMemo } from 'react';
import { MODE_LABELS, PRACTICE_MODES, type PracticeMode } from '@/lib/practice';
import { stopAudio } from '@/lib/speech';
import type { DocumentLink } from '@/lib/types';
import { PracticeSession } from './PracticeRoute';
import s from './practice.module.css';
import { PracticeNavProvider, PracticeShell, SaveHint, type PracticeNav } from './shared';

export type LessonPracticeMode = PracticeMode | 'links';

const MODE_HINTS: Record<PracticeMode, string> = {
  flashcards: 'Lật thẻ, tự chấm đã nhớ hay chưa',
  quiz: 'Trắc nghiệm, nghe, sắp xếp, điền từ, nối cặp',
  writing: 'Viết chữ Hán theo thứ tự nét',
};

/**
 * "Luyện tập theo bài": the lesson's flashcards, quiz, writing and external
 * exercise links, run inside the lesson player. Only rendered for a lesson the
 * viewer can watch; the API checks the same access again (free lesson or `can_view`).
 */
export function LessonPractice({
  lessonId,
  lessonTitle,
  wordCount,
  manualQuizCount,
  links = [],
  mode,
  onModeChange,
}: {
  lessonId: string;
  lessonTitle?: string;
  wordCount: number;
  /** Questions of a MANUAL lesson quiz (0 when the quiz is generated from words). */
  manualQuizCount: number;
  /** External exercise links attached to the lesson ("Link bài tập"). */
  links?: DocumentLink[];
  /** The running session, or null for the mode picker. */
  mode: LessonPracticeMode | null;
  onModeChange: (mode: LessonPracticeMode | null) => void;
}) {
  const available = PRACTICE_MODES.filter((m) => (m === 'quiz' ? wordCount > 0 || manualQuizCount > 0 : wordCount > 0));
  const hasLinks = links.length > 0;
  const nav = useMemo<PracticeNav>(
    () => ({
      embedded: true,
      back: {
        label: 'Chọn cách luyện khác',
        onClick: () => {
          stopAudio();
          onModeChange(null);
        },
      },
      mode: (m) =>
        available.includes(m)
          ? {
              onClick: () => {
                stopAudio();
                onModeChange(m);
              },
            }
          : null,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [onModeChange, available.join()],
  );

  if (available.length === 0 && !hasLinks) {
    return <p className={s.muted}>Bài học này chưa có từ vựng hay câu hỏi để luyện tập.</p>;
  }

  if (mode === 'links' && hasLinks) {
    return (
      <PracticeNavProvider value={nav}>
        <PracticeShell
          eyebrow={lessonTitle ? `Link bài tập · ${lessonTitle}` : 'Link bài tập'}
          title="Link bài tập"
          showBack
          aside={<span className={s.count}>{links.length} link</span>}
        >
          <section className={s.panel}>
            <ul className={s.options}>
              {links.map((link, i) => (
                <li key={`${link.url}-${i}`}>
                  <a
                    href={link.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`${s.option} ${s.linkOption}`}
                  >
                    <span className={s.linkOptionMain}>
                      <span className={s.key}>{i + 1}</span>
                      <span className={s.linkOptionText}>
                        <span className={s.linkOptionLabel}>{link.label}</span>
                        <span className={s.linkOptionUrl}>{link.url}</span>
                      </span>
                    </span>
                    <span className={s.linkOptionOpen}>Mở link ↗</span>
                  </a>
                </li>
              ))}
            </ul>
          </section>
        </PracticeShell>
      </PracticeNavProvider>
    );
  }

  if (mode && mode !== 'links' && available.includes(mode)) {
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
  const previewLinks = links.slice(0, 2);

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
        {hasLinks && (
          <div
            role="button"
            tabIndex={0}
            aria-label="Link bài tập"
            className={s.modeCard}
            onClick={() => onModeChange('links')}
            onKeyDown={(e) => {
              if ((e.target as HTMLElement).tagName === 'A') return;
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onModeChange('links');
              }
            }}
          >
            <b>Link bài tập</b>
            <ul className={s.modeLinkPreview}>
              {previewLinks.map((link, i) => (
                <li key={`${link.url}-${i}`}>
                  <a
                    href={link.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {link.label}
                  </a>
                </li>
              ))}
            </ul>
            <span>
              {links.length > 2 ? `${links.length} link · +${links.length - 2} link khác` : `${links.length} link`}
            </span>
          </div>
        )}
      </div>
      <SaveHint />
    </div>
  );
}
