'use client';

import { Suspense } from 'react';
import { Skeleton } from '@/components/ui';
import { PracticeSetEditor } from '../../PracticeSetEditor';

export default function TeacherPracticeSetPage({ params }: { params: { id: string } }) {
  return (
    <Suspense fallback={<Skeleton height={360} />}>
      <PracticeSetEditor setId={params.id} listHref="/teacher/practice-sets" />
    </Suspense>
  );
}
