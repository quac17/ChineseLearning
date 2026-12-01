'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Alert, Button, Dialog, EmptyState, Field, Input, Select, Skeleton, Textarea, useToast } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { usePrograms } from '@/context/ModuleContext';
import { apiRequest } from '@/lib/api';
import type { ManagedPracticeSet } from '@/lib/types';
import { StatusBadge, shortDate } from './shared';
import s from './teacher.module.css';

/** GET /practice-sets/manage: a teacher's own general sets, every set for an admin. */
export function useManagedSets() {
  const [sets, setSets] = useState<ManagedPracticeSet[] | null>(null);
  const [error, setError] = useState('');
  const reload = useCallback(async () => {
    try {
      setSets(await apiRequest<ManagedPracticeSet[]>('/practice-sets/manage'));
      setError('');
    } catch (err) {
      setError((err as Error).message || 'Không tải được danh sách bộ đề.');
    }
  }, []);
  useEffect(() => {
    reload();
  }, [reload]);
  return { sets, error, reload };
}

/**
 * "Bộ đề chung": the list with create / publish, shared by /teacher/practice-sets
 * and /admin/practice-sets (`base` is the area's route).
 */
export function PracticeSetsList({ base }: { base: string }) {
  const toast = useToast();
  const router = useRouter();
  const { user } = useAuth();
  const { getProgram } = usePrograms();
  const isAdmin = user?.role === 'ADMIN';
  const { sets, error, reload } = useManagedSets();
  const [creating, setCreating] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const togglePublish = async (set: ManagedPracticeSet) => {
    setBusyId(set.id);
    try {
      await apiRequest(`/practice-sets/${encodeURIComponent(set.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ isPublished: !set.isPublished }),
      });
      toast.show(set.isPublished ? `Đã chuyển "${set.title}" về bản nháp` : `Đã xuất bản "${set.title}"`);
      await reload();
    } catch (err) {
      toast.show((err as Error).message);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className={s.page}>
      <div className={s.head}>
        <div>
          <h1 className={s.title}>Bộ đề chung</h1>
          <p className={s.sub}>
            Flashcard và quiz không gắn với bài học nào, miễn phí cho mọi người ở menu Flashcard / Quiz.
            {isAdmin ? ' Bạn đang xem mọi bộ đề với quyền Admin.' : ''}
          </p>
        </div>
        <Button variant="ink" size="sm" onClick={() => setCreating(true)}>
          + Tạo bộ đề
        </Button>
      </div>

      {error && <Alert tone="error">{error}</Alert>}

      <section className={s.card} aria-label="Danh sách bộ đề">
        {!sets ? (
          <div className={s.pad}>{!error && <Skeleton height={200} />}</div>
        ) : sets.length === 0 ? (
          <EmptyState
            title="Chưa có bộ đề nào"
            action={
              <Button variant="ink" onClick={() => setCreating(true)}>
                Tạo bộ đề đầu tiên
              </Button>
            }
          >
            Bộ đề mới ở dạng bản nháp; người học chỉ thấy khi bạn xuất bản.
          </EmptyState>
        ) : (
          <div className={s.scroll}>
            <table className={s.table}>
              <thead>
                <tr>
                  <th scope="col">Bộ đề</th>
                  <th scope="col">Chương trình</th>
                  <th scope="col">Trạng thái</th>
                  <th scope="col">Từ · Câu hỏi</th>
                  <th scope="col">Cập nhật</th>
                  <th scope="col">
                    <span className="sr-only">Thao tác</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {sets.map((set) => (
                  <tr key={set.id}>
                    <td>
                      <Link href={`${base}/${set.id}`} className={s.rowTitle}>
                        {set.title}
                      </Link>
                      {isAdmin && <span className={s.rowMeta}>{set.ownerName}</span>}
                    </td>
                    <td className={s.nowrap}>{set.module ? getProgram(set.module).name : 'Không thuộc chương trình'}</td>
                    <td className={s.nowrap}>
                      <StatusBadge published={set.isPublished} />
                    </td>
                    <td className={s.nowrap}>
                      {set.wordCount} · {set.quizMode === 'MANUAL' ? set.questionCount : 'tự động'}
                    </td>
                    <td className={s.nowrap}>{shortDate(set.updatedAt)}</td>
                    <td>
                      <div className={s.rowActions}>
                        <Button
                          variant="outline"
                          size="sm"
                          loading={busyId === set.id}
                          aria-label={set.isPublished ? `Chuyển "${set.title}" về bản nháp` : `Xuất bản "${set.title}"`}
                          onClick={() => togglePublish(set)}
                        >
                          {set.isPublished ? 'Ẩn' : 'Xuất bản'}
                        </Button>
                        <Link href={`${base}/${set.id}`} className={s.textLink} aria-label={`Sửa ${set.title}`}>
                          Sửa
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <p className={s.note}>
        {isAdmin
          ? 'Admin sửa được mọi bộ đề; giáo viên chỉ sửa bộ đề do mình tạo.'
          : 'Bạn chỉ sửa được bộ đề do mình tạo. Tiến độ ôn của học viên được lưu khi họ đăng nhập.'}
      </p>

      <CreateSetDialog
        open={creating}
        onClose={() => setCreating(false)}
        onCreated={(set) => {
          setCreating(false);
          toast.show(`Đã tạo bản nháp "${set.title}"`);
          router.push(`${base}/${set.id}?tab=words`);
        }}
      />
    </div>
  );
}

function CreateSetDialog({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (set: ManagedPracticeSet) => void;
}) {
  const { programs } = usePrograms();
  const [title, setTitle] = useState('');
  const [module, setModule] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      setTitle('');
      setModule('');
      setDescription('');
      setError('');
    }
  }, [open]);

  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    if (title.trim().length < 3) {
      setError('Tên bộ đề cần ít nhất 3 ký tự');
      return;
    }
    setBusy(true);
    try {
      const set = await apiRequest<ManagedPracticeSet>('/practice-sets', {
        method: 'POST',
        body: JSON.stringify({ title: title.trim(), module: module || null, description: description.trim() || undefined }),
      });
      onCreated(set);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Tạo bộ đề"
      actions={
        <>
          <Button variant="outline" size="sm" onClick={onClose}>
            Huỷ
          </Button>
          <Button variant="ink" size="sm" loading={busy} onClick={() => submit()}>
            Tạo bản nháp
          </Button>
        </>
      }
    >
      <form onSubmit={submit} className={s.form}>
        <Field label="Tên bộ đề" error={error || undefined}>
          <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={255} placeholder="300 từ HSK 1" autoFocus />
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
        <Field label="Mô tả ngắn" hint="Không bắt buộc. Hiện dưới tên bộ đề ở menu Flashcard / Quiz.">
          <Textarea value={description} onChange={(e) => setDescription(e.target.value)} maxLength={2000} rows={3} />
        </Field>
        <p className={s.note}>Thêm từ vựng hoặc câu hỏi quiz rồi xuất bản; bộ đề miễn phí cho mọi người.</p>
        <button type="submit" hidden />
      </form>
    </Dialog>
  );
}
