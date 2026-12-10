'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Alert, Button, EmptyState, LinkButton, ProgramBadge, Skeleton } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { apiRequest } from '@/lib/api';
import { routes } from '@/lib/courses';
import {
  loadPracticeSet,
  MODE_LABELS,
  PRACTICE_MODES,
  practiceRoutes,
  sourceKey,
  type PracticeMode,
  type PracticeSet,
  type PracticeSource,
} from '@/lib/practice';
import type { PracticeSetSummary } from '@/lib/types';
import s from './practice.module.css';

/** ?set=<id>, ?due=true or the old ?lesson=<id>; null when the page should show the set list. */
export function usePracticeSource(): PracticeSource | null {
  const sp = useSearchParams();
  const setId = sp.get('set');
  const lessonId = sp.get('lesson');
  if (setId) return { setId };
  if (sp.get('due') === 'true') return { due: true };
  if (lessonId) return { lessonId };
  return null;
}

export function usePracticeSet(src: PracticeSource) {
  const { loading: authLoading } = useAuth();
  const [set, setSet] = useState<PracticeSet | null>(null);
  const [error, setError] = useState('');
  const key = sourceKey(src);

  useEffect(() => {
    if (authLoading) return;
    let cancelled = false;
    setSet(null);
    setError('');
    loadPracticeSet(src)
      .then((d) => !cancelled && setSet(d))
      .catch((err: Error) => !cancelled && setError(err.message || 'Không tải được từ vựng.'));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, authLoading]);

  return { set, error };
}

// ---------------------------------------------------------------------------
// Navigation: a session runs on its own page (/flashcards?set=…) or inside the
// lesson player ("Luyện tập" tab), where links become in-place switches.
// ---------------------------------------------------------------------------

export type NavTarget = { href: string } | { onClick: () => void };

export interface PracticeNav {
  /** Inside the lesson player: smaller headings, no page frame. */
  embedded: boolean;
  /** Leave the session ("Về danh sách bộ đề", "Chọn cách luyện khác"). */
  back: NavTarget & { label: string };
  /** The same words in another mode, or null when that mode is not offered. */
  mode: (mode: PracticeMode) => NavTarget | null;
}

/** Navigation of a session opened on the /flashcards, /quiz or /writing page. */
export function pageNav(src: PracticeSource): PracticeNav {
  return {
    embedded: false,
    back: { href: practiceRoutes.hub, label: 'setId' in src ? 'Về danh sách bộ đề' : 'Về Ôn tập' },
    mode: (mode) => ('due' in src && mode === 'writing' ? null : { href: practiceRoutes.mode(mode, src) }),
  };
}

const PracticeNavContext = createContext<PracticeNav>(pageNav({ due: true }));

export function PracticeNavProvider({ value, children }: { value: PracticeNav; children: ReactNode }) {
  return <PracticeNavContext.Provider value={value}>{children}</PracticeNavContext.Provider>;
}

export const usePracticeNav = () => useContext(PracticeNavContext);

/** A link on a page, a button inside the player. */
export function NavButton({
  to,
  variant = 'outline',
  size,
  children,
}: {
  to: NavTarget;
  variant?: 'ink' | 'outline' | 'subtle';
  size?: 'sm' | 'lg';
  children: ReactNode;
}) {
  if ('href' in to) {
    return (
      <LinkButton href={to.href} variant={variant} size={size}>
        {children}
      </LinkButton>
    );
  }
  return (
    <Button variant={variant} size={size} onClick={to.onClick}>
      {children}
    </Button>
  );
}

export function PracticeShell({
  eyebrow,
  title,
  aside,
  wide,
  showBack,
  children,
}: {
  eyebrow: string;
  title: ReactNode;
  aside?: ReactNode;
  wide?: boolean;
  showBack?: boolean;
  children: ReactNode;
}) {
  const { embedded, back } = usePracticeNav();
  const Heading = embedded ? 'h2' : 'h1';
  return (
    <div className={embedded ? s.embedded : `${s.page} ${wide ? s.wide : ''}`}>
      {showBack && (
        <div>
          <NavButton to={back} variant="subtle" size="sm">
            <span aria-hidden="true">←</span> {back.label}
          </NavButton>
        </div>
      )}
      <div className={s.head}>
        <div>
          <p className={s.eyebrow}>{eyebrow}</p>
          <Heading className={embedded ? s.embeddedTitle : s.title}>{title}</Heading>
        </div>
        {aside}
      </div>
      {children}
    </div>
  );
}

/** Loading / error / empty states shared by the three sessions. */
export function SetState({ set, error, eyebrow }: { set: PracticeSet | null; error: string; eyebrow: string }) {
  const nav = usePracticeNav();
  if (error) {
    return (
      <PracticeShell eyebrow={eyebrow} title="Không mở được bài luyện tập">
        <Alert tone="error">{error}</Alert>
        <div>
          <NavButton to={nav.back}>{nav.back.label}</NavButton>
        </div>
      </PracticeShell>
    );
  }
  if (!set) {
    return (
      <PracticeShell eyebrow={eyebrow} title={<Skeleton width={260} height={30} />} showBack>
        <Skeleton height={320} />
      </PracticeShell>
    );
  }
  return (
    <PracticeShell eyebrow={eyebrow} title={set.title}>
      <EmptyState title="Không có từ nào để luyện" action={<NavButton to={nav.back}>{nav.back.label}</NavButton>}>
        {set.setId
          ? 'Bộ đề này chưa có từ vựng.'
          : 'Bài này chưa có từ vựng, hoặc hôm nay bạn đã ôn hết các từ đến hạn.'}
      </EmptyState>
    </PracticeShell>
  );
}

/** Soft hint for logged-out visitors: they practise freely, nothing is saved. */
export function SaveHint() {
  const { user, loading } = useAuth();
  // Back to this very session after logging in.
  const [here, setHere] = useState(practiceRoutes.hub);
  useEffect(() => setHere(`${window.location.pathname}${window.location.search}`), []);
  if (loading || user) return null;
  return (
    <p className={s.muted}>
      <Link href={routes.login(here)}>Đăng nhập để lưu tiến độ</Link> và ôn lại đúng hạn.
    </p>
  );
}

const HUB_TITLES: Record<PracticeMode, string> = {
  flashcards: 'Flashcard',
  quiz: 'Quiz',
  writing: 'Luyện viết chữ Hán',
};

/**
 * The menu pages /flashcards, /quiz and /writing: every published general set
 * ("Bộ đề chung"), free for everyone. Lesson practice is not listed here; it
 * lives in the lesson player. Logged-in learners also see their due lesson words.
 */
export function SetsHub({ focus = 'flashcards' }: { focus?: PracticeMode }) {
  const { user, loading: authLoading } = useAuth();
  const [sets, setSets] = useState<PracticeSetSummary[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (authLoading) return;
    let cancelled = false;
    apiRequest<PracticeSetSummary[]>('/practice-sets')
      .then((d) => !cancelled && setSets(d))
      .catch((err: Error) => !cancelled && setError(err.message || 'Không tải được danh sách bộ đề.'));
    return () => {
      cancelled = true;
    };
  }, [authLoading, user?.id]);

  return (
    <PracticeShell eyebrow="Bộ đề chung · miễn phí" title={HUB_TITLES[focus]} wide>
      {error && <Alert tone="error">{error}</Alert>}

      {user ? (
        <DueReviewCard hideWhenEmpty />
      ) : (
        !authLoading && (
          <Alert tone="info">
            Mọi bộ đề đều miễn phí, không cần tài khoản.{' '}
            <Link href={routes.login(focus === 'flashcards' ? practiceRoutes.hub : `/${focus}`)}>Đăng nhập để lưu tiến độ</Link>{' '}
            và ôn lại đúng hạn.
          </Alert>
        )
      )}

      {!sets && !error ? (
        <Skeleton height={240} />
      ) : sets && sets.length === 0 ? (
        <EmptyState
          title="Chưa có bộ đề nào"
          action={
            <LinkButton href={routes.catalog()} variant="outline">
              Xem khoá học
            </LinkButton>
          }
        >
          Giáo viên đang soạn bộ đề. Từ vựng và quiz của từng bài học nằm trong trang học của bài đó.
        </EmptyState>
      ) : (
        <ul className={s.sets} aria-label="Bộ đề chung">
          {sets?.map((set) => {
            const src = { setId: set.id };
            const canQuiz = set.wordCount > 0 || (set.quizMode === 'MANUAL' && set.questionCount > 0);
            const meta = [
              set.wordCount > 0 ? `${set.wordCount} từ` : '',
              set.quizMode === 'MANUAL' && set.questionCount > 0 ? `${set.questionCount} câu quiz` : '',
              user && set.dueCount > 0 ? `${set.dueCount} cần ôn` : '',
            ].filter(Boolean);
            return (
              <li key={set.id} className={s.setCard}>
                <div className={s.setText}>
                  {set.module && (
                    <span>
                      <ProgramBadge program={set.module} />
                    </span>
                  )}
                  <h2 className={s.setTitle}>{set.title}</h2>
                  {set.description && <p className={s.muted}>{set.description}</p>}
                  <p className={s.setMeta}>
                    {meta.join(' · ')}
                    {meta.length > 0 ? ' · ' : ''}
                    {set.ownerName}
                  </p>
                </div>
                <div className={s.row}>
                  {PRACTICE_MODES.filter((m) => (m === 'quiz' ? canQuiz : set.wordCount > 0)).map((m) => (
                    <LinkButton
                      key={m}
                      href={practiceRoutes.mode(m, src)}
                      variant={m === focus ? 'ink' : 'outline'}
                      size="sm"
                      aria-label={`${MODE_LABELS[m]}: ${set.title}`}
                    >
                      {MODE_LABELS[m]}
                    </LinkButton>
                  ))}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </PracticeShell>
  );
}

/**
 * "Ôn từ đến hạn": lesson words due today across the lessons the learner can
 * still watch (Leitner boxes). Shown in My courses and, when there is
 * something due, at the top of the practice menu pages.
 */
export function DueReviewCard({ hideWhenEmpty = false }: { hideWhenEmpty?: boolean }) {
  const { user } = useAuth();
  const [due, setDue] = useState<number | null>(null);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    apiRequest<{ dueCount: number }>('/practice/due')
      .then((d) => !cancelled && setDue(d.dueCount))
      .catch(() => !cancelled && setDue(null));
    return () => {
      cancelled = true;
    };
  }, [user]);

  if (!user || due === null || (hideWhenEmpty && due === 0)) return null;
  return (
    <section className={s.due} aria-labelledby="due-title">
      <div>
        <h2 id="due-title">Hôm nay: {due} từ cần ôn</h2>
        <p className={s.muted}>
          {due > 0
            ? 'Từ vựng của các bài học bạn đang học, chưa nhớ hoặc đã đến hạn ôn lại (hộp Leitner).'
            : 'Chưa có từ nào của bài học đến hạn. Luyện từ mới trong tab Luyện tập của mỗi bài.'}
        </p>
      </div>
      {due > 0 && (
        <div className={s.row}>
          <LinkButton href={practiceRoutes.flashcards({ due: true })} variant="ink">
            Ôn bằng flashcard
          </LinkButton>
          <LinkButton href={practiceRoutes.quiz({ due: true })} variant="outline">
            Quiz
          </LinkButton>
        </div>
      )}
    </section>
  );
}
