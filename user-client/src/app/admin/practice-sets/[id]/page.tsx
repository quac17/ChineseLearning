'use client';

import { Suspense } from 'react';
import { Skeleton } from '@/components/ui';
import { PracticeSetEditor } from '../../../teacher/PracticeSetEditor';
import { AdminOnly } from '../../AdminOnly';

export default function AdminPracticeSetPage({ params }: { params: { id: string } }) {
  return (
    <AdminOnly>
      <Suspense fallback={<Skeleton height={360} />}>
        <PracticeSetEditor setId={params.id} listHref="/admin/practice-sets" />
      </Suspense>
    </AdminOnly>
  );
}
