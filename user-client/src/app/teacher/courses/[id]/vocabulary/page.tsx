'use client';

import { useRef, useState } from 'react';
import { Button, Dialog, EmptyState, Select } from '@/components/ui';
import s from '../../../teacher.module.css';
import { WordListEditor } from '../../../WordListEditor';
import { useEditorCourse } from '../editor';

export default function CourseVocabularyTab() {
  const { course, setCourse } = useEditorCourse();
  const lessons = course.lessons;
  const [lessonId, setLessonId] = useState(lessons[0]?.id ?? '');
  const [pendingLesson, setPendingLesson] = useState<string | null>(null);
  const dirtyRef = useRef(false);

  if (lessons.length === 0) {
    return (
      <div className={s.card}>
        <EmptyState title="Chưa có bài giảng">Thêm bài ở tab Bài giảng trước, rồi nhập từ vựng cho từng bài.</EmptyState>
      </div>
    );
  }

  const choose = (id: string) => {
    if (dirtyRef.current) setPendingLesson(id);
    else setLessonId(id);
  };

  return (
    <>
      <WordListEditor
        key={lessonId}
        wordsUrl={`/lessons/${encodeURIComponent(lessonId)}/vocabulary`}
        audioUrl={(id) => `/lessons/${encodeURIComponent(lessonId)}/vocabulary/${encodeURIComponent(id)}/audio`}
        picker={
          <div className={s.lessonPick}>
            <label htmlFor="vocab-lesson" className={s.legend}>
              Bài
            </label>
            <Select id="vocab-lesson" value={lessonId} onChange={(e) => choose(e.target.value)}>
              {lessons.map((l, i) => (
                <option key={l.id} value={l.id}>
                  {i + 1}. {l.title} ({l.vocabularyCount ?? 0} từ)
                </option>
              ))}
            </Select>
          </div>
        }
        onDirtyChange={(dirty) => {
          dirtyRef.current = dirty;
        }}
        onSaved={(count) =>
          setCourse((c) => ({ ...c, lessons: c.lessons.map((l) => (l.id === lessonId ? { ...l, vocabularyCount: count } : l)) }))
        }
      />
      <Dialog
        open={pendingLesson !== null}
        onClose={() => setPendingLesson(null)}
        title="Bỏ các thay đổi chưa lưu?"
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => setPendingLesson(null)}>
              Ở lại
            </Button>
            <Button
              variant="danger"
              size="sm"
              onClick={() => {
                dirtyRef.current = false;
                setLessonId(pendingLesson!);
                setPendingLesson(null);
              }}
            >
              Bỏ thay đổi
            </Button>
          </>
        }
      >
        <p style={{ margin: 0 }}>Từ vựng của bài này có thay đổi chưa lưu. Chuyển bài sẽ mất các thay đổi đó.</p>
      </Dialog>
    </>
  );
}
