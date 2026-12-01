'use client';

import { useRef, useState } from 'react';
import { Button, Dialog, EmptyState, Select } from '@/components/ui';
import { QuizEditor } from '../../../QuizEditor';
import { editorHref } from '../../../shared';
import s from '../../../teacher.module.css';
import { useEditorCourse } from '../editor';

export default function CourseQuizTab() {
  const { course, setCourse } = useEditorCourse();
  const lessons = course.lessons;
  const [lessonId, setLessonId] = useState(lessons[0]?.id ?? '');
  const [pendingLesson, setPendingLesson] = useState<string | null>(null);
  const dirtyRef = useRef(false);

  if (lessons.length === 0) {
    return (
      <div className={s.card}>
        <EmptyState title="Chưa có bài giảng">Thêm bài ở tab Bài giảng trước, rồi cấu hình quiz cho từng bài.</EmptyState>
      </div>
    );
  }

  const choose = (id: string) => {
    if (dirtyRef.current) setPendingLesson(id);
    else setLessonId(id);
  };

  return (
    <>
      <QuizEditor
        key={lessonId}
        quizUrl={`/lessons/${encodeURIComponent(lessonId)}/quiz`}
        wordsUrl={`/lessons/${encodeURIComponent(lessonId)}/vocabulary`}
        audioUrl={(id) => `/lessons/${encodeURIComponent(lessonId)}/quiz/${encodeURIComponent(id)}/audio`}
        wordsHref={editorHref(course.id, 'vocabulary')}
        picker={
          <div className={s.lessonPick}>
            <label htmlFor="quiz-lesson" className={s.legend}>
              Bài
            </label>
            <Select id="quiz-lesson" value={lessonId} onChange={(e) => choose(e.target.value)}>
              {lessons.map((l, i) => (
                <option key={l.id} value={l.id}>
                  {i + 1}. {l.title} (
                  {l.quizMode === 'MANUAL' ? `Thủ công · ${l.quizQuestionCount ?? 0} câu` : `Tự động · ${l.vocabularyCount ?? 0} từ`}
                  )
                </option>
              ))}
            </Select>
          </div>
        }
        onDirtyChange={(dirty) => {
          dirtyRef.current = dirty;
        }}
        onSaved={(quizMode, quizQuestionCount) =>
          setCourse((c) => ({
            ...c,
            lessons: c.lessons.map((l) => (l.id === lessonId ? { ...l, quizMode, quizQuestionCount } : l)),
          }))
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
        <p style={{ margin: 0 }}>Cấu hình quiz của bài này có thay đổi chưa lưu. Chuyển bài sẽ mất các thay đổi đó.</p>
      </Dialog>
    </>
  );
}
