'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Alert, Button, Dialog, EmptyState, Field, Input, LinkButton, Select, Skeleton, Tabs, Textarea, useToast } from '@/components/ui';
import { StatePage } from '@/components/layout/StatePage';
import { usePrograms } from '@/context/ModuleContext';
import { apiRequest } from '@/lib/api';
import { practiceRoutes } from '@/lib/practice';
import type { ManagedPracticeSet } from '@/lib/types';
import { QuizEditor } from './QuizEditor';
import { StatusBadge } from './shared';
import s from './teacher.module.css';
import { WordListEditor } from './WordListEditor';

type SetTab = 'info' | 'words' | 'quiz';

const TABS: Array<{ id: SetTab; label: string }> = [
  { id: 'info', label: 'Thông tin' },
  { id: 'words', label: 'Từ vựng' },
  { id: 'quiz', label: 'Quiz' },
];

/**
 * Editor of one general practice set: info + publish, its words (same table as
 * a lesson's vocabulary) and its quiz (same editor as a lesson quiz). Shared by
 * /teacher/practice-sets/:id and /admin/practice-sets/:id; the API refuses a
 * teacher who does not own the set.
 */
export function PracticeSetEditor({ setId, listHref }: { setId: string; listHref: string }) {
  const params = useSearchParams();
  const router = useRouter();
  const initial = params.get('tab');
  const [tab, setTab] = useState<SetTab>(initial === 'words' || initial === 'quiz' ? initial : 'info');
  // "Mở tab Từ vựng" in the quiz editor links to ?tab=words.
  useEffect(() => {
    if (initial === 'words' || initial === 'quiz' || initial === 'info') setTab(initial);
  }, [initial]);
  const [pendingTab, setPendingTab] = useState<SetTab | null>(null);
  const dirtyRef = useRef(false);
  const [set, setSet] = useState<ManagedPracticeSet | null>(null);
  const [error, setError] = useState('');
  const [forbidden, setForbidden] = useState(false);

  const reload = useCallback(async () => {
    try {
      setSet(await apiRequest<ManagedPracticeSet>(`/practice-sets/manage/${encodeURIComponent(setId)}`));
      setError('');
    } catch (err) {
      const e = err as Error & { status?: number };
      if (e.status === 403) setForbidden(true);
      setError(e.message || 'Không tải được bộ đề.');
    }
  }, [setId]);

  useEffect(() => {
    reload();
  }, [reload]);

  const choose = (next: SetTab) => {
    if (next === tab) return;
    if (dirtyRef.current) setPendingTab(next);
    else setTab(next);
  };
  const onDirtyChange = useCallback((dirty: boolean) => {
    dirtyRef.current = dirty;
  }, []);

  if (forbidden) {
    return (
      <StatePage
        inline
        kicker="403 · Không có quyền"
        title="Bạn không sửa được bộ đề này"
        actions={
          <LinkButton href={listHref} variant="ink">
            Về danh sách bộ đề
          </LinkButton>
        }
      >
        Chỉ giáo viên tạo bộ đề hoặc Admin mới sửa được.
      </StatePage>
    );
  }
  if (error && !set) {
    return (
      <div className={s.card}>
        <EmptyState
          title="Không mở được bộ đề"
          action={
            <LinkButton href={listHref} variant="outline">
              Về danh sách bộ đề
            </LinkButton>
          }
        >
          {error}
        </EmptyState>
      </div>
    );
  }
  if (!set) return <Skeleton height={360} />;

  const enc = encodeURIComponent(setId);
  return (
    <div className={s.page}>
      <div className={s.editorHead}>
        <p className={s.crumb}>
          <Link href={listHref}>Bộ đề chung</Link> <span className={s.muted}>›</span>{' '}
          <span className={s.crumbCurrent}>{set.title}</span>
        </p>
        <div className={s.head}>
          <div className={s.titleRow}>
            <h1 className={s.editorTitle}>{set.title}</h1>
            <StatusBadge published={set.isPublished} />
          </div>
          <LinkButton href={practiceRoutes.flashcards({ setId })} variant="outline" size="sm" target="_blank" rel="noopener">
            Xem như học viên
          </LinkButton>
        </div>
        <Tabs<SetTab> label="Phần của bộ đề" idPrefix="set-tab" value={tab} onChange={choose} items={TABS} />
      </div>

      <div role="tabpanel" id={`set-tab-panel-${tab}`} aria-labelledby={`set-tab-${tab}`}>
        {tab === 'info' ? (
          <InfoPanel
            set={set}
            onSaved={setSet}
            onDeleted={() => router.push(listHref)}
            onOpenTab={setTab}
          />
        ) : tab === 'words' ? (
          <WordListEditor
            wordsUrl={`/practice-sets/${enc}/words`}
            audioUrl={(id) => `/practice-sets/${enc}/words/${encodeURIComponent(id)}/audio`}
            picker={<h2 className={s.cardTitle}>Từ vựng của bộ đề</h2>}
            emptyTitle="Bộ đề này chưa có từ vựng"
            onDirtyChange={onDirtyChange}
            onSaved={(count) => setSet((cur) => (cur ? { ...cur, wordCount: count } : cur))}
          />
        ) : (
          <QuizEditor
            quizUrl={`/practice-sets/${enc}/quiz`}
            wordsUrl={`/practice-sets/${enc}/words`}
            audioUrl={(id) => `/practice-sets/${enc}/questions/${encodeURIComponent(id)}/audio`}
            wordsHref={`?tab=words`}
            owner="bộ đề"
            footnote="Bộ đề đã xuất bản miễn phí cho mọi người, kể cả khách chưa đăng nhập; tiến độ chỉ được lưu khi người học đăng nhập."
            picker={<h2 className={s.cardTitle}>Quiz của bộ đề</h2>}
            onDirtyChange={onDirtyChange}
            onSaved={(quizMode, count) => setSet((cur) => (cur ? { ...cur, quizMode, questionCount: count } : cur))}
          />
        )}
      </div>

      <Dialog
        open={pendingTab !== null}
        onClose={() => setPendingTab(null)}
        title="Bỏ các thay đổi chưa lưu?"
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => setPendingTab(null)}>
              Ở lại
            </Button>
            <Button
              variant="danger"
              size="sm"
              onClick={() => {
                dirtyRef.current = false;
                setTab(pendingTab!);
                setPendingTab(null);
              }}
            >
              Bỏ thay đổi
            </Button>
          </>
        }
      >
        <p style={{ margin: 0 }}>Phần này có thay đổi chưa lưu. Chuyển phần khác sẽ mất các thay đổi đó.</p>
      </Dialog>
    </div>
  );
}

function InfoPanel({
  set,
  onSaved,
  onDeleted,
  onOpenTab,
}: {
  set: ManagedPracticeSet;
  onSaved: (set: ManagedPracticeSet) => void;
  onDeleted: () => void;
  onOpenTab: (tab: SetTab) => void;
}) {
  const toast = useToast();
  const { programs } = usePrograms();
  const [title, setTitle] = useState(set.title);
  const [module, setModule] = useState(set.module ?? '');
  const [description, setDescription] = useState(set.description ?? '');
  const [busy, setBusy] = useState<'save' | 'publish' | 'delete' | null>(null);
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const empty = set.wordCount === 0 && set.questionCount === 0;

  const patch = async (body: Record<string, unknown>, kind: 'save' | 'publish') => {
    setBusy(kind);
    setError('');
    try {
      const updated = await apiRequest<ManagedPracticeSet>(`/practice-sets/${encodeURIComponent(set.id)}`, {
        method: 'PATCH',
        body: JSON.stringify(body),
      });
      onSaved(updated);
      return updated;
    } catch (err) {
      setError((err as Error).message);
      return null;
    } finally {
      setBusy(null);
    }
  };

  const save = async (e?: FormEvent) => {
    e?.preventDefault();
    if (title.trim().length < 3) {
      setError('Tên bộ đề cần ít nhất 3 ký tự');
      return;
    }
    const updated = await patch({ title: title.trim(), module: module || null, description: description.trim() || null }, 'save');
    if (updated) toast.show('Đã lưu thông tin bộ đề');
  };

  const togglePublish = async () => {
    const updated = await patch({ isPublished: !set.isPublished }, 'publish');
    if (updated) toast.show(updated.isPublished ? 'Đã xuất bản bộ đề' : 'Đã chuyển bộ đề về bản nháp');
  };

  const remove = async () => {
    setBusy('delete');
    try {
      await apiRequest(`/practice-sets/${encodeURIComponent(set.id)}`, { method: 'DELETE' });
      toast.show(`Đã xoá "${set.title}"`);
      onDeleted();
    } catch (err) {
      setError((err as Error).message);
      setConfirmDelete(false);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className={s.stack}>
      <section className={s.card} aria-labelledby="set-info-title">
        <div className={s.cardHead}>
          <h2 id="set-info-title" className={s.cardTitle}>
            Thông tin
          </h2>
        </div>
        <form onSubmit={save} className={`${s.form} ${s.pad}`}>
          <Field label="Tên bộ đề">
            <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={255} />
          </Field>
          <Field label="Chương trình">
            <Select value={module} onChange={(e) => setModule(e.target.value)}>
              <option value="">Không thuộc chương trình</option>
              {programs.map((p) => (
                <option key={p.code} value={p.code}>
                  {p.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Mô tả ngắn" hint="Hiện dưới tên bộ đề ở menu Flashcard / Quiz.">
            <Textarea value={description} onChange={(e) => setDescription(e.target.value)} maxLength={2000} rows={3} />
          </Field>
          <div className={s.rowActions}>
            <Button type="submit" variant="ink" loading={busy === 'save'}>
              Lưu thông tin
            </Button>
          </div>
        </form>
      </section>

      <section className={s.card} aria-labelledby="set-publish-title">
        <div className={s.cardHead}>
          <div>
            <h2 id="set-publish-title" className={s.cardTitle}>
              {set.isPublished ? 'Đang hiện ở menu Flashcard / Quiz' : 'Bản nháp'}
            </h2>
            <p className={s.note}>
              {set.wordCount} từ · {set.quizMode === 'MANUAL' ? `${set.questionCount} câu quiz thủ công` : 'quiz tự tạo từ từ vựng'}.{' '}
              {set.isPublished
                ? 'Mọi người, kể cả khách chưa đăng nhập, luyện được bộ đề này miễn phí.'
                : 'Chỉ bạn (và Admin) thấy bộ đề cho tới khi xuất bản.'}
            </p>
          </div>
          <div className={s.rowActions}>
            {empty && !set.isPublished ? (
              <Button variant="outline" size="sm" onClick={() => onOpenTab('words')}>
                Thêm từ vựng
              </Button>
            ) : null}
            <Button
              variant={set.isPublished ? 'outline' : 'ink'}
              size="sm"
              loading={busy === 'publish'}
              disabled={empty && !set.isPublished}
              onClick={togglePublish}
            >
              {set.isPublished ? 'Chuyển về bản nháp' : 'Xuất bản'}
            </Button>
          </div>
        </div>
      </section>

      {error && <Alert tone="error">{error}</Alert>}

      <section className={s.card} aria-labelledby="set-delete-title">
        <div className={s.cardHead}>
          <div>
            <h2 id="set-delete-title" className={s.cardTitle}>
              Xoá bộ đề
            </h2>
            <p className={s.note}>Xoá cả từ vựng, câu hỏi và tiến độ ôn của người học trong bộ đề này. Không hoàn tác được.</p>
          </div>
          <Button variant="danger" size="sm" onClick={() => setConfirmDelete(true)}>
            Xoá bộ đề
          </Button>
        </div>
      </section>

      <Dialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title={`Xoá "${set.title}"?`}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => setConfirmDelete(false)}>
              Huỷ
            </Button>
            <Button variant="danger" size="sm" loading={busy === 'delete'} onClick={remove}>
              Xoá vĩnh viễn
            </Button>
          </>
        }
      >
        <p style={{ margin: 0 }}>
          Bộ đề có {set.wordCount} từ và {set.questionCount} câu hỏi. Người học sẽ mất tiến độ ôn của các từ này.
        </p>
      </Dialog>
    </div>
  );
}
