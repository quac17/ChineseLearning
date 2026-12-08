'use client';

import { PracticeSetsList } from '../PracticeSetsList';

/** The teacher's own general practice sets ("Bộ đề chung"). */
export default function TeacherPracticeSetsPage() {
  return <PracticeSetsList base="/teacher/practice-sets" />;
}
